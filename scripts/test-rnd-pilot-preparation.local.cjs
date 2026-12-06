const assert=require("node:assert/strict");
const {test}=require("node:test");
const {build}=require("esbuild");
const crypto=require("node:crypto");
const snapshot=require("../lib/rnd/data/pilot-catalog-snapshot.local.json");

test("Separate Preview pilot preparation (offline only)",async t=>{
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
  const mocks={
    "node:crypto":mockCrypto,
    "@vercel/oidc":{getVercelOidcToken:async()=>{if(!oidcAvailable)throw Error("OIDC unavailable");return "fixture-only-oidc";}},
    "@vercel/blob":{
      get:async(key,opts)=>{assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-only-oidc");assert.equal(opts.access,"private");assert.equal(opts.useCache,false);assert.equal(opts.token,undefined);blobReads++;
        const bytes=objects.get(key);return bytes?{statusCode:200,blob:{pathname:key,size:bytes.length},stream:new Response(corruptRead?Buffer.alloc(bytes.length,0):bytes).body}:null;},
      put:async(key,bytes,opts)=>{assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-only-oidc");assert.equal(opts.access,"private");assert.equal(opts.token,undefined);blobWrites++;objects.set(key,Buffer.from(bytes));return {url:"https://fixture.invalid/"+key};}
    }
  };
  const compiled=await build({stdin:{contents:'exports.contract=require("./lib/rnd/pilot-contract.local");exports.prepare=require("./lib/rnd/isolated-pilot.local");exports.storage=require("./lib/rnd/pilot-storage.local");exports.prompt=require("./lib/rnd/prompt-catalog");',resolveDir:process.cwd()},bundle:true,write:false,platform:"node",format:"cjs",packages:"external",plugins:[{name:"offline-boundaries",setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,external:true}:undefined)}}]});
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
  const base=()=>({styles:[localStyle],jobs:[history],targets:[],campaigns:[]});
  let state=structuredClone(base()), identity="dmh_rnd_app", admin=true, failCreate=false, txCalls=0;
  const source={id:c.pilotSourceId,kind:"SOURCE",immutable:true,checksum:expectedChecksum,fileSize:c.pilotSourceSize,storageKey:sourceKey};
  const db={
    $queryRaw:async()=>[{database_name:"dmh_rnd",role_name:identity}],
    $transaction:async fn=>{
      txCalls++;const next=structuredClone(state);
      const tx={
        $queryRaw:async(strings)=>{assert.match(strings.join(""),/SELECT true AS locked FROM pg_advisory_xact_lock/);return [{locked:true}];},
        user:{findFirst:async()=>admin?{id:"fixture-admin"}:null},
        hairstyle:{findMany:async()=>next.styles,createMany:async({data})=>{next.styles.push(...structuredClone(data));return {count:data.length}},findUnique:async({where})=>next.styles.find(r=>r.promptKey===where.promptKey)??null},
        rnDAsset:{findUnique:async({where})=>where.id===source.id?source:null},
        rnDCampaign:{create:async({data})=>{next.campaigns.push(data);return data}},
        rnDTarget:{create:async({data})=>{next.targets.push(data);return data}},
        rnDJob:{findUnique:async({where})=>{const j=next.jobs.find(r=>r.id===where.id);return j?{...j,attempts:[],target:next.targets.find(x=>x.id===j.targetId)}:null},
          create:async({data})=>{if(failCreate)throw Error("simulated final insert failure");const j={attemptCount:0,leaseOwner:null,startedAt:null,...data};next.jobs.push(j);return j}}
      };
      const result=await fn(tx);state=next;return result;
    }
  };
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
});
