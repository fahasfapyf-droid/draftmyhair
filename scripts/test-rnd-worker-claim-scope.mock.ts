import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import * as pilotContract from "../lib/rnd/pilot-contract.local";
import * as transportContract from "../lib/rnd/transport-contract";
import * as retryPolicy from "../lib/rnd/retry-policy";
import * as workerJobScope from "../lib/rnd/worker-job-scope";

async function main() {
  const file = "app/api/rnd/worker/claim/route.ts";
  const source = await readFile(file, "utf8");
  const compiled = (await transform(source, { loader: "ts", format: "cjs", target: "node20" })).code;
  const captured: Array<{ method: string; where: Record<string, unknown> }> = [];
  const tx: any = {
    $queryRaw: async () => [],
    rnDJob: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        captured.push({ method: "findMany", where });
        return [];
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        captured.push({ method: "findFirst", where });
        return null;
      },
    },
  };
  const prisma = { $transaction: async (callback: (tx: any) => Promise<unknown>) => callback(tx) };
  const modules: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) } },
    "node:crypto": { randomUUID: () => "worker-fixture" },
    "@/lib/prisma": { prisma },
    "@/lib/rnd/pilot-contract.local": pilotContract,
    "@/lib/rnd/transport-contract": transportContract,
    "@/lib/rnd/retry-policy": retryPolicy,
    "@/lib/rnd/worker-job-scope": workerJobScope,
    "@/lib/rnd/artifact-checksums": { readPriorRndArtifactChecksums: async () => [] },
    "@/lib/rnd/worker-auth": {
      requireRndWorker: () => null,
      RND_WORKER_LEASE_SECONDS: 120,
      RND_WORKER_PROTOCOL_VERSION: "2",
      MAX_RND_INFRASTRUCTURE_RETRIES: 3,
    },
  };
  const mod = { exports: {} as Record<string, any> };
  new Function("require", "module", "exports", compiled)((name: string) => {
    if (!(name in modules)) throw new Error("Unmocked module: " + name);
    return modules[name];
  }, mod, mod.exports);
  const claim = mod.exports.POST as (request: Request) => Promise<Response>;
  function request() {
    return new Request("https://preview-fixture.invalid/api/rnd/worker/claim", {
      method: "POST",
      headers: {
        authorization: "Bearer local-fixture",
        "x-rnd-worker-protocol": "2",
        "x-rnd-worker-id": "worker-fixture",
      },
    });
  }

  const oldVercelEnv = process.env.VERCEL_ENV;
  const oldJobId = process.env.RND_WORKER_ISOLATED_JOB_ID;
  const oldJobIds = process.env.RND_WORKER_ISOLATED_JOB_IDS;
  const oldGlobalBudget = process.env.RND_MAX_GENERATION_ATTEMPTS;
  try {
    process.env.RND_MAX_GENERATION_ATTEMPTS = "4";
    process.env.VERCEL_ENV = "preview";
    delete process.env.RND_WORKER_ISOLATED_JOB_ID;
    delete process.env.RND_WORKER_ISOLATED_JOB_IDS;
    captured.length = 0;
    const missingScope = await claim(request());
    assert.equal(missingScope.status, 503, "Preview claim fails closed without a job allowlist");
    assert.deepEqual(await missingScope.json(), { code: "RND_WORKER_JOB_SCOPE_REQUIRED" });
    assert.equal(captured.length, 0, "database is not queried when Preview scope is missing");

    process.env.RND_WORKER_ISOLATED_JOB_ID = "allowed-job-a";
    process.env.RND_WORKER_ISOLATED_JOB_IDS = "allowed-job-a,allowed-job-b";
    captured.length = 0;
    const scoped = await claim(request());
    assert.equal(scoped.status, 200);
    assert.deepEqual(await scoped.json(), { ok: true, job: null });
    assert.equal(captured.length, 3, "over-limit cleanup and both candidate queries run");
    const expectedIdFilter = { in: ["allowed-job-a", "allowed-job-b"] };
    assert.ok(captured.every(entry => JSON.stringify(entry.where.id) === JSON.stringify(expectedIdFilter)),
      "every queue-discovery query is restricted to the exact finite batch allowlist");
    assert.deepEqual(captured.map(entry => entry.method), ["findMany", "findFirst", "findFirst"]);

    process.env.RND_WORKER_ISOLATED_JOB_ID = "stale-job";
    captured.length = 0;
    const conflictingScope = await claim(request());
    assert.equal(conflictingScope.status, 503, "legacy single ID outside the explicit list fails closed");
    assert.deepEqual(await conflictingScope.json(), { code: "RND_WORKER_JOB_SCOPE_INVALID" });
    assert.equal(captured.length, 0, "database is not queried when the legacy ID conflicts with the batch allowlist");

    process.env.RND_WORKER_ISOLATED_JOB_ID = "allowed-job-a";
    process.env.RND_WORKER_ISOLATED_JOB_IDS = "allowed-job-a,,allowed-job-b";
    captured.length = 0;
    const malformedScope = await claim(request());
    assert.equal(malformedScope.status, 503, "malformed Preview allowlist fails closed");
    assert.deepEqual(await malformedScope.json(), { code: "RND_WORKER_JOB_SCOPE_INVALID" });
    assert.equal(captured.length, 0, "database is not queried when the Preview allowlist is malformed");

    console.log("PASS claim-route isolation mocks: Preview fails closed without scope; every queue/cleanup query is restricted to the exact multi-job allowlist; stale, conflicting, and malformed IDs fail before DB access.");
  } finally {
    if (oldVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = oldVercelEnv;
    if (oldJobId === undefined) delete process.env.RND_WORKER_ISOLATED_JOB_ID;
    else process.env.RND_WORKER_ISOLATED_JOB_ID = oldJobId;
    if (oldJobIds === undefined) delete process.env.RND_WORKER_ISOLATED_JOB_IDS;
    else process.env.RND_WORKER_ISOLATED_JOB_IDS = oldJobIds;
    if (oldGlobalBudget === undefined) delete process.env.RND_MAX_GENERATION_ATTEMPTS;
    else process.env.RND_MAX_GENERATION_ATTEMPTS = oldGlobalBudget;
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
