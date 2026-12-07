const assert=require("node:assert/strict");
const {PrismaClient}=require("@prisma/client"), {Client}=require("pg"), {build}=require("esbuild");
const crypto=require("node:crypto");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
module.exports=async function validate(url){
 const u=new URL(url);
 assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/dmh_recovery_fixture");assert.equal(u.username,"fixture_owner");
 const original="rnd-italian-bob-pilot-20261206-001", successor=original+"-recovery-1", incident="cmxcwls440002mu02yvob80c5";
 const started=new Date("2026-12-07T06:43:05.147Z"), worker="rnd-italian-bob-pilot-worker-001",token=crypto.randomBytes(32).toString("hex");
 const headers={"x-rnd-worker-id":worker,"x-rnd-worker-protocol":"2","x-rnd-pilot-policy":"independent-qa-review-v1",
   "x-rnd-recovery-token":token,authorization:"Bearer local-fixture",origin:"https://fixture.invalid","content-type":"application/json"};
 const clients=Array.from({length:6},()=>new PrismaClient({datasources:{db:{url:url+"?connection_limit=1"}}}));
 const ctl=new Client({connectionString:url}),watch=new Client({connectionString:url});
 await ctl.connect();await watch.connect();
 let list=async()=>({blobs:[],hasMore:false});
 const mockKeys=["@/lib/prisma","@/auth","@vercel/blob","@vercel/oidc","./isolated-pilot.local","@/lib/rnd/isolated-pilot.local","node:crypto"];
 async function compile(contents){
  const bundle=await build({stdin:{contents,resolveDir:process.cwd()},platform:"node",format:"cjs",bundle:true,write:false,packages:"external",define:{"process.env":"fixtureEnv"},
   plugins:[{name:"fixture-io",setup(b){b.onResolve({filter:/.*/},x=>mockKeys.includes(x.path)?{path:x.path,external:true}:undefined)}}]});
  return new Function("require","module","exports","fixtureEnv",bundle.outputFiles[0].text);
 }
 const load=await compile('exports.pilot=require("./app/api/rnd/pilot/route");exports.claim=require("./app/api/rnd/worker/claim/route");exports.begin=require("./app/api/rnd/worker/submission/route");exports.prompt=require("./lib/rnd/prompt-catalog").buildRndPromptFromExport("italian-bob").prompt');

 const srcHash="e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5";
 function app(i,id,locked){
  const verify=async db=>{const [r]=await db.$queryRawUnsafe("select current_database() as db");assert.equal(r.db,"dmh_recovery_fixture")};
  const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"rnd/isolated-italian-bob-pilot",RND_WORKER_ISOLATED_JOB_ID:id,RND_MAX_GENERATION_ATTEMPTS:"1",
   RND_PILOT_STAGE_ENABLED:"0",RND_PILOT_GENERATION_ENABLED:locked?"0":"1",RND_PILOT_WORKER_ENABLED:locked?"0":"1",RND_PILOT_SOURCE_CONFIRMED:locked?"0":"1",
   RND_WORKER_TOKEN:"local-fixture",BLOB_READ_WRITE_TOKEN_STORE_ID:"store_ErwFOk17AEWS4n1e"};
  const mocks={"@/lib/prisma":{prisma:clients[i]},"@/auth":{auth:async()=>({user:{id:"fixture-admin",role:"ADMIN"}})},
   "./isolated-pilot.local":{verifyPilotDatabase:verify},"@/lib/rnd/isolated-pilot.local":{verifyPilotDatabase:verify},
   "@vercel/oidc":{getVercelOidcToken:async()=>"fixture"},"@vercel/blob":{list:opts=>list(opts),get:async key=>({statusCode:200,blob:{pathname:key,size:3180914},stream:new Response(Buffer.alloc(3180914,37)).body})},
   "node:crypto":{...crypto,createHash(...args){const h=crypto.createHash(...args);const update=h.update.bind(h);h.update=(x,...rest)=>Buffer.isBuffer(x)&&x.length===3180914&&x.equals(Buffer.alloc(3180914,37))?{digest:()=>srcHash}:update(x,...rest);return h;}}};
  const m={exports:{}};load(n=>mocks[n]??require(n),m,m.exports,env);return m.exports;
 }
 const db=clients[5], admin=clients.map((_,i)=>app(i,successor,true)), exe=clients.map((_,i)=>app(i,successor,false)), orig=app(4,original,false);
 const req=body=>new Request("https://fixture.invalid/api/rnd/pilot",{method:"POST",headers,body:JSON.stringify(body??{})});
 const grant=i=>admin[i].pilot.POST(req({purpose:"AUTHORIZE_SINGLE_PRE_SUBMISSION_RECOVERY",incident,digest:crypto.createHash("sha256").update(token).digest("hex")}));
 const claim=i=>exe[i].claim.POST(req());
 const begin=(app,id,gen)=>app.begin.POST(req({phase:"begin",jobId:id,attemptNumber:1,claimGeneration:gen.toISOString()}));
 const pass=(label,details)=>console.log("PASS",label,details??"");
 let originalAttempt;
 async function seed(){
  await db.rnDAttempt.deleteMany();await db.rnDJob.deleteMany();await db.rnDTarget.deleteMany();await db.rnDCampaign.deleteMany();await db.rnDAsset.deleteMany();
  const sourceId="cmxbzrt8e0000ml02qxnp1qa3",targetId=original+"-target",campaignId=original+"-campaign";
  await db.rnDAsset.create({data:{id:sourceId,kind:"SOURCE",storageKey:"rnd/sources/preview-dashboard/"+srcHash+".jpg",blobUrl:"https://fixture.invalid/source",mimeType:"image/jpeg",fileSize:3180914}});
  await db.rnDCampaign.create({data:{id:campaignId,name:"fixture",createdByUserId:"fixture-admin"}});
  await db.rnDTarget.create({data:{id:targetId,campaignId,targetType:"SINGLE",targetKey:"italian-bob",sourceAssetId:sourceId,hairstyleId:"cmv5mzbau0005nts4r8a8kqzi",currentJobId:original,status:"QUEUED"}});
  await db.rnDJob.create({data:{id:original,targetId,status:"QUEUED",startedAt:started,infrastructureRetryCount:1,maxGenerationAttempts:1,currentPrompt:orig.prompt}});
  originalAttempt=await db.rnDAttempt.create({data:{id:incident,jobId:original,attemptNumber:1,prompt:orig.prompt,promptRevision:"reserved-v2",verdict:"REFINE"}});
 }
 try{
  const pids=await Promise.all(clients.map(async db=>(await db.$queryRawUnsafe("select pg_backend_pid() as pid"))[0].pid));assert.equal(new Set(pids).size,6);pass("independent PostgreSQL backends",pids.join(","));
  await seed();
  const diagnostic=()=>admin[0].pilot.GET(new Request("https://fixture.invalid/api/rnd/pilot?diagnostic=recovery-storage"));
  assert.deepEqual(await (await diagnostic()).json(),{listing:"PASS",empty:true});
  list=async()=>({blobs:[{}]});assert.equal((await diagnostic()).status,409);
  list=async()=>{throw Error("denied")};assert.equal((await diagnostic()).status,503);pass("locked listing diagnostic: empty, occupied, denied");
  list=async()=>{throw Error("simulated private list failure")};
  assert.equal((await grant(0)).status,409);assert.equal(await db.rnDJob.count({where:{id:successor}}),0);pass("listing failure rolls back issuance");
  let entered,release;const atList=new Promise(r=>entered=r),hold=new Promise(r=>release=r);
  list=async()=>{entered();await hold;return {blobs:[]}};
  const delayed=grant(0);await atList;
  await ctl.query("begin");await ctl.query("set local lock_timeout='150ms'");
  await assert.rejects(ctl.query('select id from "RnDJob" where id=$1 for update',[original]),e=>e.code==="55P03");
  await ctl.query("rollback");release();assert.equal((await delayed).status,201);pass("slow Blob check retains original row lock; contender times out cleanly");
  await seed();
  list=async()=>({blobs:[]});
  await ctl.query("begin");
  await ctl.query('select id from "RnDJob" where id=$1 for update',[original]);
  try {
    await clients[0].$executeRawUnsafe("SET lock_timeout = '400ms'");
    assert.equal((await grant(0)).status,409);
    assert.equal(await db.rnDJob.count({where:{id:successor}}),0);
    pass("blocked issuer returns 409 after PostgreSQL lock timeout; no authorization persisted");
  } finally { await ctl.query("rollback");await clients[0].$executeRawUnsafe("RESET lock_timeout"); }
  let abortObserved=false;
  list=opts=>new Promise((_,reject)=>opts.abortSignal.addEventListener("abort",()=>{abortObserved=true;reject(Error("aborted"))},{once:true}));
  const t=Date.now();assert.equal((await grant(0)).status,409);assert.equal(await db.rnDJob.count({where:{id:successor}}),0);assert.ok(abortObserved && Date.now()-t<5000);pass("hung Blob check aborted; no grant or lingering row lock",Date.now()-t+" ms");
  list=async()=>({blobs:[]});await ctl.query("begin");await ctl.query('select id from "RnDAttempt" where id=$1 for update',[incident]);
  const deadlocks=async()=>Number((await watch.query("select deadlocks from pg_stat_database where datname=current_database()")).rows[0].deadlocks);
  const beforeDeadlocks=await deadlocks();
  const pending=grant(0);
  for(let n=0;n<150;n++){const {rows}=await watch.query("select cardinality(pg_blocking_pids($1)) as waits",[pids[0]]);if(rows[0].waits)break;await sleep(10);if(n===149)throw Error("fixture lock wait was not observed")}
  let deadlockCode;
  try{await ctl.query('select id from "RnDJob" where id=$1 for update',[original])}catch(e){deadlockCode=e.code}
  await ctl.query("rollback");const deadlockResponse=await pending;
  for(let n=0;n<100 && await deadlocks()===beforeDeadlocks;n++) await sleep(25);assert.ok(await deadlocks()>beforeDeadlocks);assert.ok(deadlockCode==="40P01"||deadlockResponse.status===409);assert.equal(await db.rnDJob.count({where:{id:successor}}),deadlockResponse.status===201?1:0);pass("opposite lock order resolves with rollback",JSON.stringify({postgresDeadlockDelta:(await deadlocks())-beforeDeadlocks,external:deadlockCode??"rolled back",route:deadlockResponse.status}));
  await seed();let results=await Promise.all([grant(0),grant(1),grant(2),begin(orig,original,started)]);
  assert.deepEqual(results.slice(0,3).map(x=>x.status).sort(),[201,409,409]);assert.equal(results[3].status,409);pass("three authorizations race original begin; exactly one successor");
  // A failing AFTER trigger simulates a write failure after the claim UPDATE and attempt INSERT.
  await ctl.query(`create function abort_fixture() returns trigger language plpgsql as $$begin raise exception 'fixture rollback'; end$$`);
  await ctl.query(`create trigger fixture_failure after insert on "RnDAttempt" for each row execute function abort_fixture()`);
  await assert.rejects(claim(0));await ctl.query('drop trigger fixture_failure on "RnDAttempt"');
  assert.equal(await db.rnDAttempt.count({where:{jobId:successor}}),0);
  assert.equal((await db.rnDJob.findUniqueOrThrow({where:{id:successor}})).startedAt,null);pass("claim write failure rolls back job lease and reservation");
  const claims=await Promise.all([claim(0),claim(1),claim(2)]);const jobs=await Promise.all(claims.map(r=>r.json()));
  assert.equal(jobs.filter(x=>x.job?.id===successor).length,1);assert.equal(await db.rnDAttempt.count({where:{jobId:successor}}),1);pass("three claims produce one reservation");
  const j=await db.rnDJob.findUniqueOrThrow({where:{id:successor}});
  await ctl.query(`create trigger fixture_failure after update on "RnDAttempt" for each row execute function abort_fixture()`);
  await assert.rejects(begin(exe[0],successor,j.startedAt));await ctl.query('drop trigger fixture_failure on "RnDAttempt"');
  assert.equal(await db.rnDAttempt.count({where:{generationStartedAt:{not:null}}}),0);pass("submission write failure rolls back intent");
  const intents=await Promise.all([begin(exe[0],successor,j.startedAt),begin(exe[1],successor,j.startedAt),begin(exe[2],successor,j.startedAt),begin(orig,original,started)]);
  assert.deepEqual(intents.map(x=>x.status).sort(),[200,409,409,409]);assert.equal(await db.rnDAttempt.count({where:{generationStartedAt:{not:null}}}),1);
  assert.deepEqual(await db.rnDAttempt.findUnique({where:{id:incident}}),originalAttempt);pass("four competing original/successor begins grant one intent; original evidence unchanged");
  await seed();await db.rnDJob.update({where:{id:original},data:{leaseOwner:worker,leaseExpiresAt:new Date(Date.now()+60000),status:"PROCESSING"}});
  const mixed=await Promise.all([begin(orig,original,started),grant(0)]);assert.deepEqual(mixed.map(r=>r.status),[200,409]);
  await db.rnDJob.update({where:{id:original},data:{leaseOwner:null,leaseExpiresAt:null,status:"QUEUED"}});
  assert.equal((await grant(1)).status,409);assert.equal(await db.rnDJob.count({where:{id:successor}}),0);pass("original begin wins: recovery remains denied after lease release");

  // Exact uncertain incident fixture; all writes below are to the guarded disposable PostgreSQL.
  const uncertain="cmxcyui3n0002nu028y5tvbeg", lease=new Date("2026-12-07T07:53:11.880Z"),
    start2=new Date("2026-12-07T07:45:50.932Z"), intent=new Date("2026-12-07T07:46:11.890Z");
  const closeBody={purpose:"CLOSE_UNCERTAIN_RECOVERY",incident,attempt:uncertain};
  const close=i=>admin[i].pilot.POST(req(closeBody));
  const review=()=>admin[0].pilot.GET(new Request("https://fixture.invalid/api/rnd/pilot?review=incident"));
  const readJob=()=>db.rnDJob.findUniqueOrThrow({where:{id:successor}});
  const readAttempt=()=>db.rnDAttempt.findUniqueOrThrow({where:{id:uncertain}});
  async function seedUncertain(){
    list=async()=>({blobs:[],hasMore:false});await seed();assert.equal((await grant(0)).status,201);
    await db.rnDJob.update({where:{id:successor},data:{status:"PROCESSING",startedAt:start2,leaseOwner:worker,leaseExpiresAt:lease}});
    await db.rnDTarget.update({where:{id:original+"-target"},data:{status:"PROCESSING",currentJobId:successor}});
    await db.rnDAttempt.create({data:{id:uncertain,jobId:successor,attemptNumber:1,prompt:orig.prompt,promptRevision:"reserved-v2",verdict:"REFINE",generationStartedAt:intent,errorCode:"RND_SUBMISSION_UNCERTAIN"}});
    const ws={workerState:"STOPPED",currentJobId:null,captureStatus:"FAIL",lastHeartbeatAt:new Date("2026-12-07T08:05:12.401Z")};
    await db.rnDWorkerStatus.upsert({where:{workerId:worker},create:{workerId:worker,...ws},update:ws});
  }
  await seedUncertain();const preservedOriginal=await db.rnDJob.findUniqueOrThrow({where:{id:original}}),preservedAttempt=await readAttempt(),beforeClose=await readJob();
  assert.equal((await review()).status,409);
  assert.equal((await exe[0].pilot.POST(req(closeBody))).status,409);
  assert.equal((await admin[0].pilot.POST(req({...closeBody,attempt:"wrong"}))).status,400);
  const foreignReq=new Request("https://fixture.invalid/api/rnd/pilot",{method:"POST",headers:{...headers,origin:"https://foreign.invalid"},body:JSON.stringify(closeBody)});
  assert.equal((await admin[0].pilot.POST(foreignReq)).status,403);
  assert.deepEqual(await readJob(),beforeClose);pass("uncertain close rejects unlocked scope, wrong attempt, foreign origin and premature review");

  list=async()=>({blobs:[{}],hasMore:false});assert.equal((await close(0)).status,409);
  list=async()=>{throw Error("denied")};assert.equal((await close(0)).status,409);
  let hung=false;list=opts=>new Promise((_,reject)=>opts.abortSignal.addEventListener("abort",()=>{hung=true;reject(Error("aborted"))},{once:true}));
  assert.equal((await close(0)).status,409);assert.ok(hung);
  assert.deepEqual(await readJob(),beforeClose);pass("uncertain close rejects occupied, failed and hung private listing without mutation");

  list=async()=>({blobs:[],hasMore:false});
  await db.rnDWorkerStatus.update({where:{workerId:worker},data:{workerState:"ONLINE"}});
  assert.equal((await close(0)).status,409);
  await db.rnDWorkerStatus.update({where:{workerId:worker},data:{workerState:"STOPPED"}});
  await db.rnDJob.update({where:{id:successor},data:{leaseExpiresAt:new Date(Date.now()+60000)}});
  assert.equal((await close(0)).status,409);
  await db.rnDJob.update({where:{id:successor},data:{leaseExpiresAt:lease}});
  await db.rnDAttempt.update({where:{id:uncertain},data:{submittedAt:intent}});
  assert.equal((await close(0)).status,409);
  await db.rnDAttempt.update({where:{id:uncertain},data:{submittedAt:null}});
  assert.equal((await readJob()).status,"PROCESSING");pass("uncertain close rejects live worker, changed lease and later submission evidence");

  await ctl.query("begin");await ctl.query('select id from "RnDJob" where id=$1 for update',[successor]);
  try{
    await clients[0].$executeRawUnsafe("SET lock_timeout='400ms'");
    assert.equal((await close(0)).status,409);
  }finally{await ctl.query("rollback");await clients[0].$executeRawUnsafe("RESET lock_timeout");}
  assert.equal((await readJob()).status,"PROCESSING");pass("uncertain close lock timeout preserves reservation");

  await ctl.query('create trigger fixture_failure after update on "RnDTarget" for each row execute function abort_fixture()');
  try{assert.equal((await close(0)).status,409);}finally{await ctl.query('drop trigger fixture_failure on "RnDTarget"');}
  assert.equal((await readJob()).status,"PROCESSING");assert.equal((await readJob()).leaseOwner,worker);
  assert.equal((await db.rnDTarget.findUniqueOrThrow({where:{id:original+"-target"}})).status,"PROCESSING");
  pass("uncertain close rolls back job write when target update fails");

  const competing=await Promise.all([close(0),close(1),close(2),grant(3),begin(exe[4],successor,start2)]);
  assert.deepEqual(competing.slice(0,3).map(r=>r.status).sort(),[200,409,409]);assert.equal(competing[3].status,409);assert.equal(competing[4].status,409);
  const closed=await readJob();assert.equal(closed.status,"FAILED");assert.equal(closed.attemptCount,0);assert.equal(closed.leaseOwner,null);assert.equal(closed.leaseExpiresAt,null);
  assert.equal(closed.planningDiagnostics.digest,beforeClose.planningDiagnostics.digest);assert.equal(closed.planningDiagnostics.reconciliation.dispatchBlocked,true);
  assert.deepEqual(await readAttempt(),preservedAttempt);assert.deepEqual(await db.rnDAttempt.findUnique({where:{id:incident}}),originalAttempt);assert.deepEqual(await db.rnDJob.findUnique({where:{id:original}}),preservedOriginal);
  assert.equal((await db.rnDTarget.findUniqueOrThrow({where:{id:original+"-target"}})).status,"FAILED");
  assert.equal((await close(0)).status,409);assert.equal((await grant(0)).status,409);assert.equal((await claim(1)).status,409);
  const terminal=await review();assert.equal(terminal.status,200);const disposition=await terminal.json();assert.equal(disposition.submissionStatus,"UNKNOWN");assert.equal(disposition.dispatchBlocked,true);assert.equal(disposition.recordedGenerationAttempts,0);assert.equal(disposition.artifactAvailable,false);assert.equal(disposition.publicationAllowed,false);
  assert.ok(!JSON.stringify(disposition).includes(beforeClose.planningDiagnostics.digest));assert.equal((await admin[0].pilot.GET(new Request("https://fixture.invalid/api/rnd/pilot?review=1"))).status,409);
  pass("three terminal closers race grant/begin: one close, no redispatch; original and successor attempt unchanged, review is incident-only");
 }finally{await Promise.all(clients.map(c=>c.$disconnect()));await ctl.end();await watch.end();}
};
