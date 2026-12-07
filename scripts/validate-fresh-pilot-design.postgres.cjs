// Prototype only: no live route imports this file. The launcher creates a disposable loopback DB.
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {transformSync}=require("esbuild");
const {PrismaClient}=require("@prisma/client"), {Client}=require("pg");
const mod={exports:{}};
new Function("require","module","exports",transformSync(readFileSync("lib/rnd/fresh-pilot-design.local.ts","utf8"),{loader:"ts",format:"cjs"}).code)(require,mod,mod.exports);
const {fresh,initial,transition}=mod.exports;
const hash=x=>createHash("sha256").update(x).digest("hex");
const prompt="Synthetic fixture prompt only; no live request";
const token="a".repeat(64),promptSha=hash(prompt);
const approval={commit:"b".repeat(40),lockedDeployment:"dpl_FixtureLocked",lockedOrigin:"https://draftmyhair-fixturelocked-draftmyhair.vercel.app",digest:hash(token),sourceSha:fresh.sourceSha,promptSha,adminId:"fixture-admin"};
const locked={branch:fresh.branch,environment:"preview",jobIds:[fresh.job],workerId:fresh.worker,commit:approval.commit,deployment:approval.lockedDeployment,origin:approval.lockedOrigin,databaseIdentityVerified:true,maxAttempts:1,flags:{stage:false,source:false,worker:false,generation:false}};
const exec={...locked,deployment:"dpl_FixtureExecution",origin:"https://draftmyhair-fixtureexecution-draftmyhair.vercel.app",flags:{stage:false,source:true,worker:true,generation:true}};
const stage={type:"stage",scope:locked,approval,ownerApproved:true,priorIncidentsClosed:true,oldMarkersPreserved:true,newIdsAbsent:true,privatePrefixEmpty:true,sourceVerified:true};
const bind={type:"bind",scope:locked,executionDeployment:exec.deployment,executionOrigin:exec.origin,ownerApproved:true};
const now=Date.now(),claimFence=new Date(now).toISOString();
const f={scope:exec,token,claimFence,now};
const claim={...f,type:"claim",freshMarkerReserved:true,privatePrefixEmpty:true,sourceVerified:true,leaseUntil:now+60000};
const begin={...f,type:"begin",exactPromptSha:promptSha,attachmentSha:fresh.sourceSha,model:"4 Neon",composerVerified:true,oneActionableSend:true,freshThread:true};
const receipt={...f,type:"receipt",exactPromptSha:promptSha,newConversation:true,oneUserTurn:true};
const stop={type:"stop",reason:"SUBMISSION_UNKNOWN",scope:locked,workerStopped:true,executionRevoked:true};
const clean={type:"cleanup",scope:locked,workerStopped:true,executionRevoked:true,portsIdle:true,bothOldMarkersPresent:true,freshMarkerPresent:true};
const json=s=>JSON.parse(JSON.stringify(s));
module.exports=async function validate(url){
 const u=new URL(url);
 assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/dmh_recovery_fixture");assert.equal(u.username,"fixture_owner");
 const clients=Array.from({length:5},()=>new PrismaClient({datasources:{db:{url:url+"?connection_limit=1"}}}));
 const db=clients[4],ctl=new Client({connectionString:url});await ctl.connect();
 const priorCampaign=fresh.priorJobs[0]+"-campaign",priorTarget=fresh.priorJobs[0]+"-target";
 const pass=s=>console.log("PASS",s);
 try{
  const ids=await Promise.all(clients.map(async c=>(await c.$queryRawUnsafe("select pg_backend_pid() as pid"))[0].pid));
  assert.equal(new Set(ids).size,5);pass("five independent PostgreSQL backends");
  // Historical rows are synthetic sentinels, not copied live data. Source metadata is a test stub.
  await db.rnDAsset.create({data:{id:fresh.sourceId,kind:"SOURCE",storageKey:"fixture/source",blobUrl:"https://fixture.invalid/source",mimeType:"image/jpeg",fileSize:fresh.sourceSize,checksum:fresh.sourceSha}});
  await db.rnDCampaign.create({data:{id:priorCampaign,name:"historical fixture",createdByUserId:"fixture-admin"}});
  await db.rnDTarget.create({data:{id:priorTarget,campaignId:priorCampaign,targetType:"SINGLE",targetKey:fresh.style,sourceAssetId:fresh.sourceId,currentJobId:fresh.priorJobs[1],status:"FAILED"}});
  await db.rnDJob.create({data:{id:fresh.priorJobs[0],targetId:priorTarget,status:"QUEUED",maxGenerationAttempts:1,currentPrompt:"historical original sentinel"}});
  await db.rnDJob.create({data:{id:fresh.priorJobs[1],targetId:priorTarget,status:"FAILED",maxGenerationAttempts:1,currentPrompt:"historical recovery sentinel",planningDiagnostics:{reconciliation:{state:"SUBMISSION_UNKNOWN_CLOSED",dispatchBlocked:true}}}});
  for(let i=0;i<2;i++)await db.rnDAttempt.create({data:{id:fresh.priorAttempts[i],jobId:fresh.priorJobs[i],attemptNumber:1,prompt:"historical attempt sentinel "+i,promptRevision:"reserved-v2",verdict:"REFINE",...(i?{generationStartedAt:new Date("2026-12-07T07:46:11.890Z"),errorCode:"RND_SUBMISSION_UNCERTAIN"}:{})}});
  const snapshot=async()=>({jobs:await db.rnDJob.findMany({where:{id:{in:fresh.priorJobs}},orderBy:{id:"asc"}}),attempts:await db.rnDAttempt.findMany({where:{id:{in:fresh.priorAttempts}},orderBy:{id:"asc"}}),target:await db.rnDTarget.findUniqueOrThrow({where:{id:priorTarget}}),campaign:await db.rnDCampaign.findUniqueOrThrow({where:{id:priorCampaign}})});
  const old=await snapshot();
  const get=()=>db.rnDJob.findUniqueOrThrow({where:{id:fresh.job}});
  const reservation=()=>db.rnDAttempt.findMany({where:{jobId:fresh.job}});
  // The pure contract is exercised under real locks and existing Prisma tables. No HTTP route is wired.
  async function issue(i){
   return clients[i].$transaction(async tx=>{
    await tx.$queryRawUnsafe("SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('dmh-fresh-pilot-design-fixture'))");
    const absent=!(await tx.rnDJob.findUnique({where:{id:fresh.job}}))&&!(await tx.rnDTarget.findUnique({where:{id:fresh.target}}))&&!(await tx.rnDCampaign.findUnique({where:{id:fresh.campaign}}));
    const s=transition(initial(),{...stage,newIdsAbsent:absent});
    await tx.rnDCampaign.create({data:{id:fresh.campaign,name:"fresh design fixture",createdByUserId:"fixture-admin",autoAdvanceEnabled:false}});
    await tx.rnDTarget.create({data:{id:fresh.target,campaignId:fresh.campaign,targetType:"SINGLE",targetKey:fresh.style,sourceAssetId:fresh.sourceId,currentJobId:fresh.job,status:"QUEUED"}});
    await tx.rnDJob.create({data:{id:fresh.job,targetId:fresh.target,status:"QUEUED",currentPrompt:prompt,maxGenerationAttempts:1,planningDiagnostics:json(s)}});
    return true;
   });
  }
  async function event(i,e){
   return clients[i].$transaction(async tx=>{
    await tx.$queryRawUnsafe('SELECT id FROM "RnDJob" WHERE id=$1 FOR UPDATE',fresh.job);
    const j=await tx.rnDJob.findUniqueOrThrow({where:{id:fresh.job}});
    const before=j.planningDiagnostics,after=transition(before,e);
    if(e.type==="claim"){
     await tx.rnDJob.update({where:{id:fresh.job},data:{status:"PROCESSING",leaseOwner:fresh.worker,leaseExpiresAt:new Date(e.leaseUntil),startedAt:new Date(e.now)}});
     await tx.rnDAttempt.create({data:{id:"fresh-design-attempt",jobId:fresh.job,attemptNumber:1,prompt,promptRevision:"reserved-v2",verdict:"REFINE"}});
     await tx.rnDTarget.update({where:{id:fresh.target},data:{status:"PROCESSING"}});
    }else if(e.type==="begin"){
     await tx.rnDAttempt.update({where:{id:"fresh-design-attempt"},data:{generationStartedAt:new Date(e.now),errorCode:"RND_SUBMISSION_UNCERTAIN"}});
    }else if(e.type==="receipt"){
     await tx.rnDAttempt.update({where:{id:"fresh-design-attempt"},data:{submittedAt:new Date(e.now),errorCode:"RND_SUBMITTED"}});
    }else if(e.type==="stop"){
     await tx.rnDJob.update({where:{id:fresh.job},data:{status:"FAILED",leaseOwner:null,leaseExpiresAt:null,completedAt:new Date(),failureCode:"RND_SUBMISSION_UNCERTAIN"}});
     await tx.rnDTarget.update({where:{id:fresh.target},data:{status:"FAILED"}});
    }
    await tx.rnDJob.update({where:{id:fresh.job},data:{planningDiagnostics:json(after)}});
    return true;
   });
  }
  let r=await Promise.allSettled([issue(0),issue(1),issue(2)]);assert.equal(r.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(await db.rnDJob.count({where:{id:fresh.job}}),1);assert.equal(await db.rnDCampaign.count({where:{id:fresh.campaign}}),1);
  assert.equal(await db.rnDTarget.count({where:{id:fresh.target}}),1);pass("three concurrent stage requests create exactly one separate campaign/target/job");
  await event(0,bind);
  await ctl.query("create function abort_fresh_fixture() returns trigger language plpgsql as $$begin raise exception 'fixture rollback'; end$$");
  await ctl.query('create trigger fresh_fixture_failure after insert on "RnDAttempt" for each row execute function abort_fresh_fixture()');
  try{await assert.rejects(event(0,claim));}finally{await ctl.query('drop trigger fresh_fixture_failure on "RnDAttempt"')}
  assert.equal((await get()).status,"QUEUED");assert.equal((await get()).planningDiagnostics.dispatchConsumed,false);assert.equal((await reservation()).length,0);
  pass("injected claim failure rolls back lease and dispatch consumption");
  r=await Promise.allSettled([event(0,claim),event(1,claim),event(2,claim)]);assert.equal(r.filter(x=>x.status==="fulfilled").length,1);
  assert.equal((await reservation()).length,1);assert.equal((await get()).planningDiagnostics.dispatchConsumed,true);
  assert.equal((await get()).attemptCount,0);pass("three claims produce one durable reservation, zero recorded generations");
  await ctl.query('create trigger fresh_fixture_failure after update on "RnDAttempt" for each row execute function abort_fresh_fixture()');
  try{await assert.rejects(event(0,begin));}finally{await ctl.query('drop trigger fresh_fixture_failure on "RnDAttempt"')}
  assert.equal((await reservation())[0].generationStartedAt,null);assert.equal((await get()).planningDiagnostics.phase,"CLAIMED");pass("injected intent failure rolls back both attempt and state");
  await assert.rejects(event(0,{...begin,claimFence:"stale"}));await assert.rejects(event(0,{...begin,now:claim.leaseUntil}));
  r=await Promise.allSettled([event(0,begin),event(1,begin),event(2,begin),event(3,begin)]);
  assert.equal(r.filter(x=>x.status==="fulfilled").length,1);assert.equal((await reservation())[0].errorCode,"RND_SUBMISSION_UNCERTAIN");
  const evidence=await reservation();pass("four begin requests produce one durable intent; stale/expired fence refused");
  // Deliberately do not fabricate a provider receipt. Terminal stop keeps uncertainty.
  await event(0,stop);await event(0,clean);
  assert.equal((await get()).status,"FAILED");assert.equal((await get()).leaseOwner,null);assert.equal((await get()).planningDiagnostics.providerOutcome,"UNKNOWN");
  assert.equal((await get()).planningDiagnostics.dispatchConsumed,true);assert.equal((await get()).planningDiagnostics.lockedAgain,true);assert.equal((await get()).attemptCount,0);
  assert.deepEqual(await reservation(),evidence);await assert.rejects(event(1,claim));await assert.rejects(event(2,begin));await assert.rejects(event(3,receipt));await assert.rejects(issue(0));
  assert.deepEqual(await snapshot(),old);pass("unknown terminal disposition preserves intent and both historical jobs/attempts/target; zero replay");
 }finally{await Promise.all(clients.map(c=>c.$disconnect()));await ctl.end()}
};
