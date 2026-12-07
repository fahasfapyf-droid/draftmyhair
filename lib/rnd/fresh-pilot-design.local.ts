/**
 * DESIGN PROTOTYPE ONLY. No route, worker or deployment imports this module.
 * Testable control-plane contract for a new one-shot pilot. It grants no live authority.
 */
import { createHash, timingSafeEqual } from "node:crypto";
export const fresh = Object.freeze({
  branch:"rnd/isolated-italian-bob-pilot-002",
  job:"rnd-italian-bob-pilot-20261207-002",
  campaign:"rnd-italian-bob-pilot-20261207-002-campaign",
  target:"rnd-italian-bob-pilot-20261207-002-target",
  worker:"rnd-italian-bob-pilot-worker-002",
  style:"italian-bob",
  sourceId:"cmxbzrt8e0000ml02qxnp1qa3",
  sourceSha:"e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5",
  sourceSize:3180914,
  qwen:"67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2",
  smol:"0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58",
  model:"4 Neon",
  priorJobs:["rnd-italian-bob-pilot-20261206-001","rnd-italian-bob-pilot-20261206-001-recovery-1"],
  priorAttempts:["cmxcwls440002mu02yvob80c5","cmxcyui3n0002nu028y5tvbeg"],
  storagePrefix:"rnd/attempts/rnd-italian-bob-pilot-20261207-002/",
  markerDir:"DraftMyHair/FreshPilotPrivate/rnd-italian-bob-pilot-20261207-002",
  maxSubmissions:1,
  learning:"DEFERRED",
  publicationAllowed:false,
});
const hex=/^[a-f0-9]{64}$/;
const commitHex=/^[a-f0-9]{40}$/;
const deployment=/^dpl_[A-Za-z0-9]+$/;
const immutableHost=/^https:\/\/draftmyhair-[a-z0-9]+-draftmyhair\.vercel\.app$/;
export type Scope={branch:string;environment:string;jobIds:string[];workerId:string;commit:string;deployment:string;origin:string;databaseIdentityVerified:boolean;maxAttempts:number;flags:{stage:boolean;source:boolean;worker:boolean;generation:boolean}};
export type Approval={commit:string;lockedDeployment:string;lockedOrigin:string;executionDeployment?:string;executionOrigin?:string;digest:string;sourceSha:string;promptSha:string;adminId:string};
export type State={phase:"UNSTAGED"|"STAGED"|"CLAIMED"|"INTENT"|"RECEIPT"|"ARTIFACT"|"PRIMARY_PASS"|"HUMAN_APPROVAL"|"FAILED";
  approval?:Approval;attemptRows:0|1;dispatchConsumed:boolean;recordedGenerations:0|1;receipt:boolean;providerOutcome:"NOT_ATTEMPTED"|"UNKNOWN"|"RECEIPT_VERIFIED"|"ARTIFACT_VERIFIED";
  artifactSha?:string;claimFence?:string;leaseUntil?:number;failure?:string;lockedAgain:boolean;humanReview:"PENDING"|"NOT_AVAILABLE";publicationAllowed:false;learning:"DEFERRED"};
