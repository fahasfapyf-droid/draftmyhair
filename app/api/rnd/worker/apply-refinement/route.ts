import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireRndWorker } from "@/lib/rnd/worker-auth";
import { buildRndPrompt } from "@/lib/rnd/prompt";
import { fenceRndReportLease, hasValidRndLeaseExpiry, validateRndClaimGeneration } from "@/lib/rnd/report-lease-fence";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL_ALIAS = "gemma4-e4b-it";
const MODEL_SHA256 = "a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2";
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

export async function POST(request: Request) {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "rnd/agent-learning-deerflow-v1") {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const denied = requireRndWorker(request.headers.get("authorization"));
  if (denied) return denied;
  const workerId = request.headers.get("x-rnd-worker-id")?.trim();
  const body = await request.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  const attemptNumber = Number.isInteger(body?.attemptNumber) ? Number(body.attemptNumber) : null;
  const refinement = typeof body?.refinement === "string" ? body.refinement.trim() : "";
  const claimGeneration = body?.claimGeneration;
  const metadata = body?.metadata;
  if (!workerId || !jobId || !attemptNumber || attemptNumber < 2 || refinement.length < 20 || refinement.length > 1000 ||
      !isRecord(metadata) || metadata.provider !== "local-gemma" || metadata.modelAlias !== MODEL_ALIAS ||
      metadata.modelSha256 !== MODEL_SHA256 || typeof metadata.sourcePromptHash !== "string" ||
      typeof metadata.refinementHash !== "string" || !Array.isArray(metadata.evidenceIds) ||
      metadata.evidenceIds.length < 1 || metadata.evidenceIds.length > 4 ||
      metadata.evidenceIds.some((id) => typeof id !== "string" || id.length > 128) ||
      typeof metadata.latencyMs !== "number" || !Number.isFinite(metadata.latencyMs) || metadata.latencyMs < 0 ||
      (metadata.promptTokens !== null && metadata.promptTokens !== undefined && typeof metadata.promptTokens !== "number") ||
      (metadata.completionTokens !== null && metadata.completionTokens !== undefined && typeof metadata.completionTokens !== "number") ||
      typeof metadata.revisionNote !== "string" || metadata.revisionNote.length > 400) {
    return NextResponse.json({ code: "RND_PROMPT_OPTIMIZATION_INVALID" }, { status: 400 });
  }
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });
  if (metadata.refinementHash !== sha256(refinement)) return NextResponse.json({ code: "RND_PROMPT_REFINEMENT_HASH_MISMATCH" }, { status: 400 });

  const job = await prisma.rnDJob.findUnique({
    where: { id: jobId },
    select: { id: true, status: true, attemptCount: true, leaseOwner: true, leaseExpiresAt: true, startedAt: true, currentPrompt: true },
  });
  if (!job || !job.currentPrompt) return NextResponse.json({ code: "RND_PROMPT_JOB_NOT_FOUND" }, { status: 404 });
  const claim = validateRndClaimGeneration(claimGeneration, job.startedAt);
  if (claim.status !== "valid") return NextResponse.json({ code: "RND_PROMPT_CLAIM_STALE" }, { status: 409 });
  if (job.status !== "PROCESSING" || job.leaseOwner !== workerId || !hasValidRndLeaseExpiry(job.leaseExpiresAt, new Date()) ||
      job.attemptCount !== attemptNumber - 1) {
    return NextResponse.json({ code: "RND_PROMPT_LEASE_REJECTED" }, { status: 409 });
  }
  const sourcePromptHash = sha256(job.currentPrompt);
  if (metadata.sourcePromptHash !== sourcePromptHash) return NextResponse.json({ code: "RND_PROMPT_SOURCE_CHANGED" }, { status: 409 });

  const reservation = await prisma.rnDAttempt.findUnique({
    where: { jobId_attemptNumber: { jobId, attemptNumber } },
    select: { id: true, prompt: true, promptRevision: true, generationStartedAt: true, submittedAt: true, generationCompletedAt: true, artifactId: true, errorCode: true, qaJson: true },
  });
  if (!reservation || reservation.prompt !== job.currentPrompt || reservation.promptRevision !== "reserved-v2" ||
      reservation.generationStartedAt || reservation.submittedAt || reservation.generationCompletedAt || reservation.artifactId || reservation.errorCode) {
    return NextResponse.json({ code: "RND_PROMPT_ATTEMPT_NOT_OPTIMIZABLE" }, { status: 409 });
  }
  const previousQa = isRecord(reservation.qaJson) ? reservation.qaJson : {};
  const previousOptimization = isRecord(previousQa.promptOptimization) ? previousQa.promptOptimization : null;
  if (previousOptimization?.promptHash === sourcePromptHash) {
    return NextResponse.json({ ok: true, prompt: job.currentPrompt, optimization: previousOptimization, alreadyApplied: true });
  }
  if (previousOptimization) return NextResponse.json({ code: "RND_PROMPT_ALREADY_OPTIMIZED" }, { status: 409 });

  let built;
  try {
    built = await buildRndPrompt({ prompt: job.currentPrompt, refinement });
  } catch {
    return NextResponse.json({ code: "RND_PROMPT_SOURCE_NOT_AUTHORIZED" }, { status: 422 });
  }
  if (!("refinementApplied" in built.diagnostics) || !built.diagnostics.refinementApplied) {
    return NextResponse.json({ code: "RND_PROMPT_REFINEMENT_REJECTED", diagnostics: built.diagnostics }, { status: 422 });
  }
  const promptHash = sha256(built.prompt);
  const optimization = {
    provider: "local-gemma",
    modelAlias: MODEL_ALIAS,
    modelSha256: MODEL_SHA256,
    sourcePromptHash,
    refinementHash: metadata.refinementHash,
    promptHash,
    evidenceIds: metadata.evidenceIds as string[],
    latencyMs: metadata.latencyMs,
    promptTokens: metadata.promptTokens ?? null,
    completionTokens: metadata.completionTokens ?? null,
    revisionNote: metadata.revisionNote,
    appliedAt: new Date().toISOString(),
  };
  const qaJson = { ...previousQa, promptOptimization: optimization } as Prisma.InputJsonValue;
  const committed = await prisma.$transaction(async (tx) => {
    if (!await fenceRndReportLease(tx, {
      jobId, workerId, claimStartedAt: claim.generation, expectedAttemptCount: attemptNumber - 1,
      attemptId: reservation.id, attemptNumber,
    })) return false;
    const changedJob = await tx.rnDJob.updateMany({
      where: { id: jobId, status: "PROCESSING", leaseOwner: workerId, startedAt: claim.generation, attemptCount: attemptNumber - 1, currentPrompt: job.currentPrompt },
      data: { currentPrompt: built.prompt },
    });
    if (changedJob.count !== 1) return false;
    const changedAttempt = await tx.rnDAttempt.updateMany({
      where: { id: reservation.id, prompt: job.currentPrompt, promptRevision: "reserved-v2", generationStartedAt: null, submittedAt: null, generationCompletedAt: null, artifactId: null, errorCode: null },
      data: { prompt: built.prompt, qaJson },
    });
    if (changedAttempt.count !== 1) throw new Error("RND_PROMPT_ATTEMPT_CHANGED_DURING_OPTIMIZATION");
    return true;
  });
  if (!committed) return NextResponse.json({ code: "RND_PROMPT_LEASE_CHANGED" }, { status: 409 });
  return NextResponse.json({ ok: true, prompt: built.prompt, optimization, diagnostics: built.diagnostics }, { headers: { "cache-control": "no-store" } });
}