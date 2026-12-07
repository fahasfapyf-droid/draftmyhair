const assert = require("node:assert/strict");
const { test } = require("node:test");
const { build } = require("esbuild");
const { createHash } = require("node:crypto");
const catalog = require("../lib/rnd/data/dmh-promptversion-export.json");

// Offline only: actual route handlers with an in-memory Prisma double.
// No .env, database, browser, storage, provider or model connections.
test("Existing RnDJob queue handoff rehearsal, no generation", async t => {
  const style = catalog.styles.find(s=>s.promptKey==="italian-bob");
  const bytes=Buffer.from("synthetic source fixture, not a photo");
  const checksum=createHash("sha256").update(bytes).digest("hex");
  const source={id:"fixture-source",kind:"SOURCE",storageKey:"rnd/sources/preview-dashboard/"+checksum+".jpg",blobUrl:"https://fixture.invalid/source",mimeType:"image/jpeg",fileSize:bytes.length,width:1,height:1,checksum};
  const styleRow={...style,slug:"italian-bob"};
  const old={id:"historical-unlisted",status:"QUEUED",attemptCount:0};
  const jobs=new Map([[old.id,old]]), targets=new Map(), attempts=new Map();
  let campaign, dbCalls=0, sourceReads=0;
  const getJob=id=>jobs.get(id);
  const prisma={
    hairstyle:{findMany:async q=>q.where.id.in.includes(style.id)?[styleRow]:[]},
    rnDAsset:{findMany:async q=>q.where.id.in.includes(source.id)?[source]:[],findUnique:async q=>q.where.id===source.id?source:null},
    rnDCampaign:{create:async({data})=>(campaign={id:"fixture-campaign",...data})},
    rnDTarget:{
      create:async({data})=>{const target={id:"fixture-target",...data,sourceAsset:source};targets.set(target.id,target);return target},
      update:async({where,data})=>Object.assign(targets.get(where.id),data)
    },
    rnDJob:{
      create:async({data})=>{const j={id:"fixture-job",attemptCount:0,infrastructureRetryCount:0,startedAt:null,maxGenerationAttempts:5,...data};jobs.set(j.id,j);return j},
      findMany:async({where})=>{assert.equal(where.id,"fixture-job");return []},
      findFirst:async({where})=>{assert.equal(where.id,"fixture-job");const j=getJob(where.id);return j?.status===where.status?{...j}:null},
      updateMany:async({where,data})=>{assert.equal(where.id,"fixture-job");const j=getJob(where.id);if(!j||where.status!==j.status||(where.startedAt?.getTime()??null)!==(j.startedAt?.getTime()??null)||(where.leaseOwner&&j.leaseOwner!==where.leaseOwner))return {count:0};Object.assign(j,data);return {count:1}},
      findUnique:async({where})=>{const j=getJob(where.id);return j?{...j,target:targets.get(j.targetId)}:null}
    },
    rnDAttempt:{
      findUnique:async({where})=>attempts.get(where.jobId_attemptNumber.jobId+":"+where.jobId_attemptNumber.attemptNumber)??null,
      create:async({data})=>{assert.equal(data.jobId,"fixture-job");assert.equal(data.submittedAt,null);const a={id:"fixture-reservation",...data};attempts.set(data.jobId+":"+data.attemptNumber,a);return a}
    },
    $queryRaw:async()=>{dbCalls++;return []},
    $transaction:async fn=>fn(prisma)
  };
  const mocks={
    "@/auth":{auth:async()=>({user:{id:"fixture-admin",role:"ADMIN"}})},
    "@/lib/prisma":{prisma},
    "@/lib/rnd/artifact-checksums":{readPriorRndArtifactChecksums:async()=>[]},
    "@/lib/rnd/source-asset":{fetchRndSourceAsset:async asset=>{sourceReads++;assert.equal(asset.checksum,checksum);return {buffer:bytes,mimeType:source.mimeType}}},
    "@/lib/rnd/worker-auth":{requireRndWorker:header=>header==="Bearer fixture"?null:new Response(null,{status:401}),RND_WORKER_LEASE_SECONDS:120,RND_WORKER_PROTOCOL_VERSION:"2",MAX_RND_INFRASTRUCTURE_RETRIES:3},
    "@/lib/rnd/autonomous-prompt":{generateAutonomousPrompt:async(_instruction,{targetKey})=>routes.catalog.buildRndPromptFromExport(targetKey)}
  };
  const entry='exports.run=require("./app/api/rnd/dashboard/run/route");exports.claim=require("./app/api/rnd/worker/claim/route");exports.source=require("./app/api/rnd/worker/source/route");exports.heartbeat=require("./app/api/rnd/worker/heartbeat/route");exports.catalog=require("./lib/rnd/prompt-catalog");exports.budget=require("./lib/rnd/retry-policy");';
  const compiled=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,platform:"node",format:"cjs",packages:"external",plugins:[{name:"fixture-boundaries",setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,external:true}:undefined)}}]});
  const routes={};
  new Function("require","exports","module",compiled.outputFiles[0].text)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),routes,{exports:routes});
  Object.assign(process.env,{VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"rnd/fresh-batch-preview-deploy",RND_WORKER_ISOLATED_JOB_ID:"rnd-no-generation-20261206-001",RND_WORKER_ISOLATED_JOB_IDS:"",RND_MAX_GENERATION_ATTEMPTS:"1"});
  const url="https://fixture.invalid";
  const headers={authorization:"Bearer fixture","x-rnd-worker-protocol":"2","x-rnd-worker-id":"fixture-worker","content-type":"application/json"};
  const req=(body,override={})=>new Request(url,{method:"POST",headers:{...headers,...override},body:body===undefined?undefined:JSON.stringify(body)});
  const assignments={assignments:[{styleId:style.id,sourceAssetId:source.id}]};
  await t.test("transport branch still rejects normal enqueue and claim without writes",async()=>{
    assert.equal((await routes.run.POST(req(assignments))).status,409);
    assert.equal((await routes.claim.POST(req())).status,409);
    assert.equal(jobs.size,1);assert.equal(dbCalls,0);assert.equal(attempts.size,0);
  });
  // Hypothetical separate generation branch, ONLY inside mocked process.
  process.env.VERCEL_GIT_COMMIT_REF="offline-fixture";
  process.env.RND_WORKER_ISOLATED_JOB_ID="fixture-job";
  await t.test("existing normal admin enqueue binds pinned Italian Bob and selected asset",async()=>{
    const res=await routes.run.POST(req(assignments));assert.equal(res.status,200);
    assert.equal((await res.json()).created,1);
    const j=getJob("fixture-job"),target=targets.get(j.targetId);
    assert.equal(target.hairstyleId,style.id);assert.equal(target.sourceAssetId,source.id);
    assert.equal(j.currentPrompt,routes.catalog.buildRndPromptFromExport("italian-bob").prompt);
    assert.equal(j.status,"QUEUED");assert.equal(attempts.size,0);
    // Reproduce a real route/schema mismatch: admin route omits explicit budget;
    // Prisma default is 5 but worker's absolute maximum is 4.
    assert.equal(j.maxGenerationAttempts,5);assert.throws(()=>routes.budget.generationBudget(j.maxGenerationAttempts),/INVALID_ATTEMPT_BUDGET/);
    assert.equal(campaign.autoAdvanceEnabled,true);
    console.log("CONFIRMED admin enqueue omits durable budget; default 5 violates worker ceiling 4");
  });
  let claim;
  await t.test("one-attempt fixture with explicit budget claims only allowlisted job",async()=>{
    const j=getJob("fixture-job");j.maxGenerationAttempts=1; // fixture repair only, not a live DB change
    const res=await routes.claim.POST(req());assert.equal(res.status,200);claim=(await res.json()).job;
    assert.equal(claim.id,j.id);assert.equal(claim.sourceAsset.id,source.id);
    assert.equal(claim.sourceAsset.checksum,checksum);assert.equal(j.status,"PROCESSING");
    assert.equal(attempts.size,1);assert.equal([...attempts.values()][0].submittedAt,null);
    assert.equal(old.status,"QUEUED");
    assert.equal((await (await routes.claim.POST(req())).json()).job,null);
    assert.equal(attempts.size,1);
  });
  await t.test("heartbeat and worker source handoff reject wrong lease or asset",async()=>{
    const body={jobId:claim.id,claimGeneration:claim.claimGeneration};
    assert.equal((await routes.heartbeat.POST(req(body,{"x-rnd-worker-id":"wrong"}))).status,409);
    assert.equal((await routes.heartbeat.POST(req(body))).status,200);
    const get=(id,worker="fixture-worker")=>routes.source.GET(new Request(url+"?assetId="+id+"&jobId="+claim.id+"&claimGeneration="+encodeURIComponent(claim.claimGeneration),{headers:{...headers,"x-rnd-worker-id":worker}}));
    assert.equal((await get("wrong-asset")).status,403);
    assert.equal((await get(source.id,"wrong")).status,409);
    assert.equal(sourceReads,0);
    const res=await get(source.id);assert.equal(res.status,200);assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes);assert.equal(sourceReads,1);
    assert.equal([...attempts.values()][0].submittedAt,null);assert.equal(old.status,"QUEUED");
  });
});
