import type { Prisma } from "@prisma/client";
import { pilotJobId, recoveryJobId, pilotTargetId, pilotCampaignId, pilotLocalStyleId, pilotSourceId, pilotScopeExact, scopedPilotJobId } from "./pilot-contract.local";
import { incidentAttemptId, readUnsubmittedIncident } from "./pilot-recovery.local";
import { recoveryArtifactPrefixesEmpty } from "./pilot-storage.local";

export const uncertainAttemptId = "cmxcyui3n0002nu028y5tvbeg";
const workerId = "rnd-italian-bob-pilot-worker-001";
const incidentCode = "RND_SUBMISSION_UNCERTAIN";
const closureState = "SUBMISSION_UNKNOWN_CLOSED";
const originalStart = Date.parse("2026-12-07T07:45:50.932Z");
const intentAt = Date.parse("2026-12-07T07:46:11.890Z");
const expiredLease = Date.parse("2026-12-07T07:53:11.880Z");
const digestFormat = /^[a-f0-9]{64}$/;

export function uncertaintyCloseLocked(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_GIT_COMMIT_REF==="rnd/isolated-italian-bob-pilot" && pilotScopeExact(env) && scopedPilotJobId(env) === recoveryJobId &&
    ["RND_PILOT_STAGE_ENABLED","RND_PILOT_SOURCE_CONFIRMED","RND_PILOT_GENERATION_ENABLED","RND_PILOT_WORKER_ENABLED"].every(k=>env[k]==="0");
}

function grantFields(value: Prisma.JsonValue|null) {
  if(!value || typeof value!=="object" || Array.isArray(value) || value.incident!==incidentAttemptId ||
      typeof value.authorizedBy!=="string" || !value.authorizedBy ||
      typeof value.digest!=="string" || !digestFormat.test(value.digest)) return null;
  return value;
}

function refuse(): never { throw Error("RND_UNCERTAIN_CLOSE_REFUSED"); }

/** Exact incident-only closure; caller must use a transaction and authenticated same-origin admin gate.
 * Never infer a successful or unsuccessful generation from an expired lease or a zero counter.
 */
