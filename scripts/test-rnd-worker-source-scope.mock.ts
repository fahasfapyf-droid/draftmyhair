import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import * as workerJobScope from "../lib/rnd/worker-job-scope";
import * as leaseFence from "../lib/rnd/report-lease-fence";

async function main() {
  const sourceBytes = Buffer.from("allowed source image");
  const claimGeneration = new Date(Date.now() - 1000);
  const leaseExpiresAt = new Date(Date.now() + 120_000);
  const calls: string[] = [];
  const prisma = {
    rnDJob: {
      findUnique: async () => {
        calls.push("job");
        return {
          status: "PROCESSING",
          leaseOwner: "worker-a",
          leaseExpiresAt,
          startedAt: claimGeneration,
          target: { sourceAssetId: "source-a" },
        };
      },
    },
    rnDAsset: {
      findUnique: async ({ where }: any) => {
        calls.push("asset:" + where.id);
        return {
          kind: "SOURCE",
          blobUrl: "private-fixture",
          mimeType: "image/png",
          fileSize: sourceBytes.length,
          checksum: "fixture",
          storageKey: "fixture/source",
        };
      },
    },
  };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) } },
    "@/lib/prisma": { prisma },
    "@/lib/rnd/worker-auth": { requireRndWorker: () => null },
    "@/lib/rnd/worker-job-scope": workerJobScope,
    "@/lib/rnd/report-lease-fence": leaseFence,
    "@/lib/rnd/source-asset": {
      fetchRndSourceAsset: async () => {
        calls.push("fetch");
        return { buffer: sourceBytes, mimeType: "image/png" };
      },
    },
  };
  const source = await readFile("app/api/rnd/worker/source/route.ts", "utf8");
  const compiled = (await transform(source, { loader: "ts", format: "cjs", target: "node20" })).code;
  const mod = { exports: {} as Record<string, any> };
  new Function("require", "module", "exports", compiled)((name: string) => {
    if (!(name in modules)) throw new Error("Unmocked module: " + name);
    return modules[name];
  }, mod, mod.exports);
  const get = mod.exports.GET as (request: Request) => Promise<Response>;
  const request = (jobId: string, assetId: string) => new Request(
    "https://preview-fixture.invalid/api/rnd/worker/source?assetId=" + assetId +
      "&jobId=" + jobId + "&claimGeneration=" + claimGeneration.toISOString(),
    { headers: { authorization: "Bearer fixture", "x-rnd-worker-id": "worker-a" } },
  );

  const oldVercelEnv = process.env.VERCEL_ENV;
  const oldJobId = process.env.RND_WORKER_ISOLATED_JOB_ID;
  try {
    process.env.VERCEL_ENV = "preview";
    process.env.RND_WORKER_ISOLATED_JOB_ID = "allowed-job";

    calls.length = 0;
    const outOfScope = await get(request("other-job", "source-a"));
    assert.equal(outOfScope.status, 403);
    assert.deepEqual(calls, [], "out-of-scope source request must be rejected before database access");

    calls.length = 0;
    const wrongAsset = await get(request("allowed-job", "source-b"));
    assert.equal(wrongAsset.status, 403);
    assert.deepEqual(calls, ["job"], "a job cannot read a different target's source asset");

    calls.length = 0;
    const allowed = await get(request("allowed-job", "source-a"));
    assert.equal(allowed.status, 200);
    assert.deepEqual(Buffer.from(await allowed.arrayBuffer()), sourceBytes);
    assert.deepEqual(calls, ["job", "asset:source-a", "fetch"]);

    console.log("PASS source-route isolation mocks: exact Preview job scope, target/source-asset binding, active worker lease, and allowed source retrieval.");
  } finally {
    if (oldVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = oldVercelEnv;
    if (oldJobId === undefined) delete process.env.RND_WORKER_ISOLATED_JOB_ID;
    else process.env.RND_WORKER_ISOLATED_JOB_ID = oldJobId;
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