export const initial=():State=>({phase:"UNSTAGED",attemptRows:0,dispatchConsumed:false,recordedGenerations:0,receipt:false,providerOutcome:"NOT_ATTEMPTED",lockedAgain:false,humanReview:"NOT_AVAILABLE",publicationAllowed:false,learning:"DEFERRED"});
function reject(message:string):never{throw Error("FRESH_PILOT_"+message)}
function assert(condition:unknown,message:string):asserts condition{if(!condition)reject(message)}
export function scopeMatches(s:Scope,approval:Approval,mode:"locked"|"execution"){
  const f=s.flags;
  return s.branch===fresh.branch&&s.environment==="preview"&&s.jobIds.length===1&&s.jobIds[0]===fresh.job&&
    s.workerId===fresh.worker&&s.maxAttempts===1&&s.databaseIdentityVerified===true&&commitHex.test(s.commit)&&s.commit===approval.commit&&
    deployment.test(s.deployment)&&immutableHost.test(s.origin)&&s.deployment===(mode==="locked"?approval.lockedDeployment:approval.executionDeployment)&&
    s.origin===(mode==="locked"?approval.lockedOrigin:approval.executionOrigin)&&f.stage===false&&
    (mode==="locked"?f.source===false&&f.worker===false&&f.generation===false:f.source===true&&f.worker===true&&f.generation===true);
}
export function capabilityMatches(digest:string,token:string){
  if(!hex.test(digest)||!hex.test(token))return false;
  return timingSafeEqual(Buffer.from(digest,"hex"),createHash("sha256").update(token).digest());
}
export type Stage={type:"stage";scope:Scope;approval:Approval;ownerApproved:boolean;priorIncidentsClosed:boolean;oldMarkersPreserved:boolean;newIdsAbsent:boolean;privatePrefixEmpty:boolean;sourceVerified:boolean};
export type Bind={type:"bind";scope:Scope;executionDeployment:string;executionOrigin:string;ownerApproved:boolean};
type Fence={scope:Scope;token:string;claimFence:string;now:number};
export type Event=Stage|Bind|
  ({type:"claim";freshMarkerReserved:boolean;privatePrefixEmpty:boolean;sourceVerified:boolean;leaseUntil:number}&Fence)|
  ({type:"begin";exactPromptSha:string;attachmentSha:string;model:string;composerVerified:boolean;oneActionableSend:boolean;freshThread:boolean}&Fence)|
  ({type:"receipt";exactPromptSha:string;newConversation:boolean;oneUserTurn:boolean}&Fence)|
  ({type:"artifact";sha:string;privateReadbackVerified:boolean;nativeDownloadVerified:boolean;duplicate:boolean}&Fence)|
  ({type:"primary";modelSha:string;sourceSha:string;artifactSha:string;hardPass:boolean}&Fence)|
  ({type:"final";modelSha:string;sourceSha:string;artifactSha:string;hardPass:boolean}&Fence)|
  {type:"stop";reason:"PREFLIGHT_FAILED"|"SUBMISSION_UNKNOWN"|"RECEIPT_WITHOUT_ARTIFACT"|"QA_FAILED";scope:Scope;workerStopped:boolean;executionRevoked:boolean}|
  {type:"cleanup";scope:Scope;workerStopped:boolean;executionRevoked:boolean;portsIdle:boolean;bothOldMarkersPresent:boolean;freshMarkerPresent:boolean};