export async function closeUncertainSuccessor(tx:Prisma.TransactionClient, adminId:string) {
  if(!adminId || !uncertaintyCloseLocked()) refuse();
  const original=await readUnsubmittedIncident(tx);
  if(!original) refuse();
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${recoveryJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDAttempt" WHERE "jobId" = ${recoveryJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDTarget" WHERE id = ${pilotTargetId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDCampaign" WHERE id = ${pilotCampaignId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDWorkerStatus" WHERE "workerId" = ${workerId} FOR UPDATE`;
  const [clock]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS "now"`;
  const now=clock?.now;
  if(!(now instanceof Date)||!Number.isFinite(now.getTime())||now.getTime()<=expiredLease)refuse();
  const j=await tx.rnDJob.findUnique({where:{id:recoveryJobId},include:{attempts:true,target:{include:{campaign:true}}}});
  const a=j?.attempts[0], g=grantFields(j?.planningDiagnostics??null);
  const worker=await tx.rnDWorkerStatus.findUnique({where:{workerId}});
  const siblings=await tx.rnDJob.findMany({where:{targetId:pilotTargetId},select:{id:true}});
  if(!j||j.attempts.length!==1||!g||Object.keys(g).length!==3||!a||
      siblings.length!==2||!siblings.some(x=>x.id===pilotJobId)||!siblings.some(x=>x.id===recoveryJobId)||
      j.targetId!==pilotTargetId||j.target.status!=="PROCESSING"||j.target.currentJobId!==recoveryJobId||
      j.target.campaignId!==pilotCampaignId||j.target.campaign.autoAdvanceEnabled||
      j.target.sourceAssetId!==pilotSourceId||j.target.hairstyleId!==pilotLocalStyleId||
      j.currentPrompt!==original.currentPrompt||j.promptVersionNumber!==original.promptVersionNumber||
      j.status!=="PROCESSING"||j.attemptCount!==0||j.maxGenerationAttempts!==1||j.infrastructureRetryCount!==0||
      j.startedAt?.getTime()!==originalStart||j.leaseOwner!==workerId||j.leaseExpiresAt?.getTime()!==expiredLease||
      j.completedAt!==null||j.failureCode!==null||j.failureMessage!==null||
      a.id!==uncertainAttemptId||a.attemptNumber!==1||a.prompt!==j.currentPrompt||a.promptRevision!=="reserved-v2"||
      a.verdict!=="REFINE"||a.generationStartedAt?.getTime()!==intentAt||a.submittedAt!==null||
      a.generationCompletedAt!==null||a.artifactId!==null||a.qaJson!==null||a.errorCode!==incidentCode||
      a.errorMessage!==null||a.overallScore!==null||a.aiGatePassed!==null||a.publicationTierPassed!==null||
      !worker||worker.workerState!=="STOPPED"||worker.currentJobId!==null||worker.captureStatus!=="FAIL"||
      worker.lastHeartbeatAt.getTime()<expiredLease||worker.lastHeartbeatAt>now)refuse();
  // Recheck after the successor/target locks. A storage or database error aborts the whole transaction.
  const artifact=await tx.rnDAsset.findFirst({where:{OR:[pilotJobId,recoveryJobId].map(id=>({storageKey:{startsWith:"rnd/attempts/"+id+"/"}}))},select:{id:true}});
  if(artifact||!await recoveryArtifactPrefixesEmpty()||!uncertaintyCloseLocked())refuse();
  const audit={state:closureState,dispatchBlocked:true,originalAttemptId:incidentAttemptId,attemptId:uncertainAttemptId,
    reconciledBy:adminId,reconciledAt:now.toISOString(),previousLeaseExpiresAt:j.leaseExpiresAt.toISOString(),previousLeaseOwner:workerId};
  const count=await tx.rnDJob.updateMany({where:{id:recoveryJobId,status:"PROCESSING",attemptCount:0,startedAt:j.startedAt,
      leaseOwner:workerId,leaseExpiresAt:j.leaseExpiresAt},
    data:{status:"FAILED",failureCode:incidentCode,failureMessage:"Submission outcome unknown; closed by operator. No redispatch or additional generation authorized.",
      completedAt:now,leaseOwner:null,leaseExpiresAt:null,planningDiagnostics:{incident:g.incident as string,digest:g.digest as string,authorizedBy:g.authorizedBy as string,reconciliation:audit}}});
  if(count.count!==1)refuse();
  const target=await tx.rnDTarget.updateMany({where:{id:pilotTargetId,currentJobId:recoveryJobId,status:"PROCESSING"},data:{status:"FAILED"}});
  if(target.count!==1)refuse();
  return {jobId:recoveryJobId,attemptId:uncertainAttemptId,status:"FAILED",submissionStatus:"UNKNOWN",dispatchBlocked:true};
}

export function closedUncertainDisposition(j:{id:string;status:string;attemptCount:number;maxGenerationAttempts:number;failureCode:string|null;leaseOwner:string|null;leaseExpiresAt:Date|null;completedAt:Date|null;planningDiagnostics:Prisma.JsonValue|null;
  attempts:{id:string;submittedAt:Date|null;generationStartedAt:Date|null;generationCompletedAt:Date|null;artifactId:string|null;errorCode:string|null;qaJson:Prisma.JsonValue|null}[]}) {
  const a=j.attempts[0],g=grantFields(j.planningDiagnostics),audit=g?.reconciliation;
  if(j.id!==recoveryJobId||j.status!=="FAILED"||j.failureCode!==incidentCode||j.attemptCount!==0||j.maxGenerationAttempts!==1||
      j.leaseOwner!==null||j.leaseExpiresAt!==null||!j.completedAt||j.attempts.length!==1||a?.id!==uncertainAttemptId||
      a.errorCode!==incidentCode||a.generationStartedAt?.getTime()!==intentAt||a.submittedAt!==null||a.generationCompletedAt!==null||
      a.artifactId!==null||a.qaJson!==null||!audit||typeof audit!=="object"||Array.isArray(audit)||
      audit.state!==closureState||audit.dispatchBlocked!==true||audit.originalAttemptId!==incidentAttemptId||audit.attemptId!==uncertainAttemptId||
      typeof audit.reconciledBy!=="string"||!audit.reconciledBy||audit.reconciledAt!==j.completedAt.toISOString())return null;
  return {jobId:j.id,originalAttemptId:incidentAttemptId,attemptId:uncertainAttemptId,status:"FAILED",submissionStatus:"UNKNOWN",dispatchBlocked:true,
    recordedGenerationAttempts:0,maxGenerationAttempts:1,artifactAvailable:false,qaAvailable:false,publicationAllowed:false,hindsightRetention:"DEFERRED"};
}
