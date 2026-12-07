import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRndWorker, RND_WORKER_LEASE_SECONDS } from "@/lib/rnd/worker-auth";
import { parseRndClaimGeneration } from "@/lib/rnd/report-lease-fence";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }
  if (request.headers.has("x-rnd-transport")) {
    const { workerTransport } = await import("@/lib/rnd/transport-api");
    return workerTransport(request, "heartbeat");
  }

  const body = await request.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  const claimGeneration = parseRndClaimGeneration(body?.claimGeneration);
  const workerId = request.headers.get("x-rnd-worker-id")?.trim() || null;
  if (!jobId || !workerId || !claimGeneration) return NextResponse.json({ error: "jobId, x-rnd-worker-id and a valid claimGeneration are required" }, { status: 400 });
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });

  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + RND_WORKER_LEASE_SECONDS * 1000);
  const updated = await prisma.rnDJob.updateMany({
    where: { id: jobId, status: "PROCESSING", leaseOwner: workerId, startedAt: claimGeneration, leaseExpiresAt: { gt: now } },
    data: { heartbeatAt: now, leaseExpiresAt },
  });
  if (updated.count !== 1) return NextResponse.json({ error: "Job lease is no longer valid" }, { status: 409 });
  return NextResponse.json({ ok: true, leaseExpiresAt: leaseExpiresAt.toISOString() });
}
