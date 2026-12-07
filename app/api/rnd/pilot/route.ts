import { incidentAttemptId, issueRecovery } from "@/lib/rnd/pilot-recovery.local";
import { closeUncertainSuccessor, closedUncertainDisposition, uncertainAttemptId, uncertaintyCloseLocked } from "@/lib/rnd/pilot-uncertain-close.local";
import { recoveryJobId, scopedPilotJobId } from "@/lib/rnd/pilot-contract.local";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { pilotScopeExact, pilotSourceChecksum, pilotSourceSize } from "@/lib/rnd/pilot-contract.local";
import { pilotIdentity } from "@/lib/rnd/pilot-route-gate.local";
import { stagePilot, catalogReconciliation, acquirePilotStageLock } from "@/lib/rnd/isolated-pilot.local";
import { pilotSourceKey, readPilotPrivateAsset, recoveryArtifactPrefixesEmpty } from "@/lib/rnd/pilot-storage.local";
import snapshot from "@/lib/rnd/data/pilot-catalog-snapshot.local.json";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
async function adminGate() {
  if (!pilotScopeExact()) return {denied:reply({code:"NOT_FOUND"},404)} as const;
  const identity=await pilotIdentity(); if(identity)return {denied:identity} as const;
  const session=await auth();
  if(!session?.user?.id||session.user.role!=="ADMIN")return {denied:reply({code:"UNAUTHORIZED"},401)} as const;
  return {adminId:session.user.id} as const;
}
export async function GET(request?:Request) {
  if(process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")return (await import("@/lib/rnd/fresh-pilot-admin.local")).freshAdminGet(request);
  const gate=await adminGate();if(gate.denied)return gate.denied;
  if (request && new URL(request.url).searchParams.get("diagnostic") === "recovery-storage") {
    if (scopedPilotJobId() !== recoveryJobId ||
        ["RND_PILOT_STAGE_ENABLED","RND_PILOT_SOURCE_CONFIRMED","RND_PILOT_GENERATION_ENABLED","RND_PILOT_WORKER_ENABLED"].some(key=>process.env[key]!=="0"))
      return reply({code:"RND_RECOVERY_LOCK_REQUIRED"},409);
    try {
      return await recoveryArtifactPrefixesEmpty()
        ? reply({listing:"PASS", empty:true})
        : reply({code:"RND_RECOVERY_PRIOR_ARTIFACT"},409);
    } catch { return reply({code:"RND_RECOVERY_STORAGE_UNVERIFIED"},503); }
  }
  if(request && new URL(request.url).searchParams.get("diagnostic")==="1") {
    if(process.env.RND_PILOT_GENERATION_ENABLED!=="0" || process.env.RND_PILOT_WORKER_ENABLED==="1")return reply({code:"RND_PILOT_DIAGNOSTIC_LOCKED"},409);
    let source="PASS",lock="PASS";
    try { await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize); } catch { source="RND_PILOT_SOURCE_READ_FAILED"; }
    try { await prisma.$transaction(async tx=>{await acquirePilotStageLock(tx)},{timeout:10000}); } catch { lock="RND_PILOT_STAGE_LOCK_FAILED"; }
    return reply({source,lock,generationLocked:true},source==="PASS"&&lock==="PASS"?200:409);
  }
  const mode=request ? new URL(request.url).searchParams.get("review") : null;
  if(mode==="incident"){
    if(!uncertaintyCloseLocked())return reply({code:"RND_RECOVERY_LOCK_REQUIRED"},409);
    const j=await prisma.rnDJob.findUnique({where:{id:recoveryJobId},include:{attempts:true,target:{select:{id:true,status:true,currentJobId:true}}}});
    const disposition=j&&j.target.status==="FAILED"&&j.target.currentJobId===recoveryJobId ? closedUncertainDisposition(j) : null;
    return disposition?reply(disposition):reply({code:"RND_UNCERTAIN_CLOSE_NOT_READY"},409);
  }
  if(mode!==null){
    if(process.env.RND_PILOT_GENERATION_ENABLED!=="0" || process.env.RND_PILOT_STAGE_ENABLED!=="0" || process.env.RND_PILOT_WORKER_ENABLED!=="0")return reply({code:"RND_PILOT_REVIEW_LOCKED"},409);
    const reviewed=await prisma.rnDJob.findUnique({where:{id:scopedPilotJobId()},include:{attempts:{where:{attemptNumber:1},include:{artifact:true}},target:{select:{targetKey:true,sourceAssetId:true}}}});
    if(!reviewed || reviewed.target.targetKey!=="italian-bob" || reviewed.target.sourceAssetId!=="cmxbzrt8e0000ml02qxnp1qa3" || !["HUMAN_APPROVAL","FAILED"].includes(reviewed.status) || reviewed.attemptCount!==1 || reviewed.attempts.length!==1)return reply({code:"RND_PILOT_REVIEW_NOT_READY"},409);
    const attempt=reviewed.attempts[0];
    if(mode==="1")return reply({jobId:reviewed.id,
      ...(reviewed.id===recoveryJobId ? {originalAttemptId:incidentAttemptId} : {}),status:reviewed.status,attemptId:attempt.id,attemptNumber:attempt.attemptNumber,verdict:attempt.verdict,overallScore:attempt.overallScore,qa:attempt.qaJson,artifactAvailable:!!attempt.artifact,hindsightRetention:"DEFERRED",publicationAllowed:false});
    if(mode!=="source"&&mode!=="artifact")return reply({code:"RND_PILOT_REVIEW_REQUEST"},400);
    try{
      const a=attempt.artifact;
      if(mode==="artifact"&&(!a||a.kind!=="GENERATED"||!a.checksum||!["image/jpeg","image/png","image/webp"].includes(a.mimeType)))return reply({code:"RND_PILOT_REVIEW_ARTIFACT_UNAVAILABLE"},404);
      const bytes=mode==="source"?await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize):await readPilotPrivateAsset(a!.storageKey,a!.checksum!,a!.fileSize);
      return new Response(new Uint8Array(bytes),{headers:{"content-type":mode==="source"?"image/jpeg":a!.mimeType,"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
    }catch{return reply({code:"RND_PILOT_REVIEW_READ_FAILED"},409);}
  }
  const rows=await prisma.hairstyle.findMany();
  const plan=catalogReconciliation(rows);
  const job=await prisma.rnDJob.findUnique({where:{id:scopedPilotJobId()},select:{id:true,status:true,attemptCount:true,maxGenerationAttempts:true}});
  return reply({job, catalog:{total:plan.catalogTotal,existing:plan.present,missing:plan.missing.length,conflicts:plan.conflicts.length},
    stageEnabled:process.env.RND_PILOT_STAGE_ENABLED==="1"&&process.env.RND_PILOT_GENERATION_ENABLED==="0",
    generationEnabled:process.env.RND_PILOT_GENERATION_ENABLED==="1"});
}
export async function POST(request:Request) {
  if(process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")return (await import("@/lib/rnd/fresh-pilot-admin.local")).freshAdminPost(request);
  const gate=await adminGate();if(gate.denied)return gate.denied;
  if(scopedPilotJobId() === recoveryJobId) {
    if (["RND_PILOT_STAGE_ENABLED","RND_PILOT_SOURCE_CONFIRMED","RND_PILOT_GENERATION_ENABLED","RND_PILOT_WORKER_ENABLED"].some(k=>process.env[k]!=="0")) return reply({code:"RND_RECOVERY_LOCK_REQUIRED"},409);
    if (request.headers.get("origin")!==new URL(request.url).origin) return reply({code:"RND_PILOT_ORIGIN"},403);
    const b=await request.json().catch(()=>null);
    if(b?.purpose==="CLOSE_UNCERTAIN_RECOVERY"){
      if(b.incident!==incidentAttemptId||b.attempt!==uncertainAttemptId||Object.keys(b).length!==3)return reply({code:"RND_UNCERTAIN_CLOSE_REQUEST"},400);
      try{return reply(await prisma.$transaction(tx=>closeUncertainSuccessor(tx,gate.adminId),{timeout:10000}));}
      catch{return reply({code:"RND_UNCERTAIN_CLOSE_REFUSED"},409);}
    }
    if (b?.purpose!=="AUTHORIZE_SINGLE_PRE_SUBMISSION_RECOVERY" || b.incident!==incidentAttemptId || typeof b.digest!=="string" || Object.keys(b).length!==3) return reply({code:"RND_RECOVERY_REQUEST"},400);
    try { return reply(await prisma.$transaction(tx=>issueRecovery(tx,gate.adminId,b.digest)),201); }
    catch { return reply({code:"RND_RECOVERY_REFUSED"},409); }
  }
  if(process.env.RND_PILOT_STAGE_ENABLED!=="1"||process.env.RND_PILOT_GENERATION_ENABLED!=="0")return reply({code:"RND_PILOT_STAGE_LOCKED"},409);
  const origin=request.headers.get("origin");
  if(!origin||origin!==new URL(request.url).origin)return reply({code:"RND_PILOT_ORIGIN"},403);
  const body=await request.json().catch(()=>null);
  if(!body||Object.keys(body).length!==1||body.purpose!=="STAGE_ITALIAN_BOB_PILOT")return reply({code:"RND_PILOT_REQUEST"},400);
  let bytes:Buffer;
  try { bytes=await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize); }
  catch { return reply({code:"RND_PILOT_SOURCE_READ_FAILED"},409); }
  try { return reply(await stagePilot(prisma,gate.adminId,bytes,snapshot)); }
  catch (error) {
    const safe=error instanceof Error && /^RND_PILOT_(?:ADMIN|CATALOG_SCOPE|CATALOG_SNAPSHOT|CATALOG_CONFLICT|CATALOG_COLLISION|STYLE|SOURCE|SOURCE_INTEGRITY|STAGE_LOCK|REPLAY_CONFLICT|DATABASE_IDENTITY|DATABASE_CONFIGURATION|DATABASE_SCOPE|SCOPE|STAGE_LOCKED)$/.test(error.message) ? error.message : "RND_PILOT_TRANSACTION_REJECTED";
    return reply({code:safe},409);
  }
}
