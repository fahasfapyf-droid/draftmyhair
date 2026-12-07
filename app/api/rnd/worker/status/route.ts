import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { requireRndWorker } from "@/lib/rnd/worker-auth";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";

type StatusBody = {
  workerVersion?: unknown; protocolVersion?: unknown; workerState?: unknown;
  activeProfileId?: unknown; activeProfileLabel?: unknown; currentJobId?: unknown;
  captureStatus?: unknown; captureLastSuccessAt?: unknown; captureLastError?: unknown;
  profileSnapshot?: unknown;
};

function stringOrNull(value: unknown) { return typeof value === "string" && value.trim() ? value.trim() : null; }
function dateOrNull(value: unknown) { if (typeof value !== "string") return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; }
function jsonOrNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull { if (value === null || value === undefined) return Prisma.JsonNull; try { return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue; } catch { return Prisma.JsonNull; } }

export async function POST(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }
  const workerId = stringOrNull(request.headers.get("x-rnd-worker-id"));
  if (!workerId) return NextResponse.json({ error: "x-rnd-worker-id is required" }, { status: 400 });
  if(workerId==="rnd-italian-bob-pilot-worker-002"&&process.env.VERCEL_GIT_COMMIT_REF!=="rnd/isolated-italian-bob-pilot-002")return Response.json({code:"RND_FRESH_WORKER_SCOPE"}, {status:403});
  const body = (await request.json().catch(() => null)) as StatusBody | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const currentJobId = stringOrNull(body.currentJobId);
  if (currentJobId) {
    const scope = checkRndWorkerJobScope(currentJobId);
    if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });
  }
  const now = new Date();
  const row = await prisma.rnDWorkerStatus.upsert({
    where: { workerId },
    create: {
      workerId, workerVersion: stringOrNull(body.workerVersion), protocolVersion: stringOrNull(body.protocolVersion),
      workerState: stringOrNull(body.workerState) ?? "ONLINE", activeProfileId: stringOrNull(body.activeProfileId),
      activeProfileLabel: stringOrNull(body.activeProfileLabel), currentJobId,
      captureStatus: stringOrNull(body.captureStatus) ?? "UNKNOWN", captureLastSuccessAt: dateOrNull(body.captureLastSuccessAt),
      captureLastError: stringOrNull(body.captureLastError), profileSnapshot: jsonOrNull(body.profileSnapshot), lastHeartbeatAt: now,
    },
    update: {
      workerVersion: stringOrNull(body.workerVersion), protocolVersion: stringOrNull(body.protocolVersion),
      workerState: stringOrNull(body.workerState) ?? "ONLINE", activeProfileId: stringOrNull(body.activeProfileId),
      activeProfileLabel: stringOrNull(body.activeProfileLabel), currentJobId,
      captureStatus: stringOrNull(body.captureStatus) ?? "UNKNOWN", captureLastSuccessAt: dateOrNull(body.captureLastSuccessAt),
      captureLastError: stringOrNull(body.captureLastError), profileSnapshot: jsonOrNull(body.profileSnapshot), lastHeartbeatAt: now,
    },
  });
  return NextResponse.json({ ok: true, workerId: row.workerId, lastHeartbeatAt: row.lastHeartbeatAt.toISOString() });
}
