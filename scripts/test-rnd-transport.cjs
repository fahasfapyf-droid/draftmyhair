const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { build } = require("esbuild");
const { PGlite } = require("@electric-sql/pglite");

test("Preview transport routes, SQL fences, and one-shot client", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync("prisma/preview/transport-job.sql", "utf8"));
  await t.test("transport startup stays separate from browser and model runtimes", async () => {
    const transportSource = readFileSync("tools/rnd-worker/transport-worker.ts", "utf8");
    assert.doesNotMatch(transportSource, /playwright|local-model-runtime|local-hindsight|local-qa|local-gemma-optimizer|worker\.js|x-vercel-oidc-token/i);
    const startSource = readFileSync("tools/rnd-worker/start.ts", "utf8");
    assert.match(startSource, /if \(mode === "transport"\)[\s\S]*?import\("\.\/transport-worker\.js"\)/);
    assert.match(startSource, /else if \(!mode \|\| mode === "generation"\)[\s\S]*?import\("\.\/worker\.js"\)/);
    const launcher = readFileSync("tools/rnd-worker/start-rnd-transport.cmd", "utf8");
    assert.match(launcher, /set "RND_WORKER_MODE=transport"/);
    const generationWorker = readFileSync("tools/rnd-worker/worker.ts", "utf8");
    assert.match(generationWorker, /RND_WORKER_MODE && process\.env\.RND_WORKER_MODE !== "generation"/);
  });
  const id = "rnd-no-generation-20261206-001";
  const host = "ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech";
  const origin = "https://draftmyhair-fixture-draftmyhair.vercel.app";
  Object.assign(process.env, {
    VERCEL_ENV: "preview", VERCEL_URL: new URL(origin).host, VERCEL_GIT_COMMIT_REF: "rnd/fresh-batch-preview-deploy",
    RND_DATABASE_EXPECTED_PROJECT_ID: "flat-block-22639366", RND_DATABASE_EXPECTED_BRANCH_ID: "br-summer-forest-b8qqkw44",
    RND_DATABASE_EXPECTED_ENDPOINT_HOST: host, RND_DATABASE_EXPECTED_PORT: "5432",
    RND_DATABASE_EXPECTED_DATABASE: "dmh_rnd", RND_DATABASE_EXPECTED_ROLE: "dmh_rnd_app",
    DATABASE_URL: `postgres://dmh_rnd_app:fixture@${host}/dmh_rnd`, RND_WORKER_ISOLATED_JOB_ID: id,
    RND_WORKER_ISOLATED_JOB_IDS: "", RND_WORKER_TOKEN: "fixture", RND_PRODUCER_TOKEN: "producer-fixture",
    BLOB_READ_WRITE_TOKEN_STORE_ID: "store_ErwFOk17AEWS4n1e", TEST_VERCEL_OIDC_TOKEN: "oidc-fixture",
  });
  let dbIdentity = {database_name: "dmh_rnd", role_name: "dmh_rnd_app"};
  let admin = true, corrupt = false, expireDuringRead = false, writes = 0;
  const objects = new Map();
  const expire = () => db.exec("UPDATE rnd_transport_job SET expires_at=clock_timestamp()-interval '1 second' WHERE state='PROCESSING'");
  async function query(parts, ...values) {
    const sql = parts.reduce((s, part, i) => s + (i ? "$" + i : "") + part, "");
    if (sql.includes("current_database()")) return { rows: [dbIdentity] };
    return db.query(sql, values);
  }
  const prisma = {
    $queryRaw: async (...args) => (await query(...args)).rows,
    $executeRaw: async (...args) => (await query(...args)).affectedRows,
  };
  const mocks = {
    "@/auth": {auth: async () => admin ? {user: {id: "admin", role: "ADMIN"}} : null},
    "@/lib/prisma": { prisma },
    "@vercel/oidc": { getVercelOidcToken: async () => { if (!process.env.TEST_VERCEL_OIDC_TOKEN) throw new Error("OIDC unavailable"); return process.env.TEST_VERCEL_OIDC_TOKEN; } },
    "@/lib/rnd/prompt": { buildRndPrompt: async () => ({ prompt: "fixture", diagnostics: {} }) },
    "@/lib/rnd/autonomous-prompt": { generateAutonomousPrompt: async () => ({ prompt: "fixture", diagnostics: {} }) },
    "@/lib/rnd/blob-storage": { requireRndBlobToken: () => "test-store" },
    "@vercel/blob": {
      put: async (key, bytes, options) => {
        assert.equal(options.access, "private"); assert.equal(options.oidcToken, "oidc-fixture");
        assert.equal(options.storeId, "store_ErwFOk17AEWS4n1e"); assert.equal(options.token, undefined);
        writes++; objects.set(key, bytes); return {url: key};
      },
      get: async (key, options) => {
        assert.equal(options.useCache, false); assert.equal(options.oidcToken, "oidc-fixture");
        assert.equal(options.storeId, "store_ErwFOk17AEWS4n1e"); assert.equal(options.token, undefined);
        if (expireDuringRead) await expire();
        const data = objects.get(key);
        return {statusCode: 200, blob: {pathname: key, size: data.length},
          stream: new Response(corrupt ? data.toUpperCase() : data).body};
      },
    },
  };
  // Leave generation-only dependencies unavailable. Entering those paths fails the test.
  for (const name of ["autonomous-prompt", "prompt", "source-asset", "image-integrity", "qa-hard-gate"])
    mocks["@/lib/rnd/" + name] = {};
  const actions = ["hello", "identity", "claim", "heartbeat", "artifacts", "report", "source", "submission", "apply-refinement"];
  const entry = actions.map(name => `exports[${JSON.stringify(name)}]=require("./app/api/rnd/worker/${name}/route");`).join("\n")
    + '\nexports.admin=require("./app/api/rnd/dashboard/run/route");'
    + '\nexports.legacyAdmin=require("./app/api/dashboard/admin/rnd/route");'
    + '\nexports.producer=require("./app/api/rnd/producer/enqueue/route");'
    + '\nexports.autonomousProducer=require("./app/api/rnd/producer/autonomous-enqueue/route");'
    + '\nexports.client=require("./tools/rnd-worker/transport-worker");'
    + '\nexports.contract=require("./lib/rnd/transport-contract");';
  const compiled = await build({ stdin: { contents: entry, resolveDir: process.cwd() }, bundle: true, write: false,
    platform: "node", format: "cjs", packages: "external", plugins: [{ name: "fixture-boundaries", setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? {path: args.path, external: true} : undefined);
    }}] });
  const routes = {};
  new Function("require", "exports", "module", compiled.outputFiles[0].text)(
    name => Object.hasOwn(mocks, name) ? mocks[name] : require(name), routes, {exports: routes});
  const headers = { authorization: "Bearer fixture", "x-rnd-worker-id": "worker-a", "x-rnd-job-id": id,
    "x-rnd-worker-protocol": "2", "x-rnd-transport": "json-receipt-v1", "content-type": "application/json" };
  function request(action, h=headers, body, method="POST", search="") {
    return routes[action][method](new Request(origin + "/" + action + search, {method, headers:h, body}));
  }
  const enqueue = () => request("admin", headers, JSON.stringify({purpose:"CONNECTION_TEST"}));
  await t.test("admin, deployment, database identity and exact scope fail closed", async () => {
    admin=false; assert.equal((await enqueue()).status,401); admin=true;
    process.env.VERCEL_ENV="production"; assert.equal((await enqueue()).status,404); process.env.VERCEL_ENV="preview";
    process.env.RND_WORKER_ISOLATED_JOB_IDS=id+",another"; assert.equal((await enqueue()).status,404);
    process.env.RND_WORKER_ISOLATED_JOB_IDS="";
    delete process.env.TEST_VERCEL_OIDC_TOKEN;
    process.env.BLOB_READ_WRITE_TOKEN = "wrong-prompt-lab-store-token";
    assert.equal((await enqueue()).status,503);
    process.env.TEST_VERCEL_OIDC_TOKEN = "oidc-fixture";
    process.env.BLOB_READ_WRITE_TOKEN_STORE_ID = "store_ZjSA3cZUbKwe6YuA";
    assert.equal((await enqueue()).status,503);
    process.env.BLOB_READ_WRITE_TOKEN_STORE_ID = "store_ErwFOk17AEWS4n1e";
    delete process.env.BLOB_READ_WRITE_TOKEN;
    dbIdentity.role_name="wrong"; assert.equal((await enqueue()).status,503); dbIdentity.role_name="dmh_rnd_app";
    assert.equal((await db.query("SELECT * FROM rnd_transport_job")).rows.length,0);
  });
  await t.test("duplicate admin requests, old clients and cross-purpose requests", async () => {
    const jobs = await Promise.all([enqueue(),enqueue()]); assert.deepEqual(jobs.map(x=>x.status),[200,200]);
    assert.equal((await db.query("SELECT * FROM rnd_transport_job")).rows.length,1);
    assert.equal((await request("claim",{...headers,authorization:""})).status,401);
    const legacy = {...headers}; delete legacy["x-rnd-transport"];
    assert.equal((await request("claim",legacy)).status,409);
    assert.equal((await request("claim",{...headers,"x-rnd-job-id":"image-job"})).status,409);
    const body=JSON.stringify({jobId:id,attemptNumber:1,claimGeneration:new Date().toISOString(),phase:"begin"});
    assert.equal((await request("submission",legacy,body)).status,403);
    assert.equal((await request("report",legacy,body)).status,403);
    assert.equal((await request("apply-refinement",legacy,body)).status,404);
    const query="?jobId="+id+"&assetId=asset&claimGeneration="+new Date().toISOString();
    assert.equal((await request("source",legacy,undefined,"GET",query)).status,403);
    assert.equal((await request("admin",headers,JSON.stringify({assignments:[]}))).status,409);

    // The dedicated branch remains no-generation even if its job allowlist is misconfigured.
    process.env.RND_WORKER_ISOLATED_JOB_ID="other-job";
    const builder = await (await request("admin",headers,undefined,"GET")).json();
    assert.equal(builder.transportEnabled,true); assert.deepEqual(builder.styles,[]);
    assert.equal((await request("admin",headers,JSON.stringify({assignments:[{styleId:"s",sourceAssetId:"a"}]}))).status,409);
    assert.equal((await request("claim",legacy)).status,409);
    const otherBody=JSON.stringify({jobId:"other-job",attemptNumber:1,claimGeneration:new Date().toISOString(),phase:"begin"});
    assert.equal((await request("submission",legacy,otherBody)).status,403);
    assert.equal((await request("report",legacy,otherBody)).status,403);
    const otherQuery="?jobId=other-job&assetId=asset&claimGeneration="+new Date().toISOString();
    assert.equal((await request("source",legacy,undefined,"GET",otherQuery)).status,403);
    const producerRequest = () => new Request(origin,{method:"POST",headers:{authorization:"Bearer producer-fixture"}});
    assert.equal((await routes.producer.POST(producerRequest())).status,409);
    assert.equal((await routes.autonomousProducer.POST(producerRequest())).status,409);
    assert.equal((await routes.legacyAdmin.POST()).status,409);
    process.env.RND_WORKER_ISOLATED_JOB_ID=id;

    const form = new FormData(); form.set("jobId","ordinary"); form.set("attemptNumber","1");
    form.set("claimGeneration",new Date().toISOString()); form.set("file",new File(["{}"],"test.json",{type:"application/json"}));
    process.env.VERCEL_ENV="development";
    process.env.RND_WORKER_ISOLATED_JOB_ID="ordinary";
    assert.equal((await routes.artifacts.POST(new Request(origin,{method:"POST",headers:{authorization:"Bearer fixture","x-rnd-worker-id":"old"},body:form}))).status,415);
    process.env.VERCEL_ENV="preview";
    process.env.RND_WORKER_ISOLATED_JOB_ID=id;
  });
  const bytes = routes.contract.transportBytes;
  let old;
  await t.test("competing claims, wrong owner, stale leases and corrupt Blob readback",async () => {
    const contender={...headers,"x-rnd-worker-id":"worker-b"};
    const claims=await Promise.all([request("claim"), request("claim",contender)]);
    const results=await Promise.all(claims.map(r=>r.json()));
    assert.equal(results.filter(r=>r.job).length,1);
    const winner=results.findIndex(r=>r.job);
    const owner=winner===0 ? headers : contender;
    old={...owner,"x-rnd-claim-generation":results[winner].job.generation};
    assert.deepEqual((await (await request("claim",owner)).json()).job,results[winner].job);
    assert.equal((await request("heartbeat",{...old,"x-rnd-worker-id":"other"})).status,409);
    assert.equal((await request("artifacts",old,bytes+" ")).status,422);
    assert.equal(writes,0);
    assert.equal((await request("report",{...old,"x-rnd-artifact-sha256":"0".repeat(64)})).status,409);
    corrupt=true; assert.equal((await request("artifacts",old,bytes)).status,409); corrupt=false;
    expireDuringRead=true; assert.equal((await request("artifacts",old,bytes)).status,409); expireDuringRead=false;
    assert.equal((await request("heartbeat",old)).status,409);
    assert.equal((await db.query("SELECT checksum FROM rnd_transport_job")).rows[0].checksum,null);
  });
  await t.test("transport client completes, verified bytes and terminal receipt replay match admin readback",async () => {
    const calls=[]; let terminal;
    const receipt=await routes.client.runTransport(async (url,init) => {
      const action=new URL(url).pathname.split("/").pop(); calls.push(action);
      // The Vercel OIDC helper resolves request context; the Windows worker never supplies a token.
      const response=await request(action,init.headers,init.body,init.method);
      if(action==="artifacts"){
        const replay=await request(action,init.headers,init.body);
        assert.deepEqual(await replay.json(),await response.clone().json());
      }
      if(action==="report" && !terminal) {
        terminal=new Headers(init.headers);
        throw new Error("Simulated lost response after commit");
      }
      return response;
    },origin,"fixture");
    assert.deepEqual(calls,["hello","identity","claim","heartbeat","artifacts","report","report"]);
    assert.equal(receipt.state,"COMPLETED"); assert.equal(objects.get(receipt.artifact_key),bytes);
    assert.deepEqual((await (await request("report",terminal)).json()).receipt,receipt);
    assert.equal((await request("report",{...old,"x-rnd-artifact-sha256":receipt.checksum})).status,409);
    const adminView=await (await request("admin",headers,undefined,"GET","?purpose=CONNECTION_TEST")).json();
    assert.deepEqual(adminView.job,receipt);
    assert.deepEqual((await (await enqueue()).json()).job,receipt);
    assert.equal((await (await request("claim")).json()).job,null);
  });
});
