import { NextResponse } from "next/server";
import {
  requireRndWorker,
  RND_WORKER_PROTOCOL_VERSION,
} from "@/lib/rnd/worker-auth";
import { resolveRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, true);
    if (gate) return gate;
  }

  // Validate the server-side finite Preview allowlist before the worker
  // launches Chrome. Individual job membership is enforced by claim/report routes.
  const scope = resolveRndWorkerJobScope();
  if (scope.kind === "invalid") {
    return NextResponse.json({ code: scope.code }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    protocolVersion: RND_WORKER_PROTOCOL_VERSION,
    serverTime: new Date().toISOString(),
    scope: scope.kind,
    allowedJobCount: scope.kind === "isolated" ? scope.jobIds.length : null,
    ...((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002") && scope.kind==="isolated" ? {pilotJobId:scope.jobIds[0],pilotMaxAttempts:1,pilotDatabase:"dmh_rnd",pilotQaPolicy:"independent-qa-review-v1"} : {}),
  });
}
