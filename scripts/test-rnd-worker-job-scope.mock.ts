import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkRndWorkerJobScope,
  resolveRndWorkerJobScope,
  rndWorkerJobScopeWhere,
} from "../lib/rnd/worker-job-scope";
import { configuredProducerGenerationBudget } from "../lib/rnd/retry-policy";

const preview = { VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(preview), {
  kind: "invalid",
  code: "RND_WORKER_JOB_SCOPE_REQUIRED",
});
assert.deepEqual(checkRndWorkerJobScope("job-a", preview), {
  ok: false,
  status: 503,
  code: "RND_WORKER_JOB_SCOPE_REQUIRED",
});
assert.equal(rndWorkerJobScopeWhere(resolveRndWorkerJobScope(preview)), null);

const isolatedEnv = { VERCEL_ENV: "preview", RND_WORKER_ISOLATED_JOB_ID: "job-a" } as unknown as NodeJS.ProcessEnv;
const isolated = resolveRndWorkerJobScope(isolatedEnv);
assert.deepEqual(isolated, { kind: "isolated", jobIds: ["job-a"] });
assert.deepEqual(rndWorkerJobScopeWhere(isolated), { id: "job-a" });
assert.deepEqual(checkRndWorkerJobScope("job-a", isolatedEnv), { ok: true });
assert.deepEqual(checkRndWorkerJobScope("job-b", isolatedEnv), {
  ok: false,
  status: 403,
  code: "RND_WORKER_JOB_SCOPE_MISMATCH",
});

const multiEnv = {
  VERCEL_ENV: "preview",
  RND_WORKER_ISOLATED_JOB_ID: "job-a",
  RND_WORKER_ISOLATED_JOB_IDS: "job-a,job-b,job-c",
} as unknown as NodeJS.ProcessEnv;
const multi = resolveRndWorkerJobScope(multiEnv);
assert.deepEqual(multi, { kind: "isolated", jobIds: ["job-a", "job-b", "job-c"] });
assert.deepEqual(rndWorkerJobScopeWhere(multi), { id: { in: ["job-a", "job-b", "job-c"] } });
assert.deepEqual(checkRndWorkerJobScope("job-b", multiEnv), { ok: true });
assert.deepEqual(checkRndWorkerJobScope("job-x", multiEnv), {
  ok: false,
  status: 403,
  code: "RND_WORKER_JOB_SCOPE_MISMATCH",
});

const malformed = { VERCEL_ENV: "preview", RND_WORKER_ISOLATED_JOB_ID: "job a" } as unknown as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(malformed), {
  kind: "invalid",
  code: "RND_WORKER_JOB_SCOPE_INVALID",
});
assert.deepEqual(checkRndWorkerJobScope("job a", malformed), {
  ok: false,
  status: 503,
  code: "RND_WORKER_JOB_SCOPE_INVALID",
});

const malformedList = {
  VERCEL_ENV: "preview",
  RND_WORKER_ISOLATED_JOB_IDS: "job-a,,job-b",
} as unknown as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(malformedList), {
  kind: "invalid",
  code: "RND_WORKER_JOB_SCOPE_INVALID",
});
const duplicateList = {
  VERCEL_ENV: "preview",
  RND_WORKER_ISOLATED_JOB_IDS: "job-a,job-b,job-a",
} as unknown as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(duplicateList), {
  kind: "invalid",
  code: "RND_WORKER_JOB_SCOPE_INVALID",
});
const conflictingList = {
  VERCEL_ENV: "preview",
  RND_WORKER_ISOLATED_JOB_ID: "stale-job",
  RND_WORKER_ISOLATED_JOB_IDS: "job-a,job-b",
} as unknown as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(conflictingList), {
  kind: "invalid",
  code: "RND_WORKER_JOB_SCOPE_INVALID",
});

const explicitNonPreview = { RND_WORKER_REQUIRE_ISOLATED_JOB_ID: "1" } as unknown as NodeJS.ProcessEnv;
assert.equal(resolveRndWorkerJobScope(explicitNonPreview).kind, "invalid");
const legacyNonPreview = {} as NodeJS.ProcessEnv;
assert.deepEqual(resolveRndWorkerJobScope(legacyNonPreview), { kind: "unrestricted" });
assert.deepEqual(checkRndWorkerJobScope("any-job", legacyNonPreview), { ok: true });

const scopedWorkerRoutes = [
  "app/api/rnd/worker/heartbeat/route.ts",
  "app/api/rnd/worker/release/route.ts",
  "app/api/rnd/worker/submission/route.ts",
  "app/api/rnd/worker/report/route.ts",
  "app/api/rnd/worker/artifacts/route.ts",
  "app/api/rnd/worker/apply-refinement/route.ts",
  "app/api/rnd/worker/source/route.ts",
  "app/api/rnd/worker/status/route.ts",
];
for (const routePath of scopedWorkerRoutes) {
  const routeSource = readFileSync(routePath, "utf8");
  assert.match(routeSource, /checkRndWorkerJobScope\(/, routePath + " must enforce the configured job scope");
}
const claimSource = readFileSync("app/api/rnd/worker/claim/route.ts", "utf8");
assert.match(claimSource, /resolveRndWorkerJobScope\(/);
assert.match(claimSource, /rndWorkerJobScopeWhere\(/);
assert.ok((claimSource.match(/\.\.\.jobIdFilter/g) ?? []).length >= 4,
  "claim cleanup and both candidate paths must apply the exact job filter");

const oldGlobalBudget = process.env.RND_MAX_GENERATION_ATTEMPTS;
const oldProducerBudget = process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS;
try {
  process.env.RND_MAX_GENERATION_ATTEMPTS = "4";
  delete process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS;
  assert.equal(configuredProducerGenerationBudget(), 4, "producer budget defaults to the global ceiling");
  process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS = "1";
  assert.equal(configuredProducerGenerationBudget(), 1, "producer can persist a one-generation per-job cap");
  process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS = "2";
  assert.equal(configuredProducerGenerationBudget(), 2);
  process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS = "5";
  assert.throws(() => configuredProducerGenerationBudget(), /RND_INVALID_PRODUCER_ATTEMPT_BUDGET/);
  process.env.RND_MAX_GENERATION_ATTEMPTS = "1";
  process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS = "2";
  assert.throws(() => configuredProducerGenerationBudget(), /RND_INVALID_PRODUCER_ATTEMPT_BUDGET/);
} finally {
  if (oldGlobalBudget === undefined) delete process.env.RND_MAX_GENERATION_ATTEMPTS;
  else process.env.RND_MAX_GENERATION_ATTEMPTS = oldGlobalBudget;
  if (oldProducerBudget === undefined) delete process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS;
  else process.env.RND_PRODUCER_MAX_GENERATION_ATTEMPTS = oldProducerBudget;
}

console.log("PASS R&D worker job-scope and producer-budget tests: Preview fail-closed, exact single/multi-ID allowlists, mismatched legacy IDs, malformed/duplicate lists, and durable one-generation producer cap.");
