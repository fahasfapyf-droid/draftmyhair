import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { put, del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { readPriorRndArtifactChecksums } from "@/lib/rnd/artifact-checksums";
import { requireRndBlobToken } from "@/lib/rnd/blob-storage";
import { requireRndWorker } from "@/lib/rnd/worker-auth";
import { fenceRndReportLease, hasValidRndLeaseExpiry, parseRndClaimGeneration } from "@/lib/rnd/report-lease-fence";
import { checkRndWorkerJobScope } from "@/lib/rnd/worker-job-scope";

export const runtime = "nodejs";
const MAX_ARTIFACT_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }
  if (request.headers.has("x-rnd-transport")) {
    const { workerTransport } = await import("@/lib/rnd/transport-api");
    return workerTransport(request, "artifacts");
  }

  const workerId = request.headers.get("x-rnd-worker-id")?.trim() || "";
  const formData = await request.formData().catch(() => null);
  const jobId = typeof formData?.get("jobId") === "string" ? String(formData.get("jobId")) : "";
  const attemptNumberValue = formData?.get("attemptNumber");
  const attemptNumber = typeof attemptNumberValue === "string" ? Number(attemptNumberValue) : NaN;
  const claimGeneration = parseRndClaimGeneration(formData?.get("claimGeneration"));
  const file = formData?.get("file") ?? formData?.get("image");

  if (!workerId || !jobId || !Number.isInteger(attemptNumber) || attemptNumber < 1 ||
      !claimGeneration || !(file instanceof File)) {
    return NextResponse.json({ error: "workerId, jobId, attemptNumber, claimGeneration and file are required" }, { status: 400 });
  }
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });
  if (!file.type.startsWith("image/")) return NextResponse.json({ error: "Artifact must be an image" }, { status: 415 });
  if (file.size <= 0 || file.size > MAX_ARTIFACT_BYTES) return NextResponse.json({ error: "Artifact size is outside the allowed range" }, { status: 413 });

  const now = new Date();
  const job = await prisma.rnDJob.findUnique({
    where: { id: jobId },
    select: { status: true, leaseOwner: true, leaseExpiresAt: true, startedAt: true, attemptCount: true },
  });
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  if (job.status !== "PROCESSING" || job.leaseOwner !== workerId ||
      !hasValidRndLeaseExpiry(job.leaseExpiresAt, now) ||
      job.startedAt?.getTime() !== claimGeneration.getTime() ||
      job.attemptCount !== attemptNumber - 1) {
    return NextResponse.json({ error: "Job lease or claim generation is no longer valid" }, { status: 409 });
  }

  const attempt = await prisma.rnDAttempt.findUnique({
    where: { jobId_attemptNumber: { jobId, attemptNumber } },
    select: { id: true, errorCode: true },
  });
  if (attempt?.errorCode !== "RND_SUBMITTED") return NextResponse.json({ code: "RND_SUBMISSION_NOT_RECORDED" }, { status: 409 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const checksum = createHash("sha256").update(buffer).digest("hex");
  if(jobId==="rnd-italian-bob-pilot-20261207-002"&&
    (checksum==="e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5"||
     await prisma.rnDAsset.findFirst({where:{kind:"GENERATED",checksum},select:{id:true}})))
    return NextResponse.json({code:"RND_FRESH_DUPLICATE_ARTIFACT"},{status:409});
  const priorChecksums = await readPriorRndArtifactChecksums(prisma, jobId, attemptNumber);
  if (!priorChecksums || priorChecksums.includes(checksum)) {
    return NextResponse.json({ code: priorChecksums ? "RND_DUPLICATE_ARTIFACT" : "RND_PRIOR_ARTIFACT_CHECKSUM_UNAVAILABLE" }, { status: 409 });
  }
  if(jobId==="rnd-italian-bob-pilot-20261207-002"){
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||buffer.length>4*1024*1024)return NextResponse.json({code:"RND_FRESH_ARTIFACT_FORMAT"},{status:415});
    try{
      const metadata=await (await import("sharp")).default(buffer).metadata();
      if(metadata.format!==({ "image/jpeg":"jpeg","image/png":"png","image/webp":"webp" } as Record<string,string>)[file.type]||!metadata.width||!metadata.height)return NextResponse.json({code:"RND_FRESH_ARTIFACT_FORMAT"},{status:415});
    }catch{return NextResponse.json({code:"RND_FRESH_ARTIFACT_FORMAT"},{status:415});}
    try{
      const {readFreshGrant,freshGrantBound}=await import("@/lib/rnd/fresh-pilot-runtime.local");
      const store=await import("@/lib/rnd/pilot-storage.local");
      const fence={jobId,workerId,claimStartedAt:claimGeneration,expectedAttemptCount:0,attemptId:attempt.id,attemptNumber:1};
      // Commit the upload reservation before any external write. Even a lost
      // response or stale listing cannot authorize a second private PUT.
      const reserved=await prisma.$transaction(async tx=>{
        if(!await fenceRndReportLease(tx,fence))return false;
        const a=await tx.rnDAttempt.findUnique({where:{id:attempt.id}});
        const j=await tx.rnDJob.findUniqueOrThrow({where:{id:jobId},select:{planningDiagnostics:true}});
        const g=readFreshGrant(j.planningDiagnostics);
        if(!g?.dispatchConsumed||!freshGrantBound(g,"execution")||g.artifactUploadStartedAt||g.cleanupVerified||g.dispatchBlocked||
          !a||a.errorCode!=="RND_SUBMITTED"||!a.submittedAt||!a.generationStartedAt||a.artifactId||a.generationCompletedAt)return false;
        if(!await store.freshArtifactPrefixEmpty()||await tx.rnDAsset.findFirst({where:{kind:"GENERATED",checksum},select:{id:true}}))return false;
        await tx.rnDJob.update({where:{id:jobId},data:{planningDiagnostics:{...g,artifactUploadStartedAt:new Date().toISOString(),artifactUploadSha:checksum}}});
        return true;
      },{timeout:15000});
      if(!reserved)return NextResponse.json({code:"RND_FRESH_ARTIFACT_REFUSED"},{status:409});
      const blob=await store.writePilotPrivateArtifact(buffer,file.type);
      const result=await prisma.$transaction(async tx=>{
        if(!await fenceRndReportLease(tx,fence))return null;
        const a=await tx.rnDAttempt.findUnique({where:{id:attempt.id}});
        const j=await tx.rnDJob.findUniqueOrThrow({where:{id:jobId},select:{planningDiagnostics:true}});
        const g=readFreshGrant(j.planningDiagnostics);
        if(!g?.artifactUploadStartedAt||g.artifactUploadSha!==checksum||!freshGrantBound(g,"execution")||g.cleanupVerified||g.dispatchBlocked||
          !a||a.errorCode!=="RND_SUBMITTED"||!a.submittedAt||a.artifactId||a.generationCompletedAt)return null;
        const asset=await tx.rnDAsset.create({data:{kind:"GENERATED",storageKey:blob.storageKey,blobUrl:blob.blobUrl,originalFilename:file.name||null,mimeType:file.type,fileSize:file.size,checksum,immutable:true},select:{id:true,storageKey:true,blobUrl:true,checksum:true,fileSize:true}});
        await tx.rnDAttempt.update({where:{id:a.id},data:{artifactId:asset.id,generationCompletedAt:new Date()}});
        return asset;
      },{timeout:15000});
      return result?NextResponse.json({ok:true,asset:result,artifactId:result.id,idempotent:false}):NextResponse.json({code:"RND_FRESH_ARTIFACT_REFUSED"},{status:409});
    }catch{return NextResponse.json({code:"RND_FRESH_ARTIFACT_RECONCILIATION_REQUIRED"},{status:409});}
  }
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/webp" ? "webp" : "png";
  // Unique object key prevents a stale upload from overwriting an earlier artifact.
  const pilotBlob = (process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002") ? await (await import("@/lib/rnd/pilot-storage.local")).writePilotPrivateArtifact(buffer,file.type) : null;
  const storageKey = pilotBlob?.storageKey ?? `rnd/attempts/${jobId}/${attemptNumber}-${checksum}-${randomUUID()}.${extension}`;
  const blob = pilotBlob ? {url:pilotBlob.blobUrl} : await put(storageKey, buffer, { access: "private", addRandomSuffix: false, contentType: file.type, token: requireRndBlobToken() });

  // An exception may leave the commit outcome unknown. Preserve the object for reconciliation.
  const result = await prisma.$transaction(async (tx) => {
    const valid = await fenceRndReportLease(tx, {
      jobId, workerId, claimStartedAt: claimGeneration,
      expectedAttemptCount: attemptNumber - 1, attemptId: attempt.id, attemptNumber,
    });
    if (!valid) return null;
    const recorded = await tx.rnDAttempt.findUnique({
      where: { id: attempt.id }, select: { errorCode: true, artifact: {
        select: { id: true, storageKey: true, blobUrl: true, checksum: true, fileSize: true },
      } },
    });
    if (recorded?.errorCode !== "RND_SUBMITTED") return null;
    if (recorded.artifact) return recorded.artifact.checksum === checksum ? { asset: recorded.artifact, reused: true } : null;
    const commitChecksums = await readPriorRndArtifactChecksums(tx, jobId, attemptNumber);
    if (!commitChecksums || commitChecksums.includes(checksum)) {
      return { code: commitChecksums ? "RND_DUPLICATE_ARTIFACT" : "RND_PRIOR_ARTIFACT_CHECKSUM_UNAVAILABLE" };
    }
    const asset = await tx.rnDAsset.create({
      data: { kind: "GENERATED", storageKey, blobUrl: blob.url, originalFilename: file.name || null,
        mimeType: file.type, fileSize: file.size, checksum, immutable: true },
      select: { id: true, storageKey: true, blobUrl: true, checksum: true, fileSize: true },
    });
    await tx.rnDAttempt.update({ where: { id: attempt.id }, data: { artifactId: asset.id, generationCompletedAt: new Date() } });
    return { asset, reused: false };
  });
  if (!result || "code" in result || result.reused) {
    // Pilot objects with ambiguous commit outcome are retained for reconciliation.
    if (!pilotBlob) await del(blob.url, { token: requireRndBlobToken() }).catch(() => undefined);
    if (!result) return NextResponse.json({ error: "Job lease or claim generation changed before upload commit" }, { status: 409 });
    if ("code" in result) return NextResponse.json({ code: result.code }, { status: 409 });
  }
  return NextResponse.json({ ok: true, asset: result.asset, artifactId: result.asset.id, idempotent: result.reused });
}


export async function GET(request: Request) {
  const authResponse = requireRndWorker(request.headers.get("authorization"));
  if (authResponse) return authResponse;
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const gate = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request, false);
    if (gate) return gate;
  }

  const url = new URL(request.url);
  const workerId = request.headers.get("x-rnd-worker-id")?.trim() || "";
  const jobId = url.searchParams.get("jobId") || "";
  const assetId = url.searchParams.get("artifactId") || "";
  const attemptNumber = Number(url.searchParams.get("attemptNumber"));
  const claimGeneration = parseRndClaimGeneration(url.searchParams.get("claimGeneration"));
  if (!workerId || !jobId || !assetId || !Number.isInteger(attemptNumber) || attemptNumber < 1 || !claimGeneration) {
    return NextResponse.json({ error: "workerId, jobId, artifactId, attemptNumber and claimGeneration are required" }, { status: 400 });
  }
  const scope = checkRndWorkerJobScope(jobId);
  if (!scope.ok) return NextResponse.json({ code: scope.code }, { status: scope.status });

  const job = await prisma.rnDJob.findUnique({
    where: { id: jobId },
    select: { status: true, leaseOwner: true, leaseExpiresAt: true, startedAt: true, attemptCount: true },
  });
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  if (job.status !== "PROCESSING" || job.leaseOwner !== workerId ||
      !hasValidRndLeaseExpiry(job.leaseExpiresAt, new Date()) ||
      job.startedAt?.getTime() !== claimGeneration.getTime() ||
      job.attemptCount !== attemptNumber - 1) {
    return NextResponse.json({ error: "Job lease or claim generation is no longer valid" }, { status: 409 });
  }

  const attempt = await prisma.rnDAttempt.findUnique({
    where: { jobId_attemptNumber: { jobId, attemptNumber } },
    select: {
      artifactId: true,
      generationCompletedAt: true,
      artifact: { select: { id: true, kind: true, storageKey: true, blobUrl: true, mimeType: true, checksum: true, fileSize: true } },
    },
  });
  const artifact = attempt?.artifact;
  if (!artifact || attempt?.artifactId !== assetId || artifact.id !== assetId || !attempt.generationCompletedAt ||
      artifact.kind !== "GENERATED" || !artifact.storageKey.startsWith(`rnd/attempts/${jobId}/${attemptNumber}-`) ||
      !artifact.blobUrl || !artifact.mimeType || !/^[a-f0-9]{64}$/.test(artifact.checksum ?? "") ||
      !Number.isInteger(artifact.fileSize) || artifact.fileSize <= 0 || artifact.fileSize > MAX_ARTIFACT_BYTES) {
    return NextResponse.json({ error: "Artifact is not a verified generated asset for this job and attempt" }, { status: 409 });
  }

  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    try {
      const bytes=await (await import("@/lib/rnd/pilot-storage.local")).readPilotPrivateAsset(artifact.storageKey,artifact.checksum!,artifact.fileSize);
      return new Response(new Uint8Array(bytes),{headers:{"content-type":artifact.mimeType,"content-length":String(bytes.length),"cache-control":"private, no-store","x-rnd-sha256":artifact.checksum!}});
    } catch { return NextResponse.json({code:"RND_PILOT_ARTIFACT_READBACK_FAILED"},{status:502}); }
  }
  const token = requireRndBlobToken();
  if (!token) return NextResponse.json({ error: "R&D artifact storage is not configured" }, { status: 503 });
  const response = await fetch(artifact.blobUrl, {
    redirect: "error",
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) return NextResponse.json({ error: "Private R&D artifact could not be retrieved" }, { status: 502 });
  const buffer = Buffer.from(await response.arrayBuffer());
  const checksum = createHash("sha256").update(buffer).digest("hex");
  if (buffer.length !== artifact.fileSize || checksum !== artifact.checksum) {
    return NextResponse.json({ error: "Private R&D artifact integrity verification failed" }, { status: 502 });
  }
  return new Response(buffer, {
    status: 200,
    headers: {
      "content-type": artifact.mimeType,
      "content-length": String(buffer.length),
      "cache-control": "no-store, private",
      "x-rnd-sha256": checksum,
    },
  });
}
