// Actual route handlers, isolated disposable PostgreSQL and synthetic I/O. Never use live DB.
const assert=require("node:assert/strict");
const {PrismaClient}=require("@prisma/client"),{Client}=require("pg"),{build}=require("esbuild"),crypto=require("node:crypto");
const catalog=require("../lib/rnd/data/pilot-catalog-snapshot.local.json");
module.exports=async function validate(url){
 const u=new URL(url);assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/dmh_recovery_fixture");assert.equal(u.username,"fixture_owner");
 const original="rnd-italian-bob-pilot-20261206-001",successor=original+"-recovery-1",incident="cmxcwls440002mu02yvob80c5",uncertain="cmxcyui3n0002nu028y5tvbeg";
 const job="rnd-italian-bob-pilot-20261207-002",worker="rnd-italian-bob-pilot-worker-002",branch="rnd/isolated-italian-bob-pilot-002";
 const source="cmxbzrt8e0000ml02qxnp1qa3",srcHash="e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5",size=3180914;
 const token=crypto.randomBytes(32).toString("hex"),hash=x=>crypto.createHash("sha256").update(x).digest("hex");
 const lockedId="dpl_FixtureLocked",execId="dpl_FixtureExecute",lockedHost="draftmyhair-fixturelocked-draftmyhair.vercel.app",execHost="draftmyhair-fixtureexec-draftmyhair.vercel.app";
 const headers={"x-rnd-worker-id":worker,"x-rnd-worker-protocol":"2","x-rnd-pilot-policy":"independent-qa-review-v1","x-rnd-fresh-token":token,authorization:"Bearer local-fixture","content-type":"application/json",origin:"https://fixture.invalid"};
 const clients=Array.from({length:5},()=>new PrismaClient({datasources:{db:{url:url+"?connection_limit=1"}}})),db=clients[4],ctl=new Client({connectionString:url});
 await ctl.connect();
 const sharp=require("sharp"),width=640,height=768;
 const pixels=Buffer.alloc(width*height*3);for(let i=0;i<pixels.length;i++)pixels[i]=90+((i*19+Math.floor(i/29))%90);
 const jpg=await sharp(pixels,{raw:{width,height,channels:3}}).jpeg({quality:95}).toBuffer();
 const sourceBytes=Buffer.concat([jpg,Buffer.alloc(size-jpg.length)]);
 const generated=await sharp(jpg).png().toBuffer();
 const objects=new Map();let puts=0,corrupt=false;
 const srcKey="rnd/sources/preview-dashboard/"+srcHash+".jpg";
 const emptyList=async opts=>({blobs:[...objects.keys()].filter(k=>k.startsWith(opts.prefix)).map(pathname=>({pathname})),hasMore:false});
 let list=emptyList;
 const keys=["@/lib/prisma","@/auth","@vercel/blob","@vercel/oidc","node:crypto"];
 const bundle=await build({stdin:{contents:'exports.artifacts=require("./app/api/rnd/worker/artifacts/route");exports.report=require("./app/api/rnd/worker/report/route");exports.pilot=require("./app/api/rnd/pilot/route");exports.claim=require("./app/api/rnd/worker/claim/route");exports.begin=require("./app/api/rnd/worker/submission/route");exports.hello=require("./app/api/rnd/worker/hello/route");exports.release=require("./app/api/rnd/worker/release/route");exports.scope=require("./lib/rnd/worker-job-scope");exports.prompt=require("./lib/rnd/prompt-catalog").buildRndPromptFromExport("italian-bob").prompt',resolveDir:process.cwd()},platform:"node",format:"cjs",bundle:true,write:false,packages:"external",define:{"process.env":"fixtureEnv"},plugins:[{name:"fixture-io",setup(b){b.onResolve({filter:/.*/},x=>keys.includes(x.path)?{path:x.path,external:true}:undefined)}}]});
 const load=new Function("require","module","exports","fixtureEnv",bundle.outputFiles[0].text);
 function app(i,locked,extra={}){
  const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:branch,VERCEL_GIT_COMMIT_SHA:"b".repeat(40),VERCEL_DEPLOYMENT_ID:locked?lockedId:execId,VERCEL_URL:locked?lockedHost:execHost,RND_WORKER_ISOLATED_JOB_ID:job,RND_WORKER_ISOLATED_JOB_IDS:job,RND_MAX_GENERATION_ATTEMPTS:"1",RND_PILOT_STAGE_ENABLED:"0",RND_PILOT_SOURCE_CONFIRMED:locked?"0":"1",RND_PILOT_WORKER_ENABLED:locked?"0":"1",RND_PILOT_GENERATION_ENABLED:locked?"0":"1",RND_WORKER_TOKEN:"local-fixture",BLOB_READ_WRITE_TOKEN_STORE_ID:"store_ErwFOk17AEWS4n1e",RND_DATABASE_EXPECTED_PROJECT_ID:"flat-block-22639366",RND_DATABASE_EXPECTED_BRANCH_ID:"br-summer-forest-b8qqkw44",RND_DATABASE_EXPECTED_ENDPOINT_HOST:"ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech",RND_DATABASE_EXPECTED_PORT:"5432",RND_DATABASE_EXPECTED_DATABASE:"dmh_rnd",RND_DATABASE_EXPECTED_ROLE:"dmh_rnd_app",DATABASE_URL:"postgresql://dmh_rnd_app:fixture@ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech:5432/dmh_rnd",...extra};
  // No external connection: this proxy verifies the actual disposable DB then simulates the expected identity result only.
  function proxy(c){return new Proxy(c,{get(target,k){if(k==="$queryRaw")return async(strings,...args)=>{if(strings.join("").includes("current_database() AS database_name")){const [row]=await target.$queryRawUnsafe("select current_database() as db");assert.equal(row.db,"dmh_recovery_fixture");return [{database_name:"dmh_rnd",role_name:"dmh_rnd_app"}]}return target.$queryRaw(strings,...args)};const v=target[k];return typeof v==="function"?v.bind(target):v}})}
  const mocks={"@/lib/prisma":{prisma:proxy(clients[i])},"@/auth":{auth:async()=>({user:{id:"fixture-admin",role:"ADMIN"}})},"@vercel/oidc":{getVercelOidcToken:async()=>"fixture"},"@vercel/blob":{list:opts=>list(opts),get:async(key,opts)=>{assert.equal(opts.access,"private");const bytes=key===srcKey?sourceBytes:objects.get(key);if(!bytes)return null;return {statusCode:200,blob:{pathname:key,size:bytes.length},stream:new Response(corrupt&&key!==srcKey?Buffer.alloc(bytes.length,1):bytes).body}},put:async(key,bytes,opts)=>{assert.equal(opts.access,"private");assert.equal(opts.addRandomSuffix,false);assert.ok(key.startsWith("rnd/attempts/"+job+"/1-"));assert.ok(!objects.has(key));puts++;objects.set(key,Buffer.from(bytes));return {url:"https://fixture.invalid/"+key}},del:async()=>assert.fail("fresh artifact must be retained")},"node:crypto":{...crypto,createHash(...a){const h=crypto.createHash(...a),up=h.update.bind(h);h.update=(x,...rest)=>Buffer.isBuffer(x)&&x.length===size&&x.equals(sourceBytes)?{digest:()=>srcHash}:up(x,...rest);return h;}}};
  const m={exports:{}};load(n=>mocks[n]??require(n),m,m.exports,env);return m.exports;
 }
 const admin=clients.map((_,i)=>app(i,true)),exe=clients.map((_,i)=>app(i,false)),prompt=admin[0].prompt,promptSha=hash(prompt);
 const req=(body,h={})=>new Request("https://fixture.invalid/api/rnd/pilot",{method:"POST",headers:{...headers,...h},body:JSON.stringify(body??{})});
 const issue=i=>admin[i].pilot.POST(req({purpose:"STAGE_FRESH_ITALIAN_BOB_002",sourceSha:srcHash,digest:hash(token),promptSha}));
 const claim=i=>exe[i].claim.POST(req());
 const send=(i,phase,gen,extra={})=>exe[i].begin.POST(req({jobId:job,attemptNumber:1,claimGeneration:gen.toISOString(),phase,promptSha,attachmentSha:srcHash,...extra}));
 const read=()=>db.rnDJob.findUniqueOrThrow({where:{id:job}}),attempts=()=>db.rnDAttempt.findMany({where:{jobId:job}});
 const oldSnapshot=async()=>({jobs:await db.rnDJob.findMany({where:{id:{in:[original,successor]}},orderBy:{id:"asc"}}),attempts:await db.rnDAttempt.findMany({where:{id:{in:[incident,uncertain]}},orderBy:{id:"asc"}}),target:await db.rnDTarget.findUniqueOrThrow({where:{id:original+"-target"}})});
 try{
  const pids=await Promise.all(clients.map(c=>c.$queryRawUnsafe("select pg_backend_pid() as pid")));assert.equal(new Set(pids.map(x=>x[0].pid)).size,5);console.log("PASS five actual PostgreSQL backends");
  await db.user.create({data:{id:"fixture-admin",role:"ADMIN",emailVerified:new Date()}});
  await db.hairstyle.createMany({data:catalog.map(x=>({...x,id:x.promptKey==="italian-bob"?"cmv5mzbau0005nts4r8a8kqzi":x.id}))});
  await db.rnDAsset.create({data:{id:source,kind:"SOURCE",storageKey:"rnd/sources/preview-dashboard/"+srcHash+".jpg",blobUrl:"https://fixture.invalid/source",mimeType:"image/jpeg",fileSize:size,checksum:srcHash,immutable:true}});
  await db.rnDCampaign.create({data:{id:original+"-campaign",name:"historical fixture",createdByUserId:"fixture-admin",autoAdvanceEnabled:false}});
  await db.rnDTarget.create({data:{id:original+"-target",campaignId:original+"-campaign",targetType:"SINGLE",targetKey:"italian-bob",hairstyleId:"cmv5mzbau0005nts4r8a8kqzi",sourceAssetId:source,currentJobId:successor,status:"FAILED"}});
  await db.rnDJob.create({data:{id:original,targetId:original+"-target",status:"QUEUED",startedAt:new Date("2026-12-07T06:43:05.147Z"),infrastructureRetryCount:1,maxGenerationAttempts:1,currentPrompt:prompt}});
  const completion=new Date("2026-12-07T09:42:58.196Z");
  await db.rnDJob.create({data:{id:successor,targetId:original+"-target",status:"FAILED",maxGenerationAttempts:1,currentPrompt:prompt,startedAt:new Date("2026-12-07T07:45:50.932Z"),failureCode:"RND_SUBMISSION_UNCERTAIN",completedAt:completion,planningDiagnostics:{incident,digest:"a".repeat(64),authorizedBy:"fixture-admin",reconciliation:{state:"SUBMISSION_UNKNOWN_CLOSED",dispatchBlocked:true,originalAttemptId:incident,attemptId:uncertain,reconciledBy:"fixture-admin",reconciledAt:completion.toISOString()}}}});
  await db.rnDAttempt.create({data:{id:incident,jobId:original,attemptNumber:1,prompt,promptRevision:"reserved-v2",verdict:"REFINE"}});
  await db.rnDAttempt.create({data:{id:uncertain,jobId:successor,attemptNumber:1,prompt,promptRevision:"reserved-v2",verdict:"REFINE",generationStartedAt:new Date("2026-12-07T07:46:11.890Z"),errorCode:"RND_SUBMISSION_UNCERTAIN"}});
  const prior=await oldSnapshot();
  assert.equal((await exe[0].pilot.POST(req({purpose:"STAGE_FRESH_ITALIAN_BOB_002",sourceSha:srcHash,digest:hash(token),promptSha}))).status,403);
  assert.equal((await admin[0].pilot.POST(req({purpose:"STAGE_FRESH_ITALIAN_BOB_002",sourceSha:srcHash,digest:hash(token),promptSha},{origin:"https://foreign.invalid"}))).status,403);
  assert.equal((await admin[0].pilot.POST(req({purpose:"STAGE_FRESH_ITALIAN_BOB_002",sourceSha:srcHash,digest:hash(token),promptSha:"b".repeat(64)}))).status,409);
  list=async()=>({blobs:[{}],hasMore:false});assert.equal((await issue(0)).status,409);list=async()=>({blobs:[],hasMore:false});
  assert.equal(await db.rnDJob.count({where:{id:job}}),0);
  let res=await Promise.all([issue(0),issue(1),issue(2)]);assert.deepEqual(res.map(x=>x.status).sort(),[201,409,409]);assert.equal(await db.rnDCampaign.count({where:{id:job+"-campaign"}}),1);console.log("PASS actual locked stage, scope/origin/prompt/storage checks, three requests one job");
  const bind=()=>admin[0].pilot.POST(req({purpose:"BIND_FRESH_EXECUTION_002",deployment:execId,host:execHost}));
  assert.equal((await exe[0].hello.GET(new Request("https://fixture.invalid",{headers}))).status,409);
  assert.equal((await bind()).status,200);assert.equal((await bind()).status,409);
  const hello=await exe[0].hello.GET(new Request("https://fixture.invalid",{headers}));assert.equal(hello.status,200);assert.equal((await hello.json()).pilotJobId,job);
  assert.equal((await exe[0].hello.GET(new Request("https://fixture.invalid",{headers:{...headers,"x-rnd-fresh-token":"a".repeat(64)}}))).status,409);
  assert.equal((await app(0,false,{VERCEL_DEPLOYMENT_ID:"dpl_Other"}).hello.GET(new Request("https://fixture.invalid",{headers}))).status,409);
  assert.equal(app(0,false,{VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main"}).scope.checkRndWorkerJobScope(job).ok,false);console.log("PASS bound deployment, exact capability, cross-branch rejection");
  if(process.argv[3]==="unclaimed"||process.argv[3]==="claimed"){
    const claimed=process.argv[3]==="claimed";
    if(claimed){
      assert.equal((await (await claim(0)).json()).job.id,job);
      await db.rnDWorkerStatus.create({data:{workerId:worker,workerState:"STOPPED",currentJobId:null,lastHeartbeatAt:new Date()}});
      await db.rnDJob.update({where:{id:job},data:{leaseExpiresAt:new Date(Date.now()-60000)}});
    }
    const evidence=await attempts();
    const close=await admin[0].pilot.POST(req({purpose:"RECONCILE_FRESH_002_AFTER_VERIFIED_CLEANUP",executionDeployment:execId,operatorVerifiedRevocation:true,markerPresent:claimed}));
    assert.equal(close.status,200);const v=await close.json();assert.equal(v.submissionOutcome,"NOT_ATTEMPTED");assert.equal(v.dispatchBlocked,true);assert.equal(v.recordedGenerationAttempts,0);
    assert.deepEqual(await attempts(),evidence);assert.equal((await claim(0)).status,409);assert.deepEqual(await oldSnapshot(),prior);
    console.log("PASS scenario",process.argv[3],"terminal pre-send closure; no replay");return;
  }
  await ctl.query("create function abort_fresh_route() returns trigger language plpgsql as $$begin raise exception 'fixture rollback'; end$$");
  await ctl.query('create trigger fresh_route_failure after insert on "RnDAttempt" for each row execute function abort_fresh_route()');try{await assert.rejects(claim(0))}finally{await ctl.query('drop trigger fresh_route_failure on "RnDAttempt"')}
  assert.equal((await read()).status,"QUEUED");assert.equal((await read()).planningDiagnostics.dispatchConsumed,false);assert.equal((await attempts()).length,0);
  res=await Promise.all([claim(0),claim(1),claim(2)]);const bodies=await Promise.all(res.map(r=>r.json()));assert.equal(bodies.filter(x=>x.job?.id===job).length,1);assert.equal((await attempts()).length,1);assert.equal((await read()).planningDiagnostics.dispatchConsumed,true);console.log("PASS actual claim transaction rollback and concurrent one-shot dispatch consumption");
  const j=await read(),gen=j.startedAt;
  assert.equal((await send(0,"begin",gen,{promptSha:"b".repeat(64)})).status,409);
  assert.equal((await send(0,"begin",gen,{attachmentSha:"b".repeat(64)})).status,409);
  assert.equal((await send(0,"submitted",gen)).status,409);assert.equal((await send(0,"quota_blocked",gen)).status,409);
  await ctl.query('create trigger fresh_route_failure after update on "RnDAttempt" for each row execute function abort_fresh_route()');try{await assert.rejects(send(0,"begin",gen))}finally{await ctl.query('drop trigger fresh_route_failure on "RnDAttempt"')}
  assert.equal((await attempts())[0].generationStartedAt,null);
  res=await Promise.all([send(0,"begin",gen),send(1,"begin",gen),send(2,"begin",gen),send(3,"begin",gen)]);assert.deepEqual(res.map(x=>x.status).sort(),[200,409,409,409]);
  assert.equal((await attempts())[0].errorCode,"RND_SUBMISSION_UNCERTAIN");assert.equal((await read()).attemptCount,0);
  const scenario=process.argv[3]??"success";
  const review=mode=>admin[0].pilot.GET(new Request("https://fixture.invalid/api/rnd/pilot?review="+mode));
  const closeBody={purpose:"RECONCILE_FRESH_002_AFTER_VERIFIED_CLEANUP",executionDeployment:execId,operatorVerifiedRevocation:true,markerPresent:true};
  const close=()=>admin[0].pilot.POST(req(closeBody));
  const stop=async()=>{await db.rnDWorkerStatus.create({data:{workerId:worker,workerState:"STOPPED",currentJobId:null,lastHeartbeatAt:new Date()}});if((await read()).leaseOwner)await db.rnDJob.update({where:{id:job},data:{leaseExpiresAt:new Date(Date.now()-60000)}})};
  function upload(i,g,bytes=generated,type="image/png"){
    const f=new FormData();f.set("jobId",job);f.set("attemptNumber","1");f.set("claimGeneration",g.toISOString());f.set("file",new Blob([bytes],{type}),"fixture.png");
    const h={...headers};delete h["content-type"];
    return exe[i].artifacts.POST(new Request("https://fixture.invalid/api/rnd/worker/artifacts",{method:"POST",headers:h,body:f}));
  }
  const artifactGet=(id,app=exe[0])=>app.artifacts.GET(new Request("https://fixture.invalid/api/rnd/worker/artifacts?"+new URLSearchParams({jobId:job,artifactId:id,attemptNumber:"1",claimGeneration:gen.toISOString()}),{headers}));
  if(scenario==="unknown"){
    const evidence=await attempts();await stop();const r=await close();assert.equal(r.status,200);assert.equal((await r.json()).submissionOutcome,"UNKNOWN");assert.deepEqual(await attempts(),evidence);
  }else{
    assert.equal((await upload(0,gen)).status,409);assert.equal(puts,0);
    assert.equal((await send(0,"submitted",gen)).status,200);
    assert.equal((await upload(0,gen,Buffer.from("invalid image"))).status,415);
    assert.equal((await upload(0,gen,sourceBytes,"image/jpeg")).status,409);
    assert.equal((await upload(0,new Date(gen.getTime()-1))).status,409);
    if(scenario==="orphan"){
      corrupt=true;assert.equal((await upload(0,gen)).status,409);corrupt=false;assert.equal(objects.size,1);assert.equal(puts,1);
      assert.equal((await upload(0,gen)).status,409);assert.equal(puts,1);assert.equal((await attempts())[0].artifactId,null);
      await stop();assert.equal((await close()).status,409);
    }else{
      res=await Promise.all([upload(0,gen),upload(1,gen),upload(2,gen)]);
      assert.deepEqual(res.map(x=>x.status).sort(),[200,409,409]);assert.equal(puts,1);assert.equal(objects.size,1);
      const asset=(await res.find(x=>x.status===200).json()).asset;
      assert.equal(asset.checksum,hash(generated));assert.equal((await attempts())[0].artifactId,asset.id);
      const bytes=await artifactGet(asset.id);assert.equal(bytes.status,200);assert.equal(bytes.headers.get("x-rnd-sha256"),asset.checksum);assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),generated);
      corrupt=true;assert.equal((await artifactGet(asset.id)).status,502);corrupt=false;
      assert.equal((await artifactGet("foreign")).status,409);assert.equal((await artifactGet(asset.id,admin[0])).status,409);
      console.log("PASS artifact receipt fence, invalid/source/stale refusal, concurrent upload one private PUT, verified readback and corruption refusal");
      const primary={overall:9.8,identity:9.8,styleAccuracy:9.8,rootIntegration:9.8,lightingConsistency:9.8,hairOnly:"PASS",artifacts:"NONE",verdict:"APPROVE",reason:"Synthetic evaluator fixture only.",refinement:""};
      const meta={provider:"local-qwen3-vl",modelAlias:"Qwen3VL-8B-Instruct",modelSha256:"67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2",serverSha256:"cf71ce63369f729a212b61041ffee09ed110c8ee9ff5cc3ca0bdfb170ace5a52",pass:"PRIMARY",latencyMs:1,promptTokens:null,completionTokens:null,sourceSha256:srcHash,generatedSha256:hash(generated),inputSha256:hash("fixture comparison"),imageWidth:1024,imageHeight:800};
      const final={...meta,provider:"local-smolvlm2",modelAlias:"SmolVLM2-2.2B-Instruct",modelSha256:"0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58",pass:"FINAL_ADVERSARIAL"};
      const report=(i,extra={})=>exe[i].report.POST(req({jobId:job,attemptNumber:1,claimGeneration:gen.toISOString(),artifactId:asset.id,qa:primary,finalVerification:{...primary,verdict:"PASS"},localQa:{verificationMode:"independent-smolvlm2",primary:meta,final},...extra}));
      const variants={"primary-fail":{qa:{...primary,styleAccuracy:8,verdict:"REGENERATE"},finalVerification:null,localQa:{verificationMode:"independent-smolvlm2",primary:meta,final:null}},"secondary-fail":{finalVerification:{...primary,identity:8,verdict:"REJECT"}},"same-model":{localQa:{verificationMode:"independent-smolvlm2",primary:meta,final:{...meta,pass:"FINAL_ADVERSARIAL"}}},"wrong-bytes":{localQa:{verificationMode:"independent-smolvlm2",primary:meta,final:{...final,generatedSha256:hash("wrong")}}},"early-secondary":{qa:{...primary,identity:8,verdict:"REGENERATE"}},"QA-unavailable":{qaError:{code:"RND_LOCAL_QA_INFRASTRUCTURE",message:"fixture timeout"}}};
      assert.equal((await report(0,{errorCode:"FIXTURE_ERROR"})).status,409);
      if(scenario==="success"){
        res=await Promise.all([report(0),report(1),report(2)]);assert.deepEqual(res.map(x=>x.status).sort(),[200,409,409]);
        assert.equal((await read()).status,"HUMAN_APPROVAL");const a=(await attempts())[0];assert.equal(a.qaJson.localQa.final.provider,"local-smolvlm2");assert.equal(a.qaJson.learning.decision,"HUMAN_REVIEW_REQUIRED");assert.equal(a.aiGatePassed,true);
      }else{
        assert.ok(variants[scenario]);const r=await report(0,variants[scenario]);assert.equal(r.status,200);assert.equal((await read()).status,"FAILED");assert.equal((await read()).infrastructureRetryCount,0);
      }
      assert.equal((await read()).attemptCount,1);assert.equal((await attempts())[0].artifactId,asset.id);
      assert.equal((await review("1")).status,409);await stop();assert.equal((await close()).status,200);
      const reviewed=await review("1");assert.equal(reviewed.status,200);const v=await reviewed.json();assert.equal(v.status,scenario==="success"?"HUMAN_APPROVAL":"FAILED");assert.equal(v.publicationAllowed,false);assert.equal(v.learning,"DEFERRED");
      const img=await review("artifact");assert.equal(img.status,200);assert.deepEqual(Buffer.from(await img.arrayBuffer()),generated);
      assert.equal((await review("source")).status,200);
      const foreign=app(0,false,{VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",RND_WORKER_ISOLATED_JOB_ID:"",RND_WORKER_ISOLATED_JOB_IDS:""});
      assert.equal((await foreign.report.GET(new Request("https://fixture.invalid/api/rnd/worker/report?jobId="+job,{headers}))).status,403);
    }
  }
  assert.equal((await claim(0)).status,409);assert.deepEqual(await oldSnapshot(),prior);assert.equal(await db.hairstyle.count(),162);assert.equal(await db.promptVersion.count(),0);
  console.log("PASS scenario",scenario,"historical fixture evidence unchanged; no publication or replay");

 }finally{await Promise.all(clients.map(c=>c.$disconnect()));await ctl.end()}
};
