// Candidate for a separate Preview only. Never use on transport or Production.
export const pilotBranch = "rnd/isolated-italian-bob-pilot";
export const pilotJobId = "rnd-italian-bob-pilot-20261206-001";
export const recoveryJobId = pilotJobId + "-recovery-1";
export const freshBranch = "rnd/isolated-italian-bob-pilot-002";
export const freshJobId = "rnd-italian-bob-pilot-20261207-002";
export const freshWorkerId = "rnd-italian-bob-pilot-worker-002";
export function isFreshPilotBranch(env:NodeJS.ProcessEnv=process.env) {return env.VERCEL_ENV==="preview"&&env.VERCEL_GIT_COMMIT_REF===freshBranch;}
export function scopedPilotJobId(env: NodeJS.ProcessEnv = process.env) {
  if (isFreshPilotBranch(env)) return freshJobId;
  return env.RND_WORKER_ISOLATED_JOB_ID === recoveryJobId ? recoveryJobId : pilotJobId;
}
export const pilotSourceId = "cmxbzrt8e0000ml02qxnp1qa3";
export const pilotSourceChecksum = "e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5";
export const pilotCanonicalStyleId = "cmrx4iqew0001ntngk68eq46t";
export const pilotLocalStyleId = "cmv5mzbau0005nts4r8a8kqzi";
export const pilotCampaignId = pilotJobId + "-campaign";
export const pilotTargetId = pilotJobId + "-target";
export const pilotSourceSize = 3180914;
export function isPilotBranch(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === pilotBranch;
}
export function pilotScopeExact(env: NodeJS.ProcessEnv = process.env) {
  if (isFreshPilotBranch(env)) return env.RND_WORKER_ISOLATED_JOB_ID===freshJobId&&env.RND_WORKER_ISOLATED_JOB_IDS===freshJobId&&env.RND_MAX_GENERATION_ATTEMPTS==="1";
  return isPilotBranch(env) && env.RND_WORKER_ISOLATED_JOB_ID === scopedPilotJobId(env) &&
    (!env.RND_WORKER_ISOLATED_JOB_IDS || env.RND_WORKER_ISOLATED_JOB_IDS === scopedPilotJobId(env)) &&
    env.RND_MAX_GENERATION_ATTEMPTS === "1";
}
export function pilotExecutionAllowed(env: NodeJS.ProcessEnv = process.env) {
  return pilotScopeExact(env) && env.RND_PILOT_GENERATION_ENABLED === "1";
}
