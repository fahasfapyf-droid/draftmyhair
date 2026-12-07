const assert=require("node:assert/strict");
const {test}=require("node:test");
const {build}=require("esbuild");
const crypto=require("node:crypto");
const snapshot=require("../lib/rnd/data/pilot-catalog-snapshot.local.json");

test("Pilot route integration with offline Prisma and Blob fixtures",async t=>{
  const expectedChecksum="e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5";
  // Synthetic bytes, no photograph or actual user asset. Only this fixture digest is mocked.
  const fixtureSource=Buffer.alloc(3180914, 73);
  const sourceKey="rnd/sources/preview-dashboard/"+expectedChecksum+".jpg";
  const mockCrypto={...crypto,createHash(...args){
    const h=crypto.createHash(...args);
    return {update(bytes,...rest){
      if(Buffer.isBuffer(bytes)&&bytes.equals(fixtureSource))return {digest:()=>expectedChecksum};
      h.update(bytes,...rest);return h;
    }};
  }};
  let oidcAvailable=true, corruptRead=false, blobWrites=0, blobReads=0;
  const objects=new Map([[sourceKey,fixtureSource]]);
  let privateOrphan=false;
  const mocks={
    "node:crypto":mockCrypto,
    "@/lib/prisma":{get prisma(){return db}},
    "@/auth":{auth:async()=>admin?{user:{id:"fixture-admin",role:"ADMIN"}}:null},
    "@/lib/rnd/worker-auth":{requireRndWorker:header=>header==="Bearer local-fixture"?null:Response.json({code:"UNAUTHORIZED"},{status:401}),RND_WORKER_PROTOCOL_VERSION:"2",RND_WORKER_LEASE_SECONDS:120,MAX_RND_INFRASTRUCTURE_RETRIES:3},
    "@/lib/rnd/artifact-checksums":{readPriorRndArtifactChecksums:async()=>[]},
    "@/lib/rnd/autonomous-prompt":{},
    "@/lib/rnd/qa":{},
    "@/lib/rnd/image-integrity":{},
    "@/lib/rnd/qa-hard-gate":{},
    "@/lib/rnd/prompt":{},
    "@vercel/oidc":{getVercelOidcToken:async()=>{if(!oidcAvailable)throw Error("OIDC unavailable");return "fixture-only-oidc";}},
    "@vercel/blob":{
      list:async(opts)=>({blobs:privateOrphan?[{}]:[],hasMore:false}),
      get:async(key,opts)=>{assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-only-oidc");assert.equal(opts.access,"private");assert.equal(opts.useCache,false);assert.equal(opts.token,undefined);blobReads++;
        const bytes=objects.get(key);return bytes?{statusCode:200,blob:{pathname:key,size:bytes.length},stream:new Response(corruptRead?Buffer.alloc(bytes.length,0):bytes).body}:null;},
      put:async(key,bytes,opts)=>{assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-only-oidc");assert.equal(opts.access,"private");assert.equal(opts.token,undefined);blobWrites++;objects.set(key,Buffer.from(bytes));return {url:"https://fixture.invalid/"+key};}
    }
  };
  const compiled=await build({stdin:{contents:'exports.contract=require("./lib/rnd/pilot-contract.local");exports.prepare=require("./lib/rnd/isolated-pilot.local");exports.storage=require("./lib/rnd/pilot-storage.local");exports.prompt=require("./lib/rnd/prompt-catalog");exports.pilot=require("./app/api/rnd/pilot/route");exports.hello=require("./app/api/rnd/worker/hello/route");exports.claim=require("./app/api/rnd/worker/claim/route");exports.source=require("./app/api/rnd/worker/source/route");exports.artifacts=require("./app/api/rnd/worker/artifacts/route");exports.report=require("./app/api/rnd/worker/report/route");exports.submission=require("./app/api/rnd/worker/submission/route");exports.heartbeat=require("./app/api/rnd/worker/heartbeat/route");exports.release=require("./app/api/rnd/worker/release/route");exports.status=require("./app/api/rnd/worker/status/route");exports.identity=require("./app/api/rnd/worker/identity/route");exports.run=require("./app/api/rnd/dashboard/run/route");exports.refinement=require("./app/api/rnd/worker/apply-refinement/route");exports.producer=require("./app/api/rnd/producer/enqueue/route");exports.scope=require("./lib/rnd/worker-job-scope");',resolveDir:process.cwd()},bundle:true,write:false,platform:"node",format:"cjs",packages:"external",plugins:[{name:"offline-boundaries",setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,external:true}:undefined)}}]});
  const m={};new Function("require","exports","module",compiled.outputFiles[0].text)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,{exports:m});
  const {contract:c,prepare:p,storage:s}=m;
  const localStyle={...snapshot.find(x=>x.id===c.pilotCanonicalStyleId),id:c.pilotLocalStyleId};
  const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:c.pilotBranch,VERCEL_URL:"draftmyhair-fixture-draftmyhair.vercel.app",
    RND_WORKER_ISOLATED_JOB_ID:c.pilotJobId,RND_WORKER_ISOLATED_JOB_IDS:"",RND_MAX_GENERATION_ATTEMPTS:"1",
    RND_PILOT_STAGE_ENABLED:"1",RND_PILOT_GENERATION_ENABLED:"0",
    RND_DATABASE_EXPECTED_PROJECT_ID:"flat-block-22639366",RND_DATABASE_EXPECTED_BRANCH_ID:"br-summer-forest-b8qqkw44",
    RND_DATABASE_EXPECTED_ENDPOINT_HOST:"ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech",
    RND_DATABASE_EXPECTED_PORT:"5432",RND_DATABASE_EXPECTED_DATABASE:"dmh_rnd",RND_DATABASE_EXPECTED_ROLE:"dmh_rnd_app",
    DATABASE_URL:"postgres://dmh_rnd_app:fixture@ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech/dmh_rnd",
    BLOB_READ_WRITE_TOKEN_STORE_ID:"store_ErwFOk17AEWS4n1e",BLOB_READ_WRITE_TOKEN:"generic-token-must-not-be-used"};
  Object.assign(process.env,env);
  const history={id:"historical-unlisted",status:"QUEUED",attemptCount:0,maxGenerationAttempts:1};
  const base=()=>({styles:[localStyle],jobs:[history],targets:[],campaigns:[],attempts:[],assets:[]});
  let state=structuredClone(base()), identity="dmh_rnd_app", admin=true, failCreate=false, txCalls=0;
  const source={id:c.pilotSourceId,kind:"SOURCE",immutable:true,checksum:expectedChecksum,fileSize:c.pilotSourceSize,storageKey:sourceKey,mimeType:"image/jpeg",blobUrl:"https://fixture.invalid/source",width:1856,height:2304};
  function jobWithRelations(st,id){const j=st.jobs.find(r=>r.id===id);if(!j)return null;const target=st.targets.find(x=>x.id===j.targetId);return {...j,attempts:st.attempts.filter(a=>a.jobId===id).map(a=>({...a,artifact:st.assets.find(x=>x.id===a.artifactId)??null})),target:target?{...target,sourceAsset:source,campaign:st.campaigns.find(x=>x.id===target.campaignId)}:null}}
  function attemptWithArtifact(st,where){const a=st.attempts.find(a=>where.id?a.id===where.id:a.jobId===where.jobId_attemptNumber?.jobId&&a.attemptNumber===where.jobId_attemptNumber?.attemptNumber);return a?{...a,artifact:st.assets.find(x=>x.id===a.artifactId)??null}:null}
  let txTail=Promise.resolve();
  const db={
    rnDAttempt:{findUnique:async({where})=>attemptWithArtifact(state,where)},
    hairstyle:{findMany:async()=>state.styles},
    rnDJob:{findUnique:async({where})=>jobWithRelations(state,where.id),updateMany:async({where,data})=>{const j=state.jobs.find(x=>x.id===where.id);if(!j||j.status!==where.status||j.leaseOwner!==where.leaseOwner||j.startedAt?.getTime()!==where.startedAt?.getTime())return {count:0};Object.assign(j,data);return {count:1}}},
    rnDAsset:{findUnique:async({where})=>where.id===source.id?source:null},
    $queryRaw:async()=>[{database_name:"dmh_rnd",role_name:identity}],
    $transaction:fn=>{const run=txTail.then(()=>transaction(fn));txTail=run.catch(()=>{});return run;}
  };
  async function transaction(fn){
      txCalls++;const next=structuredClone(state);
      const tx={
        $queryRaw:async(strings,...args)=>{if(args.length===0){const sql=strings.join("");if(sql.includes("draftmyhair-rnd-italian-bob-pilot")){assert.match(sql,/SELECT true AS locked FROM pg_advisory_xact_lock/);return [{locked:true}]}assert.match(sql,/WITH lock AS .*pg_advisory_xact_lock.*SELECT 1 AS locked FROM lock/);return [{locked:1}]}if(args.length!==6)return [];const [id,owner,started,count,aid,number]=args;const job=next.jobs.find(j=>j.id===id);const a=next.attempts.find(a=>a.id===aid&&a.jobId===id&&a.attemptNumber===number);return job&&a&&job.status==="PROCESSING"&&job.leaseOwner===owner&&job.startedAt.getTime()===started.getTime()&&job.leaseExpiresAt>new Date()&&job.attemptCount===count?[{id}]:[]},
        user:{findFirst:async()=>admin?{id:"fixture-admin"}:null},
        hairstyle:{findMany:async()=>next.styles,createMany:async({data})=>{next.styles.push(...structuredClone(data));return {count:data.length}},findUnique:async({where})=>next.styles.find(r=>r.promptKey===where.promptKey)??null},
        rnDAsset:{findFirst:async({where})=>next.assets.find(a=>where.OR.some(w=>a.storageKey.startsWith(w.storageKey.startsWith)))??null,findUnique:async({where})=>where.id===source.id?source:null,create:async({data})=>{const a={id:"generated-fixture",...data};next.assets.push(a);return a}},
        rnDCampaign:{create:async({data})=>{next.campaigns.push(data);return data}},
        rnDTarget:{create:async({data})=>{next.targets.push(data);return data},update:async({where,data})=>Object.assign(next.targets.find(x=>x.id===where.id),data)},
        rnDAttempt:{findUnique:async({where})=>attemptWithArtifact(next,where),create:async({data})=>{const a={id:"fixture-reservation",artifactId:null,generationStartedAt:null,generationCompletedAt:null,errorCode:null,...data};next.attempts.push(a);return a},updateMany:async({where,data})=>{const a=next.attempts.find(a=>a.id===where.id);if(!a||Object.entries(where).some(([k,v])=>a[k]!==v))return {count:0};Object.assign(a,data);return {count:1}},update:async({where,data})=>Object.assign(next.attempts.find(a=>a.id===where.id),data)},
        rnDJob:{findUnique:async({where})=>jobWithRelations(next,where.id),findMany:async({where})=>{assert.equal(where.id,c.scopedPilotJobId());return []},findFirst:async({where})=>{assert.equal(where.id,c.scopedPilotJobId());const j=next.jobs.find(x=>x.id===where.id&&x.status===where.status);return j?{...j}:null},updateMany:async({where,data})=>{assert.equal(where.id,c.scopedPilotJobId());const j=next.jobs.find(x=>x.id===where.id);if(!j||j.status!==where.status||j.attemptCount!==where.attemptCount||(j.startedAt?.getTime()??null)!==(where.startedAt?.getTime()??null))return {count:0};Object.assign(j,data);return {count:1}},
          create:async({data})=>{if(next.jobs.some(j=>j.id===data.id))throw Error("fixture unique constraint");if(failCreate)throw Error("simulated final insert failure");const j={attemptCount:0,infrastructureRetryCount:0,leaseOwner:null,leaseExpiresAt:null,startedAt:null,...data};next.jobs.push(j);return j}}
      };
      const result=await fn(tx);state=next;return result;
  }
  const stage=(bytes=fixtureSource,rows=snapshot)=>p.stagePilot(db,"fixture-admin",bytes,rows);
  await t.test("exact separate branch, one ID, one attempt, no generation on stage",()=>{
    assert.equal(c.pilotScopeExact(),true);assert.equal(c.pilotExecutionAllowed(),false);
    for(const change of [{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"rnd/fresh-batch-preview-deploy"},{RND_WORKER_ISOLATED_JOB_ID:"historical-unlisted"},{RND_WORKER_ISOLATED_JOB_IDS:c.pilotJobId+",other"},{RND_MAX_GENERATION_ATTEMPTS:"4"}])assert.equal(c.pilotScopeExact({...env,...change}),false);
  });
  await t.test("162 exact catalog records; preserve single known fixture alias; reject unknown aliases",()=>{
    assert.equal(snapshot.length,162);assert.equal(new Set(snapshot.map(x=>x.slug)).size,162);
    const plan=p.catalogReconciliation([localStyle]);assert.equal(plan.missing.length,161);assert.equal(plan.conflicts.length,0);
    assert.deepEqual(plan.mappings,[{canonicalId:c.pilotCanonicalStyleId,localId:c.pilotLocalStyleId,promptKey:"italian-bob"}]);
    assert.ok(p.catalogReconciliation([{...localStyle,id:"unverified-alias"}]).conflicts.length);
    assert.ok(p.catalogReconciliation([{...localStyle,name:"wrong"}]).conflicts.length);
  });
  await t.test("identity, admin, stage switch, checksum and catalog checks fail closed",async()=>{
    process.env.RND_PILOT_STAGE_ENABLED="0";await assert.rejects(stage(),/STAGE_LOCKED/);process.env.RND_PILOT_STAGE_ENABLED="1";
    process.env.RND_PILOT_GENERATION_ENABLED="1";await assert.rejects(stage(),/STAGE_LOCKED/);process.env.RND_PILOT_GENERATION_ENABLED="0";
    identity="wrong-role";await assert.rejects(stage(),/DATABASE_IDENTITY/);identity="dmh_rnd_app";
    await assert.rejects(stage(Buffer.from("bad")),/SOURCE_INTEGRITY/);assert.equal(txCalls,0);
    admin=false;await assert.rejects(stage(),/PILOT_ADMIN/);admin=true;
    await assert.rejects(stage(fixtureSource,snapshot.slice(1)),/CATALOG_SNAPSHOT/);
    assert.deepEqual(state,base());
  });
  await t.test("final insert failure rolls back everything; retry and replay preserve history",async()=>{
    failCreate=true;await assert.rejects(stage(),/simulated final insert failure/);failCreate=false;assert.deepEqual(state,base());
    const a=await stage();assert.equal(a.jobId,c.pilotJobId);assert.equal(a.created,true);assert.equal(a.catalogPlan.added,161);
    assert.equal(state.styles.length,162);assert.deepEqual(state.styles.find(x=>x.promptKey==="italian-bob"),localStyle);
    assert.equal(state.campaigns[0].autoAdvanceEnabled,false);assert.equal(state.campaigns[0].status,"DRAFT");
    const j=state.jobs.find(x=>x.id===c.pilotJobId);assert.equal(j.maxGenerationAttempts,1);assert.equal(j.attemptCount,0);
    assert.equal(j.currentPrompt,m.prompt.buildRndPromptFromExport("italian-bob").prompt);assert.equal(state.targets[0].sourceAssetId,c.pilotSourceId);
    assert.equal(state.targets[0].hairstyleId,c.pilotLocalStyleId);assert.deepEqual(state.jobs.find(x=>x.id===history.id),history);
    const b=await stage();assert.equal(b.created,false);assert.equal(b.catalogPlan.added,0);assert.equal(state.jobs.length,2);
    j.attemptCount=1;state.jobs.find(x=>x.id===c.pilotJobId).attemptCount=1;
    await assert.rejects(stage(),/REPLAY_CONFLICT/);
  });
  await t.test("private OIDC readback rejects wrong store, wrong asset, corrupt bytes, locked artifact write",async()=>{
    assert.deepEqual(await s.readPilotPrivateAsset(sourceKey,expectedChecksum,c.pilotSourceSize),fixtureSource);
    const reads=blobReads;await assert.rejects(s.readPilotPrivateAsset("rnd/sources/other.jpg",expectedChecksum,c.pilotSourceSize),/ASSET_SCOPE/);assert.equal(blobReads,reads);
    process.env.BLOB_READ_WRITE_TOKEN_STORE_ID="wrong-store";await assert.rejects(s.readPilotPrivateAsset(sourceKey,expectedChecksum,c.pilotSourceSize),/STORAGE_SCOPE/);process.env.BLOB_READ_WRITE_TOKEN_STORE_ID=env.BLOB_READ_WRITE_TOKEN_STORE_ID;
    oidcAvailable=false;await assert.rejects(s.readPilotPrivateAsset(sourceKey,expectedChecksum,c.pilotSourceSize),/OIDC unavailable/);oidcAvailable=true;
    corruptRead=true;await assert.rejects(s.readPilotPrivateAsset(sourceKey,expectedChecksum,c.pilotSourceSize),/ASSET_INTEGRITY/);corruptRead=false;
    await assert.rejects(s.writePilotPrivateArtifact(Buffer.from("mock artifact"),"image/png"),/GENERATION_LOCKED/);assert.equal(blobWrites,0);
    process.env.RND_PILOT_GENERATION_ENABLED="1";const a=await s.writePilotPrivateArtifact(Buffer.from("mock artifact"),"image/png");process.env.RND_PILOT_GENERATION_ENABLED="0";
    assert.ok(a.storageKey.startsWith("rnd/attempts/"+c.pilotJobId+"/1-"));assert.equal(blobWrites,1);
    assert.deepEqual(await s.readPilotPrivateAsset(a.storageKey,a.checksum,a.fileSize),Buffer.from("mock artifact"));
  });
  const origin="https://pilot-fixture.invalid";
  const header={authorization:"Bearer local-fixture","x-rnd-worker-id":"rnd-italian-bob-pilot-worker-001","x-rnd-worker-protocol":"2","x-rnd-pilot-policy":"independent-qa-review-v1","content-type":"application/json",origin};
  const req=(method="POST",body,extra={},query="")=>new Request(origin+"/api/rnd/pilot"+query,{method,headers:{...header,...extra},body:body===undefined?undefined:JSON.stringify(body)});
  await t.test("actual staging API is scoped, admin-only, same-origin and stage/execute mutually exclusive",async()=>{
    state=structuredClone(base());Object.assign(process.env,env);
    process.env.VERCEL_GIT_COMMIT_REF="rnd/fresh-batch-preview-deploy";assert.equal((await m.pilot.GET()).status,404);process.env.VERCEL_GIT_COMMIT_REF=c.pilotBranch;
    admin=false;assert.equal((await m.pilot.GET()).status,401);admin=true;
    identity="wrong";assert.equal((await m.pilot.GET()).status,503);identity="dmh_rnd_app";
    process.env.RND_PILOT_STAGE_ENABLED="0";assert.equal((await m.pilot.POST(req("POST",{purpose:"STAGE_ITALIAN_BOB_PILOT"}))).status,409);process.env.RND_PILOT_STAGE_ENABLED="1";
    assert.equal((await m.pilot.POST(req("POST",{purpose:"STAGE_ITALIAN_BOB_PILOT"},{origin:"https://wrong.invalid"}))).status,403);
    assert.equal((await m.pilot.POST(req("POST",{purpose:"STAGE_ITALIAN_BOB_PILOT",jobId:"wrong"}))).status,400);
    assert.deepEqual(state,base());
    const diag=await m.pilot.GET(req("GET",undefined,{},"?diagnostic=1"));assert.equal(diag.status,200);assert.deepEqual(await diag.json(),{source:"PASS",lock:"PASS",generationLocked:true});assert.deepEqual(state,base());
    corruptRead=true;const bad=await m.pilot.GET(req("GET",undefined,{},"?diagnostic=1"));assert.equal(bad.status,409);assert.deepEqual(await bad.json(),{source:"RND_PILOT_SOURCE_READ_FAILED",lock:"PASS",generationLocked:true});
    const refused=await m.pilot.POST(req("POST",{purpose:"STAGE_ITALIAN_BOB_PILOT"}));assert.equal(refused.status,409);assert.equal((await refused.json()).code,"RND_PILOT_SOURCE_READ_FAILED");corruptRead=false;assert.deepEqual(state,base());
    const response=await m.pilot.POST(req("POST",{purpose:"STAGE_ITALIAN_BOB_PILOT"}));assert.equal(response.status,200);
    assert.equal((await response.json()).jobId,c.pilotJobId);
    const status=await (await m.pilot.GET()).json();assert.equal(status.catalog.existing,162);assert.equal(status.job.maxGenerationAttempts,1);assert.equal(status.generationEnabled,false);
    assert.equal(state.attempts.length,0);assert.equal(state.jobs.length,2);
  });
  await t.test("all generation handlers reject locked staging; legacy paths are closed",async()=>{
    for(const [route,method] of [[m.hello,"GET"],[m.claim,"POST"],[m.source,"GET"],[m.artifacts,"GET"],[m.artifacts,"POST"],[m.report,"GET"],[m.report,"POST"],[m.submission,"POST"],[m.heartbeat,"POST"],[m.release,"POST"],[m.status,"POST"]]){
      assert.equal((await route[method](req(method))).status,409);
    }
    for(const route of [m.run,m.refinement,m.producer])assert.equal((await route.POST(req())).status,409);
    assert.equal((await m.identity.POST(req())).status,200);
    assert.equal(state.attempts.length,0);
  });
  await t.test("authorized mock worker hello, claim and source use only exact fresh job",async()=>{
    process.env.RND_PILOT_STAGE_ENABLED="0";process.env.RND_PILOT_GENERATION_ENABLED="1";
    assert.equal((await m.hello.GET(req("GET"))).status,409);
    process.env.RND_PILOT_SOURCE_CONFIRMED="1";
    assert.equal((await m.hello.GET(req("GET"))).status,409);
    process.env.RND_PILOT_WORKER_ENABLED="1";
    assert.equal((await m.hello.GET(req("GET",undefined,{"x-rnd-pilot-policy":"old"}))).status,409);
    assert.equal((await m.hello.GET(req("GET",undefined,{"x-rnd-worker-id":"wrong"}))).status,403);
    assert.equal((await m.hello.GET(req("GET",undefined,{"x-rnd-worker-protocol":"1"}))).status,403);
    assert.equal((await m.hello.GET(req("GET",undefined,{"x-rnd-transport":"json-receipt-v1"}))).status,403);
    identity="wrong";assert.equal((await m.hello.GET(req("GET"))).status,503);identity="dmh_rnd_app";
    assert.equal(m.scope.checkRndWorkerJobScope("historical-unlisted").ok,false);
    const hello=await m.hello.GET(req("GET"));assert.equal(hello.status,200);const proof=await hello.json();assert.equal(proof.pilotJobId,c.pilotJobId);assert.equal(proof.allowedJobCount,1);assert.equal(proof.pilotMaxAttempts,1);assert.equal(proof.pilotQaPolicy,"independent-qa-review-v1");
    const response=await m.claim.POST(req());assert.equal(response.status,200);const claim=(await response.json()).job;assert.equal(claim.id,c.pilotJobId);assert.equal(claim.attemptNumber,1);
    assert.equal(state.attempts.length,1);assert.equal(state.attempts[0].submittedAt,null);assert.deepEqual(state.jobs.find(x=>x.id===history.id),history);
    assert.equal((await m.claim.POST(req())).status,409);
    const query="?assetId="+c.pilotSourceId+"&jobId="+claim.id+"&claimGeneration="+encodeURIComponent(claim.claimGeneration);
    assert.equal((await m.source.GET(req("GET",undefined,{"x-rnd-worker-id":"wrong"},query))).status,403);
    assert.equal((await m.source.GET(req("GET",undefined,{},query.replace(c.pilotSourceId,"wrong-asset")))).status,403);
    const sourceResponse=await m.source.GET(req("GET",undefined,{},query));assert.equal(sourceResponse.status,200);assert.deepEqual(Buffer.from(await sourceResponse.arrayBuffer()),fixtureSource);
    const quota={jobId:claim.id,attemptNumber:1,claimGeneration:claim.claimGeneration,phase:"quota_blocked"};
    assert.equal((await m.submission.POST(req("POST",quota))).status,409);
    assert.equal((await m.submission.POST(req("POST",{...quota,phase:"begin",attemptNumber:2}))).status,409);
    assert.equal(state.attempts[0].submittedAt,null);assert.equal(state.attempts.length,1);
    assert.equal((await m.heartbeat.POST(req("POST",{jobId:claim.id,claimGeneration:claim.claimGeneration}))).status,200);
    assert.equal((await m.report.POST(req("POST",{jobId:"historical-unlisted",attemptNumber:1,claimGeneration:claim.claimGeneration}))).status,403);
  });

  await t.test("actual submission fence and private artifact upload/readback, synthetic bytes only",async()=>{
    const j=state.jobs.find(x=>x.id===c.pilotJobId), generation=j.startedAt.toISOString();
    const body={jobId:j.id,attemptNumber:1,claimGeneration:generation};
    const bytes=Buffer.from("synthetic generated artifact");
    function upload(){const form=new FormData();form.set("jobId",j.id);form.set("attemptNumber","1");form.set("claimGeneration",generation);form.set("file",new File([bytes],"fixture.png",{type:"image/png"}));const h={...header};delete h["content-type"];return m.artifacts.POST(new Request(origin+"/api/rnd/worker/artifacts",{method:"POST",headers:h,body:form}))}
    const writes=blobWrites;
    assert.equal((await upload()).status,409);assert.equal(blobWrites,writes);
    assert.equal((await m.submission.POST(req("POST",{...body,phase:"begin"}))).status,200);
    assert.equal((await m.submission.POST(req("POST",{...body,phase:"begin"}))).status,409);
    assert.equal((await m.submission.POST(req("POST",{...body,phase:"submitted"}))).status,200);
    assert.equal((await m.submission.POST(req("POST",{...body,phase:"submitted"}))).status,409);
    const result=await upload();assert.equal(result.status,200);const artifact=(await result.json()).asset;
    assert.equal(blobWrites,writes+1);assert.equal(artifact.checksum,crypto.createHash("sha256").update(bytes).digest("hex"));assert.equal(state.assets.length,1);
    assert.equal(state.attempts[0].artifactId,artifact.id);assert.equal(state.attempts[0].errorCode,"RND_SUBMITTED");
    const query="?jobId="+j.id+"&attemptNumber=1&artifactId="+artifact.id+"&claimGeneration="+encodeURIComponent(generation);
    const res=await m.artifacts.GET(req("GET",undefined,{},query));assert.equal(res.status,200);assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes);
    assert.equal((await m.artifacts.GET(req("GET",undefined,{},query.replace(artifact.id,"wrong-asset")))).status,409);
    corruptRead=true;assert.equal((await m.artifacts.GET(req("GET",undefined,{},query))).status,502);corruptRead=false;
    assert.equal((await m.claim.POST(req())).status,409);
    assert.equal(state.attempts.length,1);assert.deepEqual(state.jobs.find(x=>x.id===history.id),history);
  });

  await t.test("pilot review is read-only, admin scoped, terminal-only and locked until all switches off",async()=>{
    const r=(mode)=>m.pilot.GET(req("GET",undefined,{},"?review="+mode));
    assert.equal((await r("1")).status,409);
    process.env.RND_PILOT_STAGE_ENABLED="0";process.env.RND_PILOT_GENERATION_ENABLED="0";process.env.RND_PILOT_WORKER_ENABLED="0";
    assert.equal((await r("1")).status,409);
    // Synthetic terminal outcome only; no live report or generation.
    const j=state.jobs.find(x=>x.id===c.pilotJobId);j.status="FAILED";j.attemptCount=1;
    const a=state.attempts[0];a.verdict="FAILED";a.qaJson={fixture:true};
    const before=structuredClone(state);
    admin=false;assert.equal((await r("1")).status,401);admin=true;
    const report=await r("1");assert.equal(report.status,200);const body=await report.json();assert.equal(body.jobId,c.pilotJobId);assert.equal(body.hindsightRetention,"DEFERRED");assert.equal(body.publicationAllowed,false);
    const sourceResponse=await r("source");assert.equal(sourceResponse.status,200);assert.deepEqual(Buffer.from(await sourceResponse.arrayBuffer()),fixtureSource);
    const artifactResponse=await r("artifact");assert.equal(artifactResponse.status,200);assert.deepEqual(Buffer.from(await artifactResponse.arrayBuffer()),Buffer.from("synthetic generated artifact"));
    assert.equal((await r("other")).status,400);
    corruptRead=true;assert.equal((await r("artifact")).status,409);corruptRead=false;
    assert.deepEqual(state,before);
  });

  await t.test("incident-bound recovery with serialized offline route transactions",async t=>{
    Object.assign(process.env,env,{RND_PILOT_STAGE_ENABLED:"0",RND_PILOT_WORKER_ENABLED:"0",RND_PILOT_SOURCE_CONFIRMED:"0",RND_PILOT_GENERATION_ENABLED:"0",RND_WORKER_ISOLATED_JOB_ID:c.recoveryJobId});
    const original=state.jobs.find(j=>j.id===c.pilotJobId);
    Object.assign(original,{status:"QUEUED",startedAt:new Date("2026-12-07T06:43:05.147Z"),leaseOwner:null,leaseExpiresAt:null,attemptCount:0,infrastructureRetryCount:1});
    Object.assign(state.targets[0],{currentJobId:c.pilotJobId,status:"QUEUED"});
    const incident="cmxcwls440002mu02yvob80c5";
    const evidence={id:incident,jobId:c.pilotJobId,attemptNumber:1,prompt:original.currentPrompt,promptRevision:"reserved-v2",verdict:"REFINE",
      submittedAt:null,generationStartedAt:null,generationCompletedAt:null,errorCode:null,errorMessage:null,artifactId:null,qaJson:null,overallScore:null,aiGatePassed:null,publicationTierPassed:null};
    state.attempts=[structuredClone(evidence)];state.assets=[];
    const token="ae".repeat(32), digest=crypto.createHash("sha256").update(token).digest("hex");
    const headers={"x-rnd-recovery-token":token};
    const authorize=()=>m.pilot.POST(req("POST",{purpose:"AUTHORIZE_SINGLE_PRE_SUBMISSION_RECOVERY",incident,digest}));
    const claim=()=>m.claim.POST(req("POST",undefined,headers));
    await t.test("unauthorized or ambiguous incident, either lease and orphaned artifact refuse issuance",async()=>{
      admin=false;assert.equal((await authorize()).status,401);admin=true;
      for(const [row,key,val] of [[original,"leaseOwner","other"],[original,"leaseExpiresAt",new Date(0)],
        [state.attempts[0],"errorCode","RND_SUBMISSION_UNCERTAIN"],[state.attempts[0],"submittedAt",new Date()],
        [state.attempts[0],"generationStartedAt",new Date()],[state.attempts[0],"artifactId","unexpected"]]){
        row[key]=val;assert.equal((await authorize()).status,409);row[key]=null;
      }
      privateOrphan=true;assert.equal((await authorize()).status,409);privateOrphan=false;
    });
    await t.test("duplicate simultaneous authorizations admit one successor",async()=>{
      assert.deepEqual((await Promise.all([authorize(),authorize()])).map(r=>r.status).sort(),[201,409]);
    });
    Object.assign(process.env,{RND_PILOT_SOURCE_CONFIRMED:"1",RND_PILOT_WORKER_ENABLED:"1",RND_PILOT_GENERATION_ENABLED:"1"});
    await t.test("wrong capability, concurrent claims and expired-lease replay",async()=>{
      assert.equal((await m.claim.POST(req())).status,403);
      assert.equal((await m.claim.POST(req("POST",undefined,{"x-rnd-recovery-token":"ab".repeat(32)}))).status,403);
      const jobs=await Promise.all((await Promise.all([claim(),claim()])).map(r=>r.json()));
      assert.equal(jobs.filter(j=>j.job?.id===c.recoveryJobId).length,1);
      assert.equal(state.attempts.filter(a=>a.jobId===c.recoveryJobId).length,1);
      const j=state.jobs.find(j=>j.id===c.recoveryJobId);j.leaseExpiresAt=new Date(0);
      assert.equal((await claim()).status,409);
    });
    const phase=(j,step,gen=j.startedAt.toISOString())=>m.submission.POST(req("POST",{jobId:j.id,attemptNumber:1,claimGeneration:gen,phase:step},headers));
    await t.test("begin checks the incident again and consumes the only submission intent",async()=>{
      const j=state.jobs.find(j=>j.id===c.recoveryJobId);
      assert.equal((await phase(j,"begin")).status,409);
      state.jobs.find(x=>x.id===j.id).leaseExpiresAt=new Date(Date.now()+60000);
      assert.equal((await phase(j,"begin",new Date(0).toISOString())).status,409);
      state.attempts[0].errorCode="RND_SUBMISSION_UNCERTAIN";assert.equal((await phase(j,"begin")).status,409);state.attempts[0].errorCode=null;
      assert.deepEqual((await Promise.all([phase(j,"begin"),phase(j,"begin")])).map(r=>r.status).sort(),[200,409]);
      assert.equal((await phase(j,"quota_blocked")).status,409);
      assert.equal((await phase(j,"submitted")).status,200);
      assert.equal((await phase(j,"begin")).status,409);
      assert.deepEqual(state.attempts[0],evidence);
    });
    await t.test("locked human review selects successor attempt one and keeps original evidence",async()=>{
      Object.assign(process.env,{RND_PILOT_WORKER_ENABLED:"0",RND_PILOT_GENERATION_ENABLED:"0"});
      const j=state.jobs.find(j=>j.id===c.recoveryJobId);j.status="HUMAN_APPROVAL";j.attemptCount=1;
      const review=await m.pilot.GET(req("GET",undefined,{},"?review=1"));assert.equal(review.status,200);
      const body=await review.json();assert.equal(body.jobId,c.recoveryJobId);assert.equal(body.originalAttemptId,incident);assert.notEqual(body.attemptId,incident);assert.equal(body.publicationAllowed,false);
      assert.deepEqual(state.attempts[0],evidence);
    });
  });

});
