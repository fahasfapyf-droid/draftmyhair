import { createHash, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { freshJobId, freshBranch, freshWorkerId, pilotScopeExact, pilotSourceId, pilotSourceChecksum, pilotSourceSize, pilotLocalStyleId, pilotJobId, recoveryJobId, pilotTargetId } from "./pilot-contract.local";
import { readUnsubmittedIncident } from "./pilot-recovery.local";
import { closedUncertainDisposition } from "./pilot-uncertain-close.local";
import { catalogReconciliation, acquirePilotStageLock } from "./isolated-pilot.local";
import { freshArtifactPrefixEmpty, pilotSourceKey, readPilotPrivateAsset } from "./pilot-storage.local";
import { buildRndPromptFromExport } from "./prompt-catalog";

const hex=/^[a-f0-9]{64}$/;
const commit=/^[a-f0-9]{40}$/;
const deployment=/^dpl_[a-zA-Z0-9]+$/;
const host=/^draftmyhair-[a-z0-9]+-draftmyhair\.vercel\.app$/;
export const freshCampaignId=freshJobId+"-campaign",freshTargetId=freshJobId+"-target";
const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
function refuse():never{throw Error("RND_FRESH_PILOT_REFUSED")}
export function freshScope(mode:"locked"|"execution",env:NodeJS.ProcessEnv=process.env){
  return pilotScopeExact(env)&&env.VERCEL_GIT_COMMIT_REF===freshBranch&&
    env.RND_PILOT_STAGE_ENABLED==="0"&&
    ["RND_PILOT_SOURCE_CONFIRMED","RND_PILOT_WORKER_ENABLED","RND_PILOT_GENERATION_ENABLED"].every(k=>env[k]===(mode==="locked"?"0":"1"))&&
    commit.test(env.VERCEL_GIT_COMMIT_SHA??"")&&deployment.test(env.VERCEL_DEPLOYMENT_ID??"")&&host.test(env.VERCEL_URL??"");
}
type Grant={kind:"fresh-pilot-002";digest:string;adminId:string;commit:string;lockedDeployment:string;lockedHost:string;sourceSha:string;promptSha:string;executionDeployment?:string;executionHost?:string;dispatchConsumed:boolean;cleanupVerified?:boolean;dispatchBlocked?:boolean;submissionOutcome?:string;artifactUploadStartedAt?:string;artifactUploadSha?:string};
export function readFreshGrant(value:Prisma.JsonValue|null):Grant|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const g=value as unknown as Grant;
  return g.kind==="fresh-pilot-002"&&typeof g.digest==="string"&&hex.test(g.digest)&&typeof g.adminId==="string"&&!!g.adminId&&
    commit.test(g.commit)&&deployment.test(g.lockedDeployment)&&host.test(g.lockedHost)&&g.sourceSha===pilotSourceChecksum&&hex.test(g.promptSha)&&
    typeof g.dispatchConsumed==="boolean"&&
    ((!g.executionDeployment&&!g.executionHost)||(deployment.test(g.executionDeployment??"")&&host.test(g.executionHost??"")&&g.executionDeployment!==g.lockedDeployment&&g.executionHost!==g.lockedHost))?g:null;
}
export function freshGrantBound(g:Grant,mode:"locked"|"execution",env:NodeJS.ProcessEnv=process.env){
  return freshScope(mode,env)&&g.commit===env.VERCEL_GIT_COMMIT_SHA&&
    (mode==="locked"?g.lockedDeployment===env.VERCEL_DEPLOYMENT_ID&&g.lockedHost===env.VERCEL_URL:g.executionDeployment===env.VERCEL_DEPLOYMENT_ID&&g.executionHost===env.VERCEL_URL);
}
export function freshTokenValid(g:Grant|null,token:string|null){
  return !!g&&!!token&&hex.test(token)&&timingSafeEqual(Buffer.from(g.digest,"hex"),Buffer.from(digest(token),"hex"));
}
export async function verifyClosedHistory(tx:Prisma.TransactionClient){
  const original=await readUnsubmittedIncident(tx);if(!original)return false;
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${recoveryJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDAttempt" WHERE "jobId" = ${recoveryJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDTarget" WHERE id = ${pilotTargetId} FOR UPDATE`;
  const closed=await tx.rnDJob.findUnique({where:{id:recoveryJobId},include:{attempts:true,target:{include:{campaign:true}}}});
  return !!closed&&closed.targetId===pilotTargetId&&closed.target.currentJobId===recoveryJobId&&closed.target.status==="FAILED"&&
    !closed.target.campaign.autoAdvanceEnabled&&!!closedUncertainDisposition(closed)&&original.currentPrompt===closed.currentPrompt;
}
export async function stageFresh(tx:Prisma.TransactionClient,adminId:string,tokenDigest:string,promptSha:string){
  if(!freshScope("locked")||!hex.test(tokenDigest)||!hex.test(promptSha)||!adminId)refuse();
  await acquirePilotStageLock(tx);
  if(!await verifyClosedHistory(tx))refuse();
  const admin=await tx.user.findFirst({where:{id:adminId,role:"ADMIN",isActive:true,isDeleted:false,emailVerified:{not:null}},select:{id:true}});
  const plan=catalogReconciliation(await tx.hairstyle.findMany());
  const src=await tx.rnDAsset.findUnique({where:{id:pilotSourceId}});
  const built=buildRndPromptFromExport("italian-bob");
  if(!admin||plan.catalogTotal!==162||plan.present!==162||plan.missing.length||plan.conflicts.length||
    !plan.mappings.some(x=>x.localId===pilotLocalStyleId&&x.promptKey==="italian-bob")||
    !src||src.kind!=="SOURCE"||!src.immutable||src.storageKey!==pilotSourceKey||src.checksum!==pilotSourceChecksum||src.fileSize!==pilotSourceSize||
    digest(built.prompt)!==promptSha||
    await tx.rnDJob.findUnique({where:{id:freshJobId}})||await tx.rnDTarget.findUnique({where:{id:freshTargetId}})||await tx.rnDCampaign.findUnique({where:{id:freshCampaignId}})||
    await tx.rnDAsset.findFirst({where:{storageKey:{startsWith:"rnd/attempts/"+freshJobId+"/"}}})||!await freshArtifactPrefixEmpty())refuse();
  await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize);
  const g:Grant={kind:"fresh-pilot-002",digest:tokenDigest,adminId,commit:process.env.VERCEL_GIT_COMMIT_SHA!,lockedDeployment:process.env.VERCEL_DEPLOYMENT_ID!,lockedHost:process.env.VERCEL_URL!,sourceSha:pilotSourceChecksum,promptSha,dispatchConsumed:false};
  await tx.rnDCampaign.create({data:{id:freshCampaignId,name:"Italian Bob 002 — isolated pilot",status:"DRAFT",autoAdvanceEnabled:false,createdByUserId:adminId}});
  await tx.rnDTarget.create({data:{id:freshTargetId,campaignId:freshCampaignId,targetType:"SINGLE",targetKey:"italian-bob",hairstyleId:pilotLocalStyleId,sourceAssetId:pilotSourceId,status:"QUEUED",currentJobId:freshJobId}});
  await tx.rnDJob.create({data:{id:freshJobId,targetId:freshTargetId,status:"QUEUED",maxGenerationAttempts:1,currentPrompt:built.prompt,promptVersionNumber:built.diagnostics.promptVersion,planningDiagnostics:g}});
  return {id:freshJobId,status:"QUEUED",dispatchConsumed:false};
}
export async function bindFresh(tx:Prisma.TransactionClient,adminId:string,id:string,executionHost:string){
  if(!freshScope("locked")||!adminId||!deployment.test(id)||!host.test(executionHost))refuse();
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${freshJobId} FOR UPDATE`;
  const j=await tx.rnDJob.findUnique({where:{id:freshJobId},include:{attempts:true}});
  const g=readFreshGrant(j?.planningDiagnostics??null);
  if(!j||!g||!freshGrantBound(g,"locked")||j.status!=="QUEUED"||j.startedAt||j.attempts.length||g.dispatchConsumed||g.executionDeployment||id===g.lockedDeployment||executionHost===g.lockedHost)refuse();
  await tx.rnDJob.update({where:{id:freshJobId},data:{planningDiagnostics:{...g!,executionDeployment:id,executionHost}}});
  return {id:freshJobId,bound:true};
}
export async function freshClaimCheck(tx:Prisma.TransactionClient,token:string|null,consume=false){
  if(!await verifyClosedHistory(tx))return false;
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${freshJobId} FOR UPDATE`;
  const j=await tx.rnDJob.findUnique({where:{id:freshJobId},include:{attempts:true,target:{include:{campaign:true}}}});
  const g=readFreshGrant(j?.planningDiagnostics??null);
  if(!j||!g||!freshGrantBound(g,"execution")||!freshTokenValid(g,token)||g.dispatchConsumed||j.status!=="QUEUED"||j.attemptCount!==0||j.maxGenerationAttempts!==1||
     j.startedAt||j.leaseOwner||j.leaseExpiresAt||j.attempts.length||j.targetId!==freshTargetId||j.target.campaignId!==freshCampaignId||j.target.status!=="QUEUED"||
     j.target.currentJobId!==freshJobId||j.target.sourceAssetId!==pilotSourceId||j.target.hairstyleId!==pilotLocalStyleId||j.target.campaign.autoAdvanceEnabled||
     digest(j.currentPrompt)!==g.promptSha||!await freshArtifactPrefixEmpty())return false;
  if(consume)await tx.rnDJob.update({where:{id:freshJobId},data:{planningDiagnostics:{...g,dispatchConsumed:true}}});
  return true;
}
export async function freshWorkerProof(db:Prisma.TransactionClient,request:Request,preclaim:boolean){
  if(!freshScope("execution")||request.headers.get("x-rnd-worker-id")!==freshWorkerId||request.headers.get("x-rnd-worker-protocol")!=="2"||
     request.headers.get("x-rnd-pilot-policy")!=="independent-qa-review-v1"||request.headers.has("x-rnd-transport")||request.headers.has("x-rnd-recovery-token"))return false;
  const j=await db.rnDJob.findUnique({where:{id:freshJobId},select:{planningDiagnostics:true}});
  const g=readFreshGrant(j?.planningDiagnostics??null);
  if(!g||g.cleanupVerified||g.dispatchBlocked||!freshGrantBound(g,"execution")||!freshTokenValid(g,request.headers.get("x-rnd-fresh-token")))return false;
  return !preclaim||!g.dispatchConsumed;
}

/** Operator attestation is separately authorized and made only after external Vercel/Windows readbacks.
 * The server checks the exact bound deployment, expired lease, stopped worker and durable evidence.
 * It cannot independently attest Vercel revocation from its own deployment environment.
 */
export async function reconcileFresh(tx:Prisma.TransactionClient,adminId:string,executionId:string,markerPresent:boolean){
  if(!freshScope("locked")||!adminId||!deployment.test(executionId))refuse();
  const active=await tx.user.findFirst({where:{id:adminId,role:"ADMIN",isActive:true,isDeleted:false,emailVerified:{not:null}},select:{id:true}});
  if(!active||!await verifyClosedHistory(tx))refuse();
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${freshJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDAttempt" WHERE "jobId" = ${freshJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDTarget" WHERE id = ${freshTargetId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDWorkerStatus" WHERE "workerId" = ${freshWorkerId} FOR UPDATE`;
  const [clock]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS "now"`;
  const now=clock?.now;
  if(!(now instanceof Date)||!Number.isFinite(now.getTime()))refuse();
  const j=await tx.rnDJob.findUnique({where:{id:freshJobId},include:{attempts:{include:{artifact:true}},target:{include:{campaign:true}}}});
  const g=readFreshGrant(j?.planningDiagnostics??null);
  const worker=await tx.rnDWorkerStatus.findUnique({where:{workerId:freshWorkerId}});
  if(!j||!g||!freshGrantBound(g,"locked")||g.executionDeployment!==executionId||g.cleanupVerified||
    j.targetId!==freshTargetId||j.target.currentJobId!==freshJobId||j.target.campaignId!==freshCampaignId||j.target.campaign.autoAdvanceEnabled||
    j.target.sourceAssetId!==pilotSourceId||j.target.hairstyleId!==pilotLocalStyleId||j.maxGenerationAttempts!==1||
    j.attempts.length>1||j.attemptCount>1||digest(j.currentPrompt)!==g.promptSha||
    (worker&&(worker.workerState!=="STOPPED"||worker.currentJobId!==null)))refuse();
  const a=j.attempts[0];
  if(g.dispatchConsumed!==!!a||g.dispatchConsumed&&!markerPresent||a&&(a.attemptNumber!==1||a.prompt!==j.currentPrompt||!j.startedAt||!worker||worker.lastHeartbeatAt<j.startedAt))refuse();
  if(j.leaseOwner!==null&&(j.leaseOwner!==freshWorkerId||!j.leaseExpiresAt||j.leaseExpiresAt>=now))refuse();
  if(j.leaseOwner===null&&j.leaseExpiresAt!==null)refuse();
  if(!["QUEUED","PROCESSING","FAILED","HUMAN_APPROVAL"].includes(j.status))refuse();
  if(j.status==="QUEUED"&&(a||j.startedAt||j.leaseOwner||j.attemptCount!==0||j.target.status!=="QUEUED"))refuse();
  if(j.status==="PROCESSING"&&(!a||!j.leaseOwner||j.target.status!=="PROCESSING"))refuse();
  if(["FAILED","HUMAN_APPROVAL"].includes(j.status)&&(j.leaseOwner||j.target.status!==j.status))refuse();
  if(a?.submittedAt&&!a.generationStartedAt||a?.generationCompletedAt&&!a.artifact||a?.artifactId&&!a.artifact)refuse();
  const recordedAsset=await tx.rnDAsset.findFirst({where:{storageKey:{startsWith:"rnd/attempts/"+freshJobId+"/"}},select:{id:true}});
  let outcome="NOT_ATTEMPTED";
  if(a?.artifact){
    if(!g.artifactUploadStartedAt||g.artifactUploadSha!==a.artifact.checksum||recordedAsset?.id!==a.artifact.id||!a.submittedAt||!a.generationCompletedAt||a.artifact.kind!=="GENERATED"||!a.artifact.checksum||
      !a.artifact.storageKey.startsWith("rnd/attempts/"+freshJobId+"/1-"))refuse();
    await readPilotPrivateAsset(a.artifact.storageKey,a.artifact.checksum,a.artifact.fileSize);outcome="ARTIFACT_VERIFIED";
  }else{
    if(g.artifactUploadStartedAt||recordedAsset||!await freshArtifactPrefixEmpty()||j.attemptCount!==0||j.status==="HUMAN_APPROVAL")refuse();
    outcome=a?.submittedAt?"RECEIPT_VERIFIED":a?.generationStartedAt?"UNKNOWN":"NOT_ATTEMPTED";
  }
  if(j.status==="HUMAN_APPROVAL"&&(!a?.artifact||a.verdict!=="HUMAN_APPROVAL"||a.aiGatePassed!==true||a.publicationTierPassed!==true||j.attemptCount!==1))refuse();
  const terminal=j.status==="HUMAN_APPROVAL"?"HUMAN_APPROVAL":"FAILED";
  const code=outcome==="UNKNOWN"?"RND_SUBMISSION_UNCERTAIN":outcome==="RECEIPT_VERIFIED"?"RND_FRESH_RECEIPT_WITHOUT_ARTIFACT":outcome==="ARTIFACT_VERIFIED"?"RND_FRESH_REPORT_INCOMPLETE":"RND_FRESH_PRE_SEND_STOP";
  const audit={cleanupVerified:true,dispatchBlocked:true,operatorAttestedRevocation:executionId,markerPresent,reconciledBy:adminId,reconciledAt:now.toISOString(),submissionOutcome:outcome,priorLeaseExpiresAt:j.leaseExpiresAt?.toISOString()??null};
  const changed=await tx.rnDJob.updateMany({where:{id:freshJobId,status:j.status,startedAt:j.startedAt,leaseOwner:j.leaseOwner,leaseExpiresAt:j.leaseExpiresAt},
    data:{status:terminal,leaseOwner:null,leaseExpiresAt:null,planningDiagnostics:{...g,...audit},
      ...(["QUEUED","PROCESSING"].includes(j.status)?{completedAt:now,failureCode:code,failureMessage:"One-shot pilot closed by operator; evidence retained, no redispatch."}:{})}});
  if(changed.count!==1)refuse();
  if(j.target.status!==terminal){
    const t=await tx.rnDTarget.updateMany({where:{id:freshTargetId,status:j.target.status,currentJobId:freshJobId},data:{status:terminal}});
    if(t.count!==1)refuse();
  }
  return {id:freshJobId,status:terminal,submissionOutcome:outcome,dispatchBlocked:true,recordedGenerationAttempts:j.attemptCount,artifactAvailable:!!a?.artifact,publicationAllowed:false,learning:"DEFERRED"};
}
