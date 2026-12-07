import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import * as workerJobScope from "../lib/rnd/worker-job-scope";

async function main() {
  const source = await readFile("app/api/rnd/worker/hello/route.ts", "utf8");
  const compiled = (await transform(source, { loader: "ts", format: "cjs", target: "node20" })).code;
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) } },
    "@/lib/rnd/worker-auth": {
      requireRndWorker: (authorization: string | null) =>
        authorization === "Bearer local-fixture" ? null : Response.json({ error: "Unauthorized" }, { status: 401 }),
      RND_WORKER_PROTOCOL_VERSION: "2",
    },
    "@/lib/rnd/worker-job-scope": workerJobScope,
  };
  const mod = { exports: {} as Record<string, any> };
  new Function("require", "module", "exports", compiled)((name: string) => {
    if (!(name in modules)) throw new Error("Unmocked module: " + name);
    return modules[name];
  }, mod, mod.exports);
  const get = mod.exports.GET as (request: Request) => Promise<Response>;
  const request = () => new Request("https://preview-fixture.invalid/api/rnd/worker/hello", {
    headers: { authorization: "Bearer local-fixture" },
  });

  const oldEnv = process.env.VERCEL_ENV;
  const oldSingle = process.env.RND_WORKER_ISOLATED_JOB_ID;
  const oldList = process.env.RND_WORKER_ISOLATED_JOB_IDS;
  try {
    process.env.VERCEL_ENV = "preview";
    delete process.env.RND_WORKER_ISOLATED_JOB_ID;
    delete process.env.RND_WORKER_ISOLATED_JOB_IDS;
    const missing = await get(request());
    assert.equal(missing.status, 503);
    assert.deepEqual(await missing.json(), { code: "RND_WORKER_JOB_SCOPE_REQUIRED" });

    process.env.RND_WORKER_ISOLATED_JOB_ID = "job-a";
    process.env.RND_WORKER_ISOLATED_JOB_IDS = "job-a,job-b,job-c";
    const valid = await get(request());
    assert.equal(valid.status, 200);
    const validBody = await valid.json() as Record<string, unknown>;
    assert.equal(validBody.ok, true);
    assert.equal(validBody.protocolVersion, "2");
    assert.equal(validBody.scope, "isolated");
    assert.equal(validBody.allowedJobCount, 3);
    assert.equal(typeof validBody.serverTime, "string");

    process.env.RND_WORKER_ISOLATED_JOB_ID = "stale-job";
    const conflict = await get(request());
    assert.equal(conflict.status, 503);
    assert.deepEqual(await conflict.json(), { code: "RND_WORKER_JOB_SCOPE_INVALID" });

    process.env.RND_WORKER_ISOLATED_JOB_ID = "job-a";
    process.env.RND_WORKER_ISOLATED_JOB_IDS = "job-a,,job-b";
    const malformed = await get(request());
    assert.equal(malformed.status, 503);
    assert.deepEqual(await malformed.json(), { code: "RND_WORKER_JOB_SCOPE_INVALID" });

    console.log("PASS worker hello scope mock: Preview hello requires a valid finite multi-job allowlist and accepts it without a client-supplied job ID.");
  } finally {
    if (oldEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = oldEnv;
    if (oldSingle === undefined) delete process.env.RND_WORKER_ISOLATED_JOB_ID; else process.env.RND_WORKER_ISOLATED_JOB_ID = oldSingle;
    if (oldList === undefined) delete process.env.RND_WORKER_ISOLATED_JOB_IDS; else process.env.RND_WORKER_ISOLATED_JOB_IDS = oldList;
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
