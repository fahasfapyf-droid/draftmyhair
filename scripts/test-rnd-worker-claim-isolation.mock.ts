import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import {
  resolveRndWorkerJobScope,
  checkRndWorkerJobScope,
} from "../lib/rnd/worker-job-scope.js";

function loadHello(env: Record<string, string>) {
  const modules: Record<string, unknown> = {
    "next/server": {
      NextResponse: {
        json: (body: unknown, init?: ResponseInit) => Response.json(body, init),
      },
    },
    "@/lib/rnd/worker-auth": {
      RND_WORKER_PROTOCOL_VERSION: "2",
      requireRndWorker: (authorization: string | null) =>
        authorization === "Bearer fixture" ? null : new Response(null, { status: 401 }),
    },
    "@/lib/rnd/worker-job-scope": {
      resolveRndWorkerJobScope: () => resolveRndWorkerJobScope(env as unknown as NodeJS.ProcessEnv),
    },
  };
  const source = readFileSync("app/api/rnd/worker/hello/route.ts", "utf8");
  const code = transformSync(source, { loader: "ts", format: "cjs", platform: "node" }).code;
  const mod = { exports: {} as Record<string, unknown> };
  const mockRequire = (name: string) => {
    assert.ok(Object.hasOwn(modules, name), "Unexpected hello-route dependency: " + name);
    return modules[name];
  };
  new Function("require", "module", "exports", code)(mockRequire, mod, mod.exports);
  return (mod.exports as { GET: (request: Request) => Promise<Response> }).GET;
}

function helloRequest(extraJobId?: string) {
  const headers = new Headers({ authorization: "Bearer fixture" });
  if (extraJobId) headers.set("x-rnd-worker-job-id", extraJobId);
  return new Request("https://fixture.invalid/api/rnd/worker/hello", { headers });
}

async function main() {
  assert.deepEqual(
    resolveRndWorkerJobScope({ VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv),
    { kind: "invalid", code: "RND_WORKER_JOB_SCOPE_REQUIRED" },
  );
  const allowlistEnv = {
    VERCEL_ENV: "preview",
    RND_WORKER_ISOLATED_JOB_IDS: "fresh-test-job-1,fresh-test-job-2",
    RND_WORKER_ISOLATED_JOB_ID: "fresh-test-job-1",
  };
  assert.deepEqual(resolveRndWorkerJobScope(allowlistEnv as unknown as NodeJS.ProcessEnv), {
    kind: "isolated",
    jobIds: ["fresh-test-job-1", "fresh-test-job-2"],
  });
  assert.deepEqual(checkRndWorkerJobScope("fresh-test-job-2", allowlistEnv as unknown as NodeJS.ProcessEnv), { ok: true });
  assert.deepEqual(checkRndWorkerJobScope("unlisted-job", allowlistEnv as unknown as NodeJS.ProcessEnv), {
    ok: false, status: 403, code: "RND_WORKER_JOB_SCOPE_MISMATCH",
  });
  assert.deepEqual(
    resolveRndWorkerJobScope({
      VERCEL_ENV: "preview",
      RND_WORKER_ISOLATED_JOB_IDS: "fresh-test-job-1,,fresh-test-job-2",
      RND_WORKER_ISOLATED_JOB_ID: "fresh-test-job-1",
    } as unknown as NodeJS.ProcessEnv),
    { kind: "invalid", code: "RND_WORKER_JOB_SCOPE_INVALID" },
  );

  const helloMissing = loadHello({ VERCEL_ENV: "preview" });
  const missing = await helloMissing(helloRequest());
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), { code: "RND_WORKER_JOB_SCOPE_REQUIRED" });

  const helloValid = loadHello(allowlistEnv);
  const valid = await helloValid(helloRequest());
  assert.equal(valid.status, 200);
  const validBody = await valid.json() as Record<string, unknown>;
  assert.equal(validBody.ok, true);
  assert.equal(validBody.scope, "isolated");
  assert.equal(validBody.allowedJobCount, 2);

  const clientCannotOverride = await helloValid(helloRequest("unlisted-job"));
  assert.equal(clientCannotOverride.status, 200, "hello isolation is derived only from the server-side allowlist, not a client job-ID header");

  const helloInvalid = loadHello({
    VERCEL_ENV: "preview",
    RND_WORKER_ISOLATED_JOB_IDS: "fresh-test-job-1,,fresh-test-job-2",
    RND_WORKER_ISOLATED_JOB_ID: "fresh-test-job-1",
  });
  const invalid = await helloInvalid(helloRequest());
  assert.equal(invalid.status, 503);
  assert.deepEqual(await invalid.json(), { code: "RND_WORKER_JOB_SCOPE_INVALID" });

  const worker = readFileSync("tools/rnd-worker/worker.ts", "utf8");
  assert.ok(worker.includes('api("/api/rnd/worker/hello")'), "worker must verify server-side isolation before launching Chrome");
  assert.ok(worker.includes('const RUN_ONCE = /^(1|true|yes)$/i.test(process.env.RND_WORKER_ONCE ?? "");'), "worker must support one-shot mode");
  assert.ok(!worker.includes("x-rnd-worker-job-id"), "worker must not send a client-supplied job ID to define server scope");
  assert.ok(!worker.includes("ISOLATED_JOB_ID"), "worker isolation must be controlled by the server-side finite allowlist");

  console.log("PASS R&D worker claim isolation: Preview hello requires a finite server-side multi-job allowlist; client headers cannot widen scope; local worker uses one-shot mode without a job-ID override.");
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
