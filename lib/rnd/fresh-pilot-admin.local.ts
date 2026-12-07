import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { freshJobId, freshWorkerId, pilotSourceChecksum, pilotSourceSize } from "./pilot-contract.local";
import { freshScope, freshGrantBound, readFreshGrant, stageFresh, bindFresh, reconcileFresh, freshTargetId } from "./fresh-pilot-runtime.local";
import { verifyPilotDatabase, catalogReconciliation } from "./isolated-pilot.local";
import { freshArtifactPrefixEmpty, pilotSourceKey, readPilotPrivateAsset } from "./pilot-storage.local";
import { buildRndPromptFromExport } from "./prompt-catalog";
import { createHash } from "node:crypto";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
async function gate(){
 if(!freshScope("locked"))return null;
 await verifyPilotDatabase(prisma);
 const session=await auth();
 return session?.user?.role==="ADMIN"&&session.user.id?session.user.id:null;
}
export async function freshAdminGet(request?:Request){
 try{
  if(!await gate())return reply({code:"RND_FRESH_LOCKED_ADMIN_REQUIRED"},403);
  const q=new URL(request?.url??"https://fixture.invalid").searchParams;
  const j=await prisma.rnDJob.findUnique({where:{id:freshJobId},include:{attempts:{include:{artifact:true}},target:true}});
  const g=readFreshGrant(j?.planningDiagnostics??null);
  if(j&&(!g||!freshGrantBound(g,"locked")||j.targetId!==freshTargetId))return reply({code:"RND_FRESH_IDENTITY"},409);
  if(q.get("diagnostic")==="1"){
   await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize);
   return reply({source:"PASS",generationLocked:true,privatePrefixEmpty:await freshArtifactPrefixEmpty()});
  }
  if(q.has("review")){
   if(!j||!g||!["FAILED","HUMAN_APPROVAL"].includes(j.status)||j.leaseOwner||j.leaseExpiresAt||j.attempts.length>1)return reply({code:"RND_FRESH_REVIEW_NOT_READY"},409);
   if(g.cleanupVerified!==true||g.dispatchBlocked!==true)return reply({code:"RND_FRESH_CLEANUP_NOT_ATTESTED"},409);
   const a=j.attempts[0],mode=q.get("review");
   if(mode==="source"||mode==="artifact"){
     if(mode==="artifact"&&(!a?.artifact||!a.artifact.checksum||a.artifact.kind!=="GENERATED"))return reply({code:"RND_FRESH_ARTIFACT_UNAVAILABLE"},404);
     const bytes=mode==="source"?await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize):await readPilotPrivateAsset(a!.artifact!.storageKey,a!.artifact!.checksum!,a!.artifact!.fileSize);
     return new Response(new Uint8Array(bytes),{headers:{"content-type":mode==="source"?"image/jpeg":a!.artifact!.mimeType,"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
   }
   if(mode!=="1"&&mode!=="incident")return reply({code:"RND_FRESH_REVIEW_REQUEST"},400);
   return reply({id:j.id,status:j.status,attemptId:a?.id??null,submissionOutcome:g.submissionOutcome,dispatchConsumed:g.dispatchConsumed,dispatchBlocked:true,recordedGenerationAttempts:j.attemptCount,artifactAvailable:!!a?.artifact,qa:mode==="1"?a?.qaJson??null:undefined,publicationAllowed:false,learning:"DEFERRED"});
  }
  const p=catalogReconciliation(await prisma.hairstyle.findMany());
  return reply({job:j?{id:j.id,status:j.status,attemptCount:j.attemptCount,dispatchConsumed:g?.dispatchConsumed}:null,
    catalog:{total:p.catalogTotal,existing:p.present,missing:p.missing.length,conflicts:p.conflicts.length},
    proposedPromptSha:createHash("sha256").update(buildRndPromptFromExport("italian-bob").prompt).digest("hex"),
    sourceSha:pilotSourceChecksum,stageEnabled:false,generationEnabled:false});
 }catch{return reply({code:"RND_FRESH_DIAGNOSTIC_REFUSED"},409)}
}
export async function freshAdminPost(request:Request){
 try{
  const admin=await gate();if(!admin)return reply({code:"RND_FRESH_LOCKED_ADMIN_REQUIRED"},403);
  if(request.headers.get("origin")!==new URL(request.url).origin)return reply({code:"RND_FRESH_ORIGIN"},403);
  const b=await request.json().catch(()=>null);
  if(b?.purpose==="STAGE_FRESH_ITALIAN_BOB_002"&&Object.keys(b).length===4&&b.sourceSha===pilotSourceChecksum&&typeof b.digest==="string"&&typeof b.promptSha==="string"){
   return reply(await prisma.$transaction(tx=>stageFresh(tx,admin,b.digest,b.promptSha),{timeout:30000}),201);
  }
  if(b?.purpose==="BIND_FRESH_EXECUTION_002"&&Object.keys(b).length===3&&typeof b.deployment==="string"&&typeof b.host==="string"){
   return reply(await prisma.$transaction(tx=>bindFresh(tx,admin,b.deployment,b.host),{timeout:10000}));
  }
  if(b?.purpose==="RECONCILE_FRESH_002_AFTER_VERIFIED_CLEANUP"&&Object.keys(b).length===4&&typeof b.executionDeployment==="string"&&b.operatorVerifiedRevocation===true&&typeof b.markerPresent==="boolean"){
   return reply(await prisma.$transaction(tx=>reconcileFresh(tx,admin,b.executionDeployment,b.markerPresent),{timeout:30000}));
  }
  return reply({code:"RND_FRESH_REQUEST"},400);
 }catch{return reply({code:"RND_FRESH_TRANSACTION_REFUSED"},409)}
}
