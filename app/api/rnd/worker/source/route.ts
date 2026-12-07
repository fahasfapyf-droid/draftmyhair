import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRndWorker } from "@/lib/rnd/worker-auth";
import { fetchRndSourceAsset } from "@/lib/rnd/source-asset";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";
import { hasValidRndLeaseExpiry, parseRndClaimGeneration } from "@/lib/rnd/report-lease-fence";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }

  const url = new URL(request.url);
  const assetId = url.searchParams.get("assetId");
  const jobId = url.searchParams.get("jobId");
  const workerId = request.headers.get("x-rnd-worker-id")?.trim() || null;
  const claimGeneration = parseRndClaimGeneration(url.searchParams.get("claimGeneration"));
  if (!assetId || !jobId || !workerId || !claimGeneration) {
    return NextResponse.json({ error: "assetId, jobId, workerId and claimGeneration are required" }, { status: 400 });
  }
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });

  const job = await prisma.rnDJob.findUnique({
    where: { id: jobId },
    select: {
      status: true,
      leaseOwner: true,
      leaseExpiresAt: true,
      startedAt: true,
      target: { select: { sourceAssetId: true } },
    },
  });
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  if (job.target.sourceAssetId !== assetId) {
    return NextResponse.json({ code: "RND_SOURCE_JOB_ASSET_MISMATCH" }, { status: 403 });
  }
  if (job.status !== "PROCESSING" || job.leaseOwner !== workerId ||
      !hasValidRndLeaseExpiry(job.leaseExpiresAt, new Date()) ||
      job.startedAt?.getTime() !== claimGeneration.getTime()) {
    return NextResponse.json({ code: "RND_SOURCE_JOB_LEASE_REJECTED" }, { status: 409 });
  }

  const asset = await prisma.rnDAsset.findUnique({
    where: { id: assetId },
    select: { kind: true, blobUrl: true, mimeType: true, fileSize: true, checksum: true, storageKey: true },
  });
  if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  if (asset.kind !== "SOURCE") return NextResponse.json({ error: "Asset is not a source" }, { status: 409 });

  try {
    const source = await fetchRndSourceAsset(
      asset,
      request.url,
      request.headers.get("x-vercel-protection-bypass"),
    );
    return new Response(source.buffer, {
      status: 200,
      headers: {
        "content-type": source.mimeType,
        "content-length": String(source.buffer.byteLength),
        "cache-control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Source asset could not be retrieved" }, { status: 502 });
  }
}
