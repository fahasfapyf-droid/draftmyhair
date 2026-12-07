import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { lockActiveAdmin } from "@/lib/rnd/admin-auth";
import { lockCalibration } from "@/lib/rnd/calibration-evidence";
import { lockPromptStyle } from "@/lib/rnd/promotion-provenance";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 2000) : "";
  if (!jobId) return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  if(jobId==="rnd-italian-bob-pilot-20261207-002")return Response.json({code:"RND_FRESH_PUBLICATION_FORBIDDEN"},{status:409});

  const result = await prisma.$transaction(async (tx) => {
    const job = await tx.rnDJob.findUnique({
      where: { id: jobId },
      select: { id: true, targetId: true, status: true, target: { select: { hairstyleId: true } } },
    });
    if (!job) return { kind: "missing" as const };
    if (job.status !== "HUMAN_APPROVAL") return { kind: "state" as const, status: job.status };

    if (job.target.hairstyleId && !await lockPromptStyle(tx, job.target.hairstyleId)) return { kind: "state" as const, status: "STYLE_MISSING" };
    await lockCalibration(tx);
    if (!await lockActiveAdmin(tx, session.user.id)) return { kind: "unauthorized" as const };

    // Compare-and-set prevents concurrent approval/rejection requests from
    // both transitioning the same job after reading HUMAN_APPROVAL.
    const claimed = await tx.rnDJob.updateMany({
      where: { id: jobId, status: "HUMAN_APPROVAL" },
      data: {
        status: "FAILED",
        completedAt: new Date(),
        failureCode: "HUMAN_REJECTED",
        failureMessage: reason || "Rejected during human approval.",
      },
    });
    if (claimed.count !== 1) return { kind: "state" as const, status: "CHANGED" };

    await tx.rnDTarget.update({ where: { id: job.targetId }, data: { status: "REJECTED" } });
    await tx.rnDAttempt.updateMany({
      where: { jobId, verdict: "HUMAN_APPROVAL" },
      data: {
        verdict: "FAILED",
        refinementReason: reason || "Rejected during human approval.",
      },
    });
    return { kind: "ok" as const };
  });

  if (result.kind === "unauthorized") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (result.kind === "missing") return NextResponse.json({ error: "Job not found" }, { status: 404 });
  if (result.kind === "state") return NextResponse.json({ error: "Job is not awaiting human approval", status: result.status }, { status: 409 });
  return NextResponse.json({ ok: true });
}
