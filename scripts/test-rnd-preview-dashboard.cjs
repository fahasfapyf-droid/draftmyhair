const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const { build } = require("esbuild");
const sharp = require("sharp");
const catalog = require("../lib/rnd/data/dmh-promptversion-export.json");

test("Preview dashboard restores catalog and safely stages private source photos", async t => {
  const id = "rnd-no-generation-20261206-001";
  const host = "ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech";
  Object.assign(process.env, { VERCEL_ENV: "preview", VERCEL_URL: "draftmyhair-fixture-draftmyhair.vercel.app",
    VERCEL_GIT_COMMIT_REF: "rnd/fresh-batch-preview-deploy",
    RND_DATABASE_EXPECTED_PROJECT_ID: "flat-block-22639366", RND_DATABASE_EXPECTED_BRANCH_ID: "br-summer-forest-b8qqkw44",
    RND_DATABASE_EXPECTED_ENDPOINT_HOST: host, RND_DATABASE_EXPECTED_PORT: "5432",
    RND_DATABASE_EXPECTED_DATABASE: "dmh_rnd", RND_DATABASE_EXPECTED_ROLE: "dmh_rnd_app",
    DATABASE_URL: `postgres://dmh_rnd_app:fixture@${host}/dmh_rnd`, RND_WORKER_ISOLATED_JOB_ID: id,
    RND_WORKER_ISOLATED_JOB_IDS: "", BLOB_READ_WRITE_TOKEN_STORE_ID: "store_ErwFOk17AEWS4n1e",
    BLOB_READ_WRITE_TOKEN: "deliberately-unused-generic-token" });
  let admin = true, databaseRole = "dmh_rnd_app", oidc = true, corrupt = false, writes = 0;
  const attempts = [], objects = new Map(), assets = new Map();
  const prisma = {
    $queryRaw: async () => [{database_name:"dmh_rnd",role_name:databaseRole}],
    rnDAttempt: { findMany: async query => { assert.equal(query.where.verdict,"APPROVED"); return attempts; } },
    hairstyle: { findMany: async () => [{id:"existing-production-path"}] },
    rnDAsset: {
      findMany: async q => { assert.equal(q.where.kind,"SOURCE"); assert.equal(q.where.storageKey.startsWith,"rnd/sources/preview-dashboard/"); return [...assets.values()].map(({id,originalFilename,displayName})=>({id,originalFilename,displayName})); },
      findUnique: async q => assets.get(q.where.storageKey) ?? null,
      upsert: async q => { assert.deepEqual(q.update,{}); assert.equal(q.create.kind,"SOURCE"); assert.equal(q.create.immutable,true);
        const row = assets.get(q.where.storageKey) ?? {...q.create,id:"source-"+(assets.size+1)};
        assets.set(q.where.storageKey,row); return {id:row.id,displayName:row.displayName,originalFilename:row.originalFilename}; },
    }
  };
  const mocks = {
    "@/auth": {auth: async () => admin ? {user:{id:"admin",role:"ADMIN"}} : null},
    "@/lib/prisma": {prisma},
    "@/lib/rnd/autonomous-prompt": {},
    "@vercel/oidc": {getVercelOidcToken: async () => {if(!oidc)throw Error("no OIDC");return "fixture-oidc";}},
    "@vercel/blob": {
      put: async (key,bytes,opts) => {assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-oidc");assert.equal(opts.access,"private");assert.equal(opts.token,undefined);assert.ok(key.startsWith("rnd/sources/preview-dashboard/"));writes++;objects.set(key,Buffer.from(bytes));return {url:key};},
      get: async (key,opts) => {assert.equal(opts.storeId,"store_ErwFOk17AEWS4n1e");assert.equal(opts.oidcToken,"fixture-oidc");assert.equal(opts.useCache,false);const data=objects.get(key);return data?{statusCode:200,blob:{pathname:key,size:data.length},stream:new Response(corrupt?Buffer.alloc(data.length):data).body}:null;}
    }
  };
  const entry = 'exports.run=require("./app/api/rnd/dashboard/run/route");exports.source=require("./app/api/rnd/dashboard/preview-source/route");exports.proof=require("./lib/rnd/promotion-provenance");';
  const compiled = await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,platform:"node",format:"cjs",packages:"external",plugins:[{name:"test",setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,external:true}:undefined);}}]});
  const routes={};new Function("require","exports","module",compiled.outputFiles[0].text)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),routes,{exports:routes});
  const req=()=>new Request("https://draftmyhair-fixture-draftmyhair.vercel.app/api/rnd/dashboard/run");
  const styleId=catalog.styles[0].id;
  function attempt(suffix,score,date,proof=true) {
    const metrics={verdict:"APPROVE",overall:score,identity:score,styleAccuracy:score,rootIntegration:score,lightingConsistency:score,hairOnly:"PASS",artifacts:"NONE"};
    const a={id:"a-"+suffix,jobId:"j-"+suffix,attemptNumber:1,prompt:"fixture",artifactId:"img-"+suffix,overallScore:score,
      aiGatePassed:true,publicationTierPassed:true,verdict:"APPROVED",
      artifact:{id:"img-"+suffix,kind:"GENERATED",checksum:"a".repeat(64),storageKey:"rnd/attempts/j-"+suffix+"/1-fixture.png"},
      qaJson:{...metrics,finalVerification:{...metrics,verdict:"PASS"},imageIntegrity:{canvasMatch:true,faceTexturePreservationPass:true}},
      job:{status:"COMPLETED",target:{status:"APPROVED",hairstyleId:styleId}}};
    if(proof) a.qaJson.humanApproval={...routes.proof.humanApprovalProof(a,"reviewer"),approvedAt:date};
    return a;
  }
  await t.test("all 162 catalog rows and latest verifiable human approval only",async()=>{
    const older=attempt("older",9.9,"2026-11-01T00:00:00Z");
    const latest=attempt("latest",9.6,"2026-12-01T00:00:00Z");
    const unapproved=attempt("unapproved",10,"2026-12-03T00:00:00Z",false);
    const forged=attempt("forged",10,"2026-12-04T00:00:00Z");forged.qaJson.humanApproval.promptChecksum="bad";
    attempts.push(older,latest,unapproved,forged);
    const result=await routes.run.GET(req());assert.equal(result.status,200);
    const body=await result.json();assert.equal(body.transportEnabled,true);assert.equal(body.styles.length,162);
    assert.equal(body.styles.filter(s=>s.serviceType==="HAIRSTYLE").length,95);
    assert.equal(body.styles.filter(s=>!s.isActive).length,1);
    assert.deepEqual(body.styles.find(s=>s.id===styleId).lastApprovedRating,{score:9.6,approvedAt:"2026-12-01T00:00:00Z"});
    assert.ok(body.styles.filter(s=>s.id!==styleId).every(s=>s.lastApprovedRating===null));
    assert.ok(body.styles.every(s=>!Object.hasOwn(s,"prompt")&&!Object.hasOwn(s,"reviewerId")));
  });
  await t.test("admin and isolated identity gates; production list unchanged; generation blocked",async()=>{
    admin=false;assert.equal((await routes.run.GET(req())).status,401);assert.equal((await routes.source.GET()).status,401);admin=true;
    databaseRole="wrong";assert.equal((await routes.run.GET(req())).status,503);assert.equal((await routes.source.GET()).status,503);databaseRole="dmh_rnd_app";
    process.env.RND_WORKER_ISOLATED_JOB_ID="other";assert.deepEqual((await (await routes.run.GET(req())).json()).styles,[]);assert.equal((await routes.source.GET()).status,404);process.env.RND_WORKER_ISOLATED_JOB_ID=id;
    const post=new Request(req().url,{method:"POST",body:JSON.stringify({assignments:[{styleId,sourceAssetId:"a"}]})});
    assert.equal((await routes.run.POST(post)).status,409);
    process.env.VERCEL_ENV="production";assert.equal((await routes.source.GET()).status,404);
    assert.deepEqual((await (await routes.run.GET(req())).json()).styles,[{id:"existing-production-path"}]);process.env.VERCEL_ENV="preview";
  });
  const pixels=await sharp({create:{width:3,height:2,channels:3,background:"#777"}}).png().toBuffer();
  const upload=(bytes=pixels,type="image/png")=>{const form=new FormData();form.set("image",new File([bytes],"local-fixture.png",{type}));return routes.source.POST(new Request(req().url,{method:"POST",body:form}));};
  await t.test("upload refuses wrong store, absent OIDC and invalid images before writes",async()=>{
    process.env.BLOB_READ_WRITE_TOKEN_STORE_ID="wrong";assert.equal((await upload()).status,503);process.env.BLOB_READ_WRITE_TOKEN_STORE_ID="store_ErwFOk17AEWS4n1e";
    oidc=false;assert.equal((await upload()).status,503);oidc=true;
    assert.equal((await upload(Buffer.from("bad"),"image/png")).status,400);
    assert.equal((await upload(pixels,"image/jpeg")).status,400);assert.equal(writes,0);
  });
  await t.test("private write, checksum readback, duplicate reuse, no DB record on corrupt bytes",async()=>{
    corrupt=true;assert.equal((await upload()).status,502);assert.equal(assets.size,0);corrupt=false;
    const first=await upload();assert.equal(first.status,200);const result=await first.json();assert.equal(assets.size,1);
    const recorded=[...assets.values()][0];assert.equal(recorded.checksum,createHash("sha256").update(pixels).digest("hex"));
    assert.equal(recorded.width,3);assert.equal(recorded.height,2);
    const priorWrites=writes;assert.deepEqual(await (await upload()).json(),result);assert.equal(writes,priorWrites);
    assert.deepEqual(await (await routes.source.GET()).json(),{sources:[result.source]});
  });
});
