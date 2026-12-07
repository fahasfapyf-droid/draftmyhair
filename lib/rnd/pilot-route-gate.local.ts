import { checkRecoveryClaim, validRecoveryToken } from "./pilot-recovery.local";
import { recoveryJobId, scopedPilotJobId } from "./pilot-contract.local";
import { prisma } from "@/lib/prisma";
import { pilotScopeExact, pilotExecutionAllowed, pilotJobId, pilotTargetId, pilotCampaignId, pilotLocalStyleId, pilotSourceId } from "./pilot-contract.local";
import { verifyPilotDatabase } from "./isolated-pilot.local";
import { buildRndPromptFromExport } from "./prompt-catalog";
import { readPilotPrivateAsset, pilotSourceKey } from "./pilot-storage.local";
import { pilotSourceChecksum, pilotSourceSize } from "./pilot-contract.local";

export const pilotWorkerId = "rnd-italian-bob-pilot-worker-001";
const reply = (code: string, status: number) => Response.json({code}, {status,headers:{"cache-control":"no-store"}});
export async function pilotIdentity() {
  try { await verifyPilotDatabase(prisma); return null; }
  catch { return reply("RND_PILOT_DATABASE_IDENTITY_REJECTED",503); }
}
export async function pilotWorkerGate(request: Request, preclaim = false) {
  if(process.env.VERCEL_GIT_COMMIT_REF==="rnd/isolated-italian-bob-pilot-002"){
    const denied=await pilotIdentity();if(denied)return denied;
    const {freshWorkerProof,freshClaimCheck}=await import("./fresh-pilot-runtime.local");
    if(!await freshWorkerProof(prisma,request,preclaim))return reply("RND_FRESH_PILOT_SCOPE",409);
    if(preclaim){
      try{
        if(!await prisma.$transaction(tx=>freshClaimCheck(tx,request.headers.get("x-rnd-fresh-token")),{timeout:15000}))return reply("RND_PILOT_JOB_NOT_FRESH",409);
        await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize);
      }catch{return reply("RND_FRESH_PILOT_PREFLIGHT",409);}
    }
    return null;
  }
  if (!pilotScopeExact() || !pilotExecutionAllowed() || process.env.RND_PILOT_STAGE_ENABLED !== "0" ||
      process.env.RND_PILOT_SOURCE_CONFIRMED !== "1" || process.env.RND_PILOT_WORKER_ENABLED !== "1") return reply("RND_PILOT_GENERATION_LOCKED",409);
  if (request.headers.get("x-rnd-worker-id") !== pilotWorkerId ||
      request.headers.get("x-rnd-worker-protocol") !== "2" || request.headers.has("x-rnd-transport"))
    return reply("RND_PILOT_WORKER_SCOPE",403);
  if (request.headers.get("x-rnd-pilot-policy") !== "independent-qa-review-v1") return reply("RND_PILOT_WORKER_POLICY",409);
  const denied = await pilotIdentity(); if (denied) return denied;
  if (scopedPilotJobId() === recoveryJobId) {
    const token = request.headers.get("x-rnd-recovery-token");
    const successor = await prisma.rnDJob.findUnique({where:{id:recoveryJobId},select:{planningDiagnostics:true}});
    if (!validRecoveryToken(successor?.planningDiagnostics ?? null,token)) return reply("RND_RECOVERY_UNAUTHORIZED",403);
    if (preclaim) {
      if (!await prisma.$transaction(tx=>checkRecoveryClaim(tx,token))) return reply("RND_PILOT_JOB_NOT_FRESH",409);
      try { await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize); }
      catch { return reply("RND_PILOT_SOURCE_READBACK_FAILED",503); }
    }
    return null;
  }
  if (preclaim) {
    const job = await prisma.rnDJob.findUnique({where:{id:pilotJobId},include:{target:{include:{campaign:true}},attempts:{select:{id:true}}}});
    const built=buildRndPromptFromExport("italian-bob");
    if (!job || job.status!=="QUEUED" || job.maxGenerationAttempts!==1 || job.attemptCount!==0 || job.attempts.length!==0 ||
        job.leaseOwner || job.startedAt || job.target.id!==pilotTargetId || job.target.status!=="QUEUED" ||
        job.target.campaignId!==pilotCampaignId || job.target.campaign.autoAdvanceEnabled || job.target.hairstyleId!==pilotLocalStyleId ||
        job.target.sourceAssetId!==pilotSourceId || job.currentPrompt!==built.prompt)
      return reply("RND_PILOT_JOB_NOT_FRESH",409);
    try { await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize); }
    catch { return reply("RND_PILOT_SOURCE_READBACK_FAILED",503); }
  }
  return null;
}
