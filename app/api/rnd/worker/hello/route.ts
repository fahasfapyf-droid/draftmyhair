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
  });
}