export function transition(state:State,event:Event):State{
  const s=structuredClone(state);
  if(event.type==="stage"){
    const a=event.approval;
    assert(s.phase==="UNSTAGED"&&event.ownerApproved&&event.priorIncidentsClosed&&event.oldMarkersPreserved&&event.newIdsAbsent&&event.privatePrefixEmpty&&event.sourceVerified,"STAGE_REFUSED");
    assert(scopeMatches(event.scope,a,"locked")&&hex.test(a.digest)&&hex.test(a.promptSha)&&a.sourceSha===fresh.sourceSha&&!!a.adminId&&!a.executionDeployment&&!a.executionOrigin,"STAGE_SCOPE");
    return {...s,phase:"STAGED",approval:structuredClone(a)};
  }
  const a=s.approval;assert(a,"NO_APPROVAL");
  if(event.type==="bind"){
    assert(s.phase==="STAGED"&&!a.executionDeployment&&event.ownerApproved&&scopeMatches(event.scope,a,"locked"),"EXECUTION_BIND_REFUSED");
    assert(deployment.test(event.executionDeployment)&&immutableHost.test(event.executionOrigin)&&event.executionDeployment!==a.lockedDeployment&&event.executionOrigin!==a.lockedOrigin,"EXECUTION_IDENTITY");
    return {...s,approval:{...a,executionDeployment:event.executionDeployment,executionOrigin:event.executionOrigin}};
  }
  if(event.type==="cleanup"){
    assert((s.phase==="FAILED"||s.phase==="HUMAN_APPROVAL")&&scopeMatches(event.scope,a,"locked")&&event.workerStopped&&event.executionRevoked&&event.portsIdle&&event.bothOldMarkersPresent&&event.freshMarkerPresent,"CLEANUP_UNVERIFIED");
    return {...s,lockedAgain:true};
  }
  if(event.type==="stop"){
    assert(!["UNSTAGED","FAILED","HUMAN_APPROVAL"].includes(s.phase)&&scopeMatches(event.scope,a,"locked")&&event.workerStopped&&event.executionRevoked,"STOP_REFUSED");
    const expected=s.phase==="STAGED"||s.phase==="CLAIMED"?"PREFLIGHT_FAILED":s.phase==="INTENT"?"SUBMISSION_UNKNOWN":s.phase==="RECEIPT"?"RECEIPT_WITHOUT_ARTIFACT":"QA_FAILED";
    assert(event.reason===expected,"STOP_REASON_MISMATCH");
    return {...s,phase:"FAILED",failure:event.reason,leaseUntil:undefined};
  }
  assert(scopeMatches(event.scope,a,"execution")&&capabilityMatches(a.digest,event.token)&&!s.lockedAgain,"EXECUTION_SCOPE");
  assert(Number.isFinite(event.now)&&typeof event.claimFence==="string"&&event.claimFence.length>0,"INVALID_FENCE");
  if(event.type==="claim"){
    assert(s.phase==="STAGED"&&!s.dispatchConsumed&&s.attemptRows===0&&event.freshMarkerReserved&&event.privatePrefixEmpty&&event.sourceVerified&&event.leaseUntil>event.now,"CLAIM_REFUSED");
    return {...s,phase:"CLAIMED",attemptRows:1,dispatchConsumed:true,claimFence:event.claimFence,leaseUntil:event.leaseUntil};
  }
  assert(s.attemptRows===1&&s.dispatchConsumed&&s.claimFence===event.claimFence&&typeof s.leaseUntil==="number"&&event.now<s.leaseUntil,"LEASE_FENCE");
  if(event.type==="begin"){
    assert(s.phase==="CLAIMED"&&event.exactPromptSha===a.promptSha&&event.attachmentSha===a.sourceSha&&event.model===fresh.model&&event.composerVerified&&event.oneActionableSend&&event.freshThread,"BEGIN_REFUSED");
    return {...s,phase:"INTENT",providerOutcome:"UNKNOWN"};
  }
  if(event.type==="receipt"){
    assert(s.phase==="INTENT"&&event.exactPromptSha===a.promptSha&&event.newConversation&&event.oneUserTurn,"RECEIPT_REFUSED");
    return {...s,phase:"RECEIPT",receipt:true,providerOutcome:"RECEIPT_VERIFIED"};
  }
  if(event.type==="artifact"){
    assert(s.phase==="RECEIPT"&&hex.test(event.sha)&&event.sha!==a.sourceSha&&event.privateReadbackVerified&&event.nativeDownloadVerified&&!event.duplicate,"ARTIFACT_REFUSED");
    return {...s,phase:"ARTIFACT",artifactSha:event.sha,recordedGenerations:1,providerOutcome:"ARTIFACT_VERIFIED"};
  }
  assert(event.sourceSha===a.sourceSha&&event.artifactSha===s.artifactSha,"QA_BYTES_MISMATCH");
  if(event.type==="primary"){
    assert(s.phase==="ARTIFACT"&&event.modelSha===fresh.qwen,"PRIMARY_REFUSED");
    return event.hardPass?{...s,phase:"PRIMARY_PASS"}:{...s,phase:"FAILED",failure:"PRIMARY_QA_FAILED",leaseUntil:undefined};
  }
  assert(event.type==="final"&&s.phase==="PRIMARY_PASS"&&event.modelSha===fresh.smol,"FINAL_REFUSED");
  return event.hardPass?{...s,phase:"HUMAN_APPROVAL",humanReview:"PENDING",leaseUntil:undefined}:{...s,phase:"FAILED",failure:"INDEPENDENT_QA_FAILED",leaseUntil:undefined};
}
