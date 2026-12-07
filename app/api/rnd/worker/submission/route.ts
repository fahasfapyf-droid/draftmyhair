import { createHash } from "node:crypto";
import { pilotSourceChecksum, pilotJobId, recoveryJobId, freshJobId } from "@/lib/rnd/pilot-contract.local";
import { readUnsubmittedIncident } from "@/lib/rnd/pilot-recovery.local";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRndWorker } from "@/lib/rnd/worker-auth";
import { fenceRndReportLease, parseRndClaimGeneration } from "@/lib/rnd/report-lease-fence";
import { isQuotaBlockedAttemptSafe } from "@/lib/rnd/quota-blocked-submission";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const denied = requireRndWorker(request.headers.get("authorization"));
  if (denied) return denied;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }
  const workerId = request.headers.get("x-rnd-worker-id")?.trim();
  const body = await request.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  const attemptNumber = body?.attemptNumber;
  const claimStartedAt = parseRndClaimGeneration(body?.claimGeneration);
  const phase = body?.phase;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002") && (attemptNumber !== 1 || phase === "quota_blocked")) return NextResponse.json({code:"RND_PILOT_NO_REDISPATCH"},{status:409});
  if (!workerId || !jobId || !Number.isInteger(attemptNumber) || attemptNumber < 1 || attemptNumber > 5 ||
      !claimStartedAt || (phase !== "begin" && phase !== "submitted" && phase !== "quota_blocked")) {
    return NextResponse.json({ code: "RND_SUBMISSION_REQUEST_INVALID" }, { status: 400 });
  }
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });

  const committed = await prisma.$transaction(async (tx) => {
    if (jobId === pilotJobId && phase === "begin") {
      await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${pilotJobId} FOR UPDATE`;
      if (await tx.rnDJob.findUnique({where:{id:recoveryJobId},select:{id:true}})) return false;
    }
    if (jobId === recoveryJobId && phase === "begin" && !await readUnsubmittedIncident(tx)) return false;
    if(jobId===freshJobId){
      await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${freshJobId} FOR UPDATE`;
      const current=await tx.rnDJob.findUnique({where:{id:freshJobId},select:{planningDiagnostics:true,currentPrompt:true}});
      const {readFreshGrant,freshGrantBound,freshTokenValid}=await import("@/lib/rnd/fresh-pilot-runtime.local");
      const grant=readFreshGrant(current?.planningDiagnostics??null);
      if(!current||!grant?.dispatchConsumed||!freshGrantBound(grant,"execution")||!freshTokenValid(grant,request.headers.get("x-rnd-fresh-token"))||
         createHash("sha256").update(current.currentPrompt).digest("hex")!==grant.promptSha||
         body.promptSha!==grant.promptSha||body.attachmentSha!==pilotSourceChecksum)return false;
    }
    const job = await tx.rnDJob.findUnique({
      where: { id: jobId },
      select: { id: true, targetId: true, status: true, attemptCount: true, leaseOwner: true, startedAt: true },
    });
    const attempt = await tx.rnDAttempt.findUnique({
      where: { jobId_attemptNumber: { jobId, attemptNumber } },
      select: {
        id: true,
        verdict: true,
        promptRevision: true,
        generationStartedAt: true,
        submittedAt: true,
        generationCompletedAt: true,
        artifactId: true,
        errorCode: true,
      },
    });
    if (!job || !attempt || !await fenceRndReportLease(tx, {
      jobId, workerId, claimStartedAt,
      expectedAttemptCount: attemptNumber - 1,
      attemptId: attempt.id,
      attemptNumber,
    })) return false;

    const now = new Date();

    if (phase === "quota_blocked") {
      // A quota rejection is retryable only when the current assistant turn
      // explicitly returned the Gemini limit message and no image/artifact exists.
      // The worker may reset this reservation without consuming a generation attempt.
      if (!isQuotaBlockedAttemptSafe(attempt) || job.status !== "PROCESSING" || job.leaseOwner !== workerId ||
          job.attemptCount !== attemptNumber - 1 || !job.startedAt || job.startedAt.getTime() !== claimStartedAt.getTime()) {
        return false;
      }

      const requeued = await tx.rnDJob.updateMany({
        where: {
          id: jobId,
          status: "PROCESSING",
          leaseOwner: workerId,
          startedAt: claimStartedAt,
          attemptCount: attemptNumber - 1,
        },
        data: {
          status: "QUEUED",
          leaseOwner: null,
          leaseExpiresAt: null,
          heartbeatAt: null,
          nextEligibleAt: now,
          completedAt: null,
          failureCode: null,
          failureMessage: null,
        },
      });
      if (requeued.count !== 1) return false;

      const reset = await tx.rnDAttempt.updateMany({
        where: {
          id: attempt.id,
          verdict: "REFINE",
          promptRevision: "reserved-v2",
          generationStartedAt: attempt.generationStartedAt,
          submittedAt: attempt.submittedAt,
          generationCompletedAt: null,
          artifactId: null,
          errorCode: attempt.errorCode,
        },
        data: {
          generationStartedAt: null,
          submittedAt: null,
          errorCode: null,
          errorMessage: null,
        },
      });
      if (reset.count !== 1) throw new Error("Quota-blocked R&D reservation changed during safe requeue.");
      await tx.rnDTarget.update({
        where: { id: job.targetId },
        data: { status: "QUEUED", currentJobId: jobId },
      });
      return true;
    }

    const changed = await tx.rnDAttempt.updateMany({
      where: {
        id: attempt.id,
        verdict: "REFINE",
        artifactId: null,
        promptRevision: "reserved-v2",
        ...(phase === "begin" ? { generationStartedAt: null, ...((jobId === recoveryJobId || jobId===freshJobId) ? {errorCode:null,submittedAt:null,generationCompletedAt:null} : {}) } : { errorCode: "RND_SUBMISSION_UNCERTAIN", ...(jobId===freshJobId?{submittedAt:null,generationStartedAt:{not:null},generationCompletedAt:null}:{}) }),
      },
      data: phase === "begin"
        ? { generationStartedAt: now, errorCode: "RND_SUBMISSION_UNCERTAIN" }
        : { submittedAt: now, errorCode: "RND_SUBMITTED" },
    });
    return changed.count === 1;
  });

  if (!committed) return NextResponse.json({ code: "RND_SUBMISSION_FENCE_REJECTED" }, { status: 409 });
  return NextResponse.json({
    ok: true,
    phase,
    ...(phase === "quota_blocked" ? { status: "QUEUED", generationAttemptConsumed: false } : {}),
  });
}
