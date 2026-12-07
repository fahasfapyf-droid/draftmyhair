import { pilotJobId, recoveryJobId, freshJobId, freshBranch, isFreshPilotBranch, scopedPilotJobId, isPilotBranch } from "./pilot-contract.local";
import { isTransportDeployment, transportId } from "./transport-contract";

export type RndWorkerJobScope =
  | { kind: "unrestricted" }
  | { kind: "isolated"; jobIds: string[] }
  | { kind: "invalid"; code: "RND_WORKER_JOB_SCOPE_REQUIRED" | "RND_WORKER_JOB_SCOPE_INVALID" };

const JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const MAX_ISOLATED_JOB_IDS = 25;

/**
 * Preview workers must always be bound to a finite, exact set of job IDs.
 * RND_WORKER_ISOLATED_JOB_IDS supports one batch deployment; the legacy
 * RND_WORKER_ISOLATED_JOB_ID remains compatible and, when both are present,
 * must be a member of the explicit list.
 */
export function resolveRndWorkerJobScope(
  env: NodeJS.ProcessEnv = process.env,
): RndWorkerJobScope {
  if (env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" && (env.VERCEL_ENV !== "preview" || env.RND_WORKER_ISOLATED_JOB_ID !== scopedPilotJobId(env) || (env.RND_WORKER_ISOLATED_JOB_IDS && env.RND_WORKER_ISOLATED_JOB_IDS !== scopedPilotJobId(env)) || env.RND_MAX_GENERATION_ATTEMPTS !== "1" || env.RND_PILOT_GENERATION_ENABLED !== "1" || env.RND_PILOT_STAGE_ENABLED !== "0" || env.RND_PILOT_SOURCE_CONFIRMED !== "1")) return {kind:"invalid",code:"RND_WORKER_JOB_SCOPE_INVALID"};
  if(env.VERCEL_GIT_COMMIT_REF===freshBranch && (!isFreshPilotBranch(env)||env.RND_WORKER_ISOLATED_JOB_ID!==freshJobId||env.RND_WORKER_ISOLATED_JOB_IDS!==freshJobId||env.RND_MAX_GENERATION_ATTEMPTS!=="1"||env.RND_PILOT_STAGE_ENABLED!=="0"||env.RND_PILOT_GENERATION_ENABLED!=="1"||env.RND_PILOT_WORKER_ENABLED!=="1"||env.RND_PILOT_SOURCE_CONFIRMED!=="1"))return {kind:"invalid",code:"RND_WORKER_JOB_SCOPE_INVALID"};
  const rawList = typeof env.RND_WORKER_ISOLATED_JOB_IDS === "string"
    ? env.RND_WORKER_ISOLATED_JOB_IDS.trim()
    : "";
  const rawSingle = typeof env.RND_WORKER_ISOLATED_JOB_ID === "string"
    ? env.RND_WORKER_ISOLATED_JOB_ID.trim()
    : "";

  if (!isPilotBranch(env) && [rawSingle,...rawList.split(",").map(id=>id.trim())].some(id => id === recoveryJobId || id === pilotJobId))
    return {kind:"invalid",code:"RND_WORKER_JOB_SCOPE_INVALID"};
  if(!isFreshPilotBranch(env)&&[rawSingle,...rawList.split(",").map(x=>x.trim())].includes(freshJobId))return {kind:"invalid",code:"RND_WORKER_JOB_SCOPE_INVALID"};
  if (!rawList && !rawSingle) {
    return env.VERCEL_ENV === "preview" || env.RND_WORKER_REQUIRE_ISOLATED_JOB_ID === "1"
      ? { kind: "invalid", code: "RND_WORKER_JOB_SCOPE_REQUIRED" }
      : { kind: "unrestricted" };
  }

  const jobIds = rawList ? rawList.split(",").map((value) => value.trim()) : [rawSingle];
  if (
    jobIds.length < 1 ||
    jobIds.length > MAX_ISOLATED_JOB_IDS ||
    jobIds.some((jobId) => !JOB_ID_PATTERN.test(jobId)) ||
    new Set(jobIds).size !== jobIds.length ||
    (rawSingle && !jobIds.includes(rawSingle))
  ) {
    return { kind: "invalid", code: "RND_WORKER_JOB_SCOPE_INVALID" };
  }

  return { kind: "isolated", jobIds };
}

export function checkRndWorkerJobScope(
  jobId: unknown,
  env: NodeJS.ProcessEnv = process.env,
): { ok: true } | { ok: false; status: 403 | 503; code: string } {
  if(jobId===freshJobId&&!isFreshPilotBranch(env))return {ok:false,status:403,code:"RND_WORKER_JOB_SCOPE_MISMATCH"};
  if ((jobId === recoveryJobId || jobId === pilotJobId) && !isPilotBranch(env)) return {ok:false,status:403,code:"RND_WORKER_JOB_SCOPE_MISMATCH"};
  if (isTransportDeployment(env)) return { ok: false, status: 403, code: "RND_TRANSPORT_DEPLOYMENT" };
  if (env.VERCEL_ENV === "preview" && jobId === transportId) return { ok: false, status: 403, code: "RND_TRANSPORT_JOB" };
  const scope = resolveRndWorkerJobScope(env);
  if (scope.kind === "invalid") {
    return { ok: false, status: 503, code: scope.code };
  }
  if (scope.kind === "isolated" && (typeof jobId !== "string" || !scope.jobIds.includes(jobId))) {
    return { ok: false, status: 403, code: "RND_WORKER_JOB_SCOPE_MISMATCH" };
  }
  return { ok: true };
}

export function containsTransportJob(scope: RndWorkerJobScope) {
  return scope.kind === "isolated" && scope.jobIds.includes(transportId);
}

export function rndWorkerJobScopeWhere(scope: RndWorkerJobScope = resolveRndWorkerJobScope()) {
  if (scope.kind === "invalid") return null;
  if (scope.kind === "unrestricted") return {};
  return scope.jobIds.length === 1
    ? { id: scope.jobIds[0] }
    : { id: { in: scope.jobIds } };
}
