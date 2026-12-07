import { reserveFreshDispatch } from "./fresh-pilot-marker.js";
import { reserveRecoveryDispatch } from "./pilot-recovery-marker.js";
import { chromium, type BrowserContext, type Page } from "playwright";
import { extractTargetedRefinement, optimizePromptRefinement, type PromptOptimizationMetadata } from "./local-gemma-optimizer.js";
import { ensureLocalGemmaRuntime, ensureLocalHindsightRuntime, ensureLocalQwenRuntime, ensurePilotQwenRuntime, stopPilotVisionRuntimes } from "./local-model-runtime.js";
import { withLocalHindsightRuntime } from "./model-runtime-coordinator.js";
import { LocalRndQaError, runLocalRndFinalVerification, runLocalRndQa } from "./local-qa.js";
import { assertReady, captureGeneratedImage, freshChat, GeminiConversationError, GeminiModelSelectionError, GeminiProfileExhaustedError, monitorGeminiPage, openImageGenerationMode, openGemini, prepareGeminiSubmission, selectGemini4Neon, submitPrompt, uploadReference, verifyGemini4Neon, verifyReferenceAttachment, waitForGeneratedImage } from "./gemini-page.js";
import { createHash, randomUUID } from "node:crypto";
import {
  initializeLocalHindsight,
  inspectRndOutcome,
  recallRndHistoryDetailed,
  retainRndOutcome,
  verifyLocalHindsight,
} from "./local-hindsight.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyProfileError, getGeminiProfileStatusSnapshot, markGenerationStarted, markProfileExhausted, markProfileRestricted, selectGeminiProfile, type GeminiProfile } from "./profile-manager.js";

import { RND_WORKER_PROTOCOL_VERSION, verifyRndWorkerHello } from "../../lib/rnd/worker-protocol.js";
import { writeGeminiCaptureProvenance } from "../../lib/rnd/kaggle-export.js";

const API_BASE = process.env.RND_API_BASE_URL?.trim().replace(/\/$/, "");
if (!API_BASE) throw new Error("RND_API_BASE_URL must explicitly select the approved isolated Protocol 2 deployment.");
const apiTarget = new URL(API_BASE);
const localApi = process.env.RND_ALLOW_LOCAL_API === "1" && ["localhost", "127.0.0.1", "[::1]"].includes(apiTarget.hostname);
if ((apiTarget.protocol !== "https:" && !(localApi && apiTarget.protocol === "http:")) || apiTarget.origin !== API_BASE ||
    apiTarget.username || apiTarget.password || ["draftmyhair.com", "www.draftmyhair.com", "draftmyhair.vercel.app"].includes(apiTarget.hostname)) {
  throw new Error("RND_API_BASE_URL must be an explicit HTTPS origin; known Production aliases, credentials and URL paths are forbidden.");
}
const WORKER_TOKEN = process.env.RND_WORKER_TOKEN?.trim();
if (!WORKER_TOKEN) throw new Error("RND_WORKER_TOKEN is required.");
const WORKER_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKER_ID_FILE = process.env.RND_WORKER_ID_FILE ?? path.resolve(WORKER_DIR, ".rnd-worker-id");
const REPO_ROOT = path.resolve(WORKER_DIR, "../..");
const OUTPUT_DIR = process.env.DMH_RND_OUTPUT_DIR
  ? (path.isAbsolute(process.env.DMH_RND_OUTPUT_DIR) ? process.env.DMH_RND_OUTPUT_DIR : path.resolve(REPO_ROOT, process.env.DMH_RND_OUTPUT_DIR))
  : path.resolve(WORKER_DIR, "output");
const CHROME_PATH = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const POLL_MS = 10_000;
const LEASE_HEARTBEAT_MS = 40_000;
const GENERATION_TIMEOUT_MS = 300_000;
const STATUS_HEARTBEAT_MS = 15_000;
const RUN_ONCE = /^(1|true|yes)$/i.test(process.env.RND_WORKER_ONCE ?? "");
const WORKER_VERSION = process.env.RND_WORKER_VERSION ?? "local-gemini-qwen-worker-v2";
const PILOT_MODE = process.env.RND_PILOT_WORKER_ENABLED === "1";
const freshToken = process.env.RND_PILOT_FRESH_TOKEN;
delete process.env.RND_PILOT_FRESH_TOKEN;
const recoveryToken = process.env.RND_PILOT_RECOVERY_TOKEN;
const FRESH_MODE = freshToken !== undefined;
if(FRESH_MODE&&(!PILOT_MODE||recoveryToken!==undefined||!/^[a-f0-9]{64}$/.test(freshToken!)))throw Error("RND_FRESH_TOKEN_INVALID");
delete process.env.RND_PILOT_RECOVERY_TOKEN;
if (recoveryToken !== undefined && (!PILOT_MODE || !/^[a-f0-9]{64}$/.test(recoveryToken))) throw Error("RND_RECOVERY_TOKEN_INVALID");
const PILOT_JOB_ID = FRESH_MODE ? "rnd-italian-bob-pilot-20261207-002" : "rnd-italian-bob-pilot-20261206-001" + (recoveryToken ? "-recovery-1" : "");
if (PILOT_MODE && (!RUN_ONCE || process.env.RND_WORKER_MODE !== "generation" || process.env.RND_PILOT_APPROVED_ORIGIN !== API_BASE || !/^draftmyhair-[a-z0-9-]+-draftmyhair\.vercel\.app$/i.test(apiTarget.hostname))) throw Error("RND_PILOT_LOCAL_SCOPE_REJECTED");


interface SourceAsset {
  id: string;
  kind: string;
  storageKey: string;
  blobUrl: string;
  mimeType: string;
  fileSize: number;
  width: number | null;
  height: number | null;
  checksum: string;
}

interface ClaimedJob {
  id: string;
  targetId: string;
  status: string;
  promptVersionNumber: number | null;
  currentPrompt: string | null;
  attemptCount: number;
  attemptNumber: number;
  claimGeneration: string;
  resumeArtifactId: string | null;
  priorArtifactChecksums: string[] | null;
  target: {
    id: string;
    targetType: string;
    targetKey: string;
    hairstyleId: string | null;
    hairColorKey: string | null;
    beardKey: string | null;
    hardCoreInstruction: string | null;
    sourceAssetId: string;
  };
  sourceAsset: SourceAsset;
}

interface ClaimResponse { ok: boolean; workerId?: string; leaseExpiresAt?: string | null; job: ClaimedJob | null; }
let captureStatus: "UNKNOWN" | "PASS" | "FAIL" = "UNKNOWN";
let captureLastSuccessAt: string | null = null;
let captureLastError: string | null = null;
let currentJobId: string | null = null;

async function reportWorkerStatus(workerState: "ONLINE" | "STOPPED" = "ONLINE") {
  try {
    const profiles = await getGeminiProfileStatusSnapshot();
    const response = await api("/api/rnd/worker/status", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        workerVersion: WORKER_VERSION,
        protocolVersion: RND_WORKER_PROTOCOL_VERSION,
        workerState,
        activeProfileId: geminiProfileForStatus?.id ?? null,
        activeProfileLabel: geminiProfileForStatus?.label ?? null,
        currentJobId,
        captureStatus,
        captureLastSuccessAt,
        captureLastError,
        profileSnapshot: profiles,
      }),
    });
    if (!response.ok) console.error(`Worker status update failed: HTTP ${response.status} ${await response.text()}`);
  } catch (error) {
    console.error(`Worker status update error: ${error instanceof Error ? error.message : String(error)}`);
  }
}

let geminiProfileForStatus: GeminiProfile | null = null;

async function api(pathname: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${WORKER_TOKEN}`);
  headers.set("X-RND-Worker-Id", await workerId());
  if (recoveryToken) headers.set("x-rnd-recovery-token",recoveryToken);
  if(freshToken)headers.set("x-rnd-fresh-token",freshToken);
  if (PILOT_MODE) { headers.set("x-rnd-worker-protocol", RND_WORKER_PROTOCOL_VERSION); headers.set("x-rnd-pilot-policy","independent-qa-review-v1"); }
  return fetch(`${API_BASE}${pathname}`, { ...init, headers, ...(PILOT_MODE ? {redirect:"error" as const} : {}) });
}

let cachedWorkerId: string | null = null;
async function workerId() {
  if (PILOT_MODE) return FRESH_MODE?"rnd-italian-bob-pilot-worker-002":"rnd-italian-bob-pilot-worker-001";
  if (cachedWorkerId) return cachedWorkerId;
  try {
    cachedWorkerId = (await readFile(WORKER_ID_FILE, "utf8")).trim() || null;
  } catch { /* first run */ }
  if (!cachedWorkerId) {
    cachedWorkerId = randomUUID();
    await writeFile(WORKER_ID_FILE, `${cachedWorkerId}\n`, "utf8");
  }
  return cachedWorkerId;
}

async function assertServer() {
  if (PILOT_MODE) {
    const hello = await api("/api/rnd/worker/hello",{signal:AbortSignal.timeout(30000)});
    await verifyRndWorkerHello(hello.clone());
    const proof=await hello.json();
    if (proof.scope!=="isolated"||proof.allowedJobCount!==1||proof.pilotJobId!==PILOT_JOB_ID||proof.pilotMaxAttempts!==1||proof.pilotDatabase!=="dmh_rnd"||proof.pilotQaPolicy!=="independent-qa-review-v1") throw Error("RND_PILOT_SERVER_PROOF_REJECTED");
  } else await verifyRndWorkerHello(await api("/api/rnd/worker/hello"));
  console.log(`Connected to R&D worker API ${API_BASE}; protocol ${RND_WORKER_PROTOCOL_VERSION}.`);
}

async function claim(): Promise<ClaimResponse> {
  console.log("Polling R&D claim endpoint...");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  let response: Response;
  try {
    const headers = new Headers({ "x-rnd-worker-protocol": RND_WORKER_PROTOCOL_VERSION });
    response = await api("/api/rnd/worker/claim", { method: "POST", signal: controller.signal, headers });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error(`Claim failed: HTTP ${response.status} ${await response.text()}`);
  const result = await response.json() as ClaimResponse;
  if (PILOT_MODE && result.job && (result.job.id!==PILOT_JOB_ID||result.job.attemptNumber!==1||result.job.attemptCount!==0||result.job.resumeArtifactId||result.job.sourceAsset.id!=="cmxbzrt8e0000ml02qxnp1qa3"||result.job.sourceAsset.checksum!=="e339c766af6b6c6411d1489c6a6ca12cbce108eea6318d6252e382167bbfe8f5")) throw Error("RND_PILOT_CLAIM_REJECTED");
  if (result.job && !isClaimGeneration(result.job.claimGeneration)) {
    throw new Error("Claim response did not include a valid claim generation.");
  }
  return result;
}

function isClaimGeneration(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const generation = new Date(value);
  return !Number.isNaN(generation.getTime()) && generation.toISOString() === value;
}

async function heartbeat(job: ClaimedJob) {
  const response = await api("/api/rnd/worker/heartbeat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ jobId: job.id, claimGeneration: job.claimGeneration }),
  });
  if (!response.ok) throw new Error(`Heartbeat failed: HTTP ${response.status} ${await response.text()}`);
}

const REPORT_TIMEOUT_MS = 270_000;

async function report(job: ClaimedJob, attemptNumber: number, payload: Record<string, unknown>) {
  const response = await api("/api/rnd/worker/report", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
    body: JSON.stringify({
      jobId: job.id,
      attemptNumber,
      prompt: job.currentPrompt,
      promptRevision: promptRevision(job.currentPrompt ?? ""),
      ...payload,
      claimGeneration: job.claimGeneration,
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Report failed: HTTP ${response.status} ${body}`);
  }
  const result = await response.json();
  console.log(`R&D report response for ${job.id} attempt ${attemptNumber}: ${JSON.stringify(result)}`);
  return result;
}

class LocalHindsightPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalHindsightPersistenceError";
  }
}

function recordOrEmpty(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function retainReportedOutcome(
  job: ClaimedJob,
  attemptNumber: number,
  payload: Record<string, unknown>,
  response: Record<string, unknown>,
) {
  // First pilot records its report in Neon only. Human review must happen before any learning/retention.
  if (PILOT_MODE) { console.log("Pilot outcome retention deferred until human review."); return; }
  const action = stringOrNull(response.action);
  const status = stringOrNull(response.status);
  if (status === "QUEUED" || action === "RETRY_QA_INFRASTRUCTURE") return;

  const attemptId = stringOrNull(response.attemptId);
  if (!attemptId) {
    if (status === "FAILED" || action === "FAILED" || action === "INFRASTRUCTURE_RETRY_LIMIT_REACHED") {
      throw new LocalHindsightPersistenceError("The completed R&D report did not return its attempt ID; local retention is unsafe.");
    }
    return;
  }

  const qa = recordOrEmpty(response.qa);
  const finalVerification = recordOrEmpty(qa.finalVerification);
  const imageIntegrity = recordOrEmpty(qa.imageIntegrity);
  const promptOptimization = recordOrEmpty(qa.promptOptimization);
  const hasPromptOptimization = Object.keys(promptOptimization).length > 0;
  await withLocalHindsightRuntime(async () => {
    const existing = await inspectRndOutcome(job.id, attemptNumber);
    if (existing.status === "found" && (existing.memoryUnitCount ?? 0) > 0) {
      console.log("Local Hindsight already contains job " + job.id + " attempt " + attemptNumber + "; duplicate retention skipped.");
      return;
    }
    if (existing.status !== "not_found" && existing.status !== "found") {
      throw new LocalHindsightPersistenceError("Local Hindsight could not verify the existing outcome before retention (" + existing.status + ").");
    }

    const retention = await retainRndOutcome({
      jobId: job.id,
      attemptId,
      attemptNumber,
      targetKey: job.target.targetKey,
      hairstyleId: job.target.hairstyleId,
      prompt: job.currentPrompt ?? "",
      verdict: action ?? status ?? "FAILED",
      overallScore: numberOrNull(qa.overall),
      identityScore: numberOrNull(qa.identity),
      styleAccuracy: numberOrNull(qa.styleAccuracy),
      rootIntegration: numberOrNull(qa.rootIntegration),
      lightingConsistency: numberOrNull(qa.lightingConsistency),
      hairOnly: stringOrNull(qa.hairOnly),
      artifacts: stringOrNull(qa.artifacts),
      refinement: stringOrNull(finalVerification.refinement) ?? stringOrNull(qa.refinement),
      refinementApplied: response.refinementApplied === true,
      finalVerification: Object.keys(finalVerification).length ? {
        verdict: stringOrNull(finalVerification.verdict),
        overall: numberOrNull(finalVerification.overall),
        identity: numberOrNull(finalVerification.identity),
        styleAccuracy: numberOrNull(finalVerification.styleAccuracy),
        rootIntegration: numberOrNull(finalVerification.rootIntegration),
        lightingConsistency: numberOrNull(finalVerification.lightingConsistency),
        hairOnly: stringOrNull(finalVerification.hairOnly),
        artifacts: stringOrNull(finalVerification.artifacts),
      } : null,
      imageIntegrity: Object.keys(imageIntegrity).length ? {
        canvasMatch: typeof imageIntegrity.canvasMatch === "boolean" ? imageIntegrity.canvasMatch : null,
        faceTexturePreservationPass: typeof imageIntegrity.faceTexturePreservationPass === "boolean" ? imageIntegrity.faceTexturePreservationPass : null,
      } : null,
      failureCode: stringOrNull(payload.errorCode) ?? stringOrNull(response.code),
      failureMessage: stringOrNull(payload.errorMessage),
      promptOptimization: hasPromptOptimization ? {
        provider: stringOrNull(promptOptimization.provider) ?? undefined,
        modelAlias: stringOrNull(promptOptimization.modelAlias) ?? undefined,
        modelSha256: stringOrNull(promptOptimization.modelSha256) ?? undefined,
        sourcePromptHash: stringOrNull(promptOptimization.sourcePromptHash) ?? undefined,
        promptHash: stringOrNull(promptOptimization.promptHash) ?? undefined,
        evidenceIds: Array.isArray(promptOptimization.evidenceIds)
          ? promptOptimization.evidenceIds.filter((item): item is string => typeof item === "string").slice(0, 4)
          : undefined,
        latencyMs: numberOrNull(promptOptimization.latencyMs) ?? undefined,
        promptTokens: numberOrNull(promptOptimization.promptTokens),
        completionTokens: numberOrNull(promptOptimization.completionTokens),
        revisionNote: stringOrNull(promptOptimization.revisionNote) ?? undefined,
      } : null,
    });
    if (retention.status !== "accepted" && retention.status !== "queued") {
      throw new LocalHindsightPersistenceError("Local Hindsight rejected outcome retention (" + retention.status + ").");
    }
    const verified = await inspectRndOutcome(job.id, attemptNumber);
    if (verified.status !== "found" || (verified.memoryUnitCount ?? 0) < 1) {
      throw new LocalHindsightPersistenceError("Local Hindsight did not confirm the persisted outcome document.");
    }
  }, ensureLocalHindsightRuntime, ensureLocalQwenRuntime);
  console.log("Local Hindsight retained and verified job " + job.id + " attempt " + attemptNumber + " in bank draftmyhair-rnd; Hindsight stopped and Qwen runtime restored.");
}
async function reportWithRetry(job: ClaimedJob, attemptNumber: number, payload: Record<string, unknown>) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const result = await report(job, attemptNumber, payload) as Record<string, unknown>;
      try {
        await retainReportedOutcome(job, attemptNumber, payload, result);
      } catch (error) {
        throw new LocalHindsightPersistenceError(error instanceof Error ? error.message : "Local Hindsight persistence failed.");
      }
      return result;
    } catch (error) {
      if (error instanceof LocalHindsightPersistenceError) throw error;
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (/HTTP (?:401|409)\b/i.test(message) || attempt === 3) break;
      const delayMs = attempt === 1 ? 5_000 : 15_000;
      console.error("Report handoff attempt " + attempt + "/3 failed for job " + job.id +
        "; retrying same attempt/artifact in " + delayMs / 1000 + "s: " + message);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError ?? "Report handoff failed."));
}
async function release(job: ClaimedJob) {
  const response = await api("/api/rnd/worker/release", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: job.id, claimGeneration: job.claimGeneration }),
  });
  if (!response.ok) throw new Error(`Release failed: HTTP ${response.status} ${await response.text()}`);
}

function promptRevision(prompt: string) {
  return createHash("sha256").update(prompt, "utf8").digest("hex").slice(0, 16);
}

async function downloadSource(asset: SourceAsset, jobId: string, claimGeneration: string) {
  const query = new URLSearchParams({ assetId: asset.id, jobId, claimGeneration });
  const response = await api(`/api/rnd/worker/source?${query.toString()}`);
  if (!response.ok) throw new Error(`Source download failed: HTTP ${response.status} ${await response.text()}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const actualChecksum = createHash("sha256").update(buffer).digest("hex");
  if (actualChecksum !== asset.checksum) throw new Error(`Source checksum mismatch for ${asset.id}.`);
  const extension = asset.mimeType === "image/jpeg" ? "jpg" : asset.mimeType === "image/webp" ? "webp" : "png";
  const file = path.join(OUTPUT_DIR, `source-${jobId}.${extension}`);
  await writeFile(file, buffer);
  return file;
}

async function uploadArtifact(job: ClaimedJob, attemptNumber: number, filePath: string) {
  const form = new FormData();
  const bytes = await readFile(filePath);
  form.append("jobId", job.id);
  form.append("attemptNumber", String(attemptNumber));
  form.append("claimGeneration", job.claimGeneration);
  const mimeType = filePath.toLowerCase().endsWith(".jpg") || filePath.toLowerCase().endsWith(".jpeg")
    ? "image/jpeg"
    : filePath.toLowerCase().endsWith(".webp")
      ? "image/webp"
      : "image/png";
  form.append("file", new Blob([bytes], { type: mimeType }), path.basename(filePath));
  const response = await api("/api/rnd/worker/artifacts", { method: "POST", body: form });
  if (!response.ok) throw new Error(`Artifact upload failed: HTTP ${response.status} ${await response.text()}`);
  const body = await response.json() as { ok: boolean; asset?: { id: string } };
  if (!body.asset?.id) throw new Error("Artifact upload returned no asset id.");
  return body.asset.id;
}

async function recordSubmission(job: ClaimedJob, phase: "begin" | "submitted" | "quota_blocked") {
  const response = await api("/api/rnd/worker/submission", { method: "POST",
    headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ jobId: job.id, attemptNumber: job.attemptNumber, claimGeneration: job.claimGeneration, phase,
      ...(job.id==="rnd-italian-bob-pilot-20261207-002"?{promptSha:createHash("sha256").update(job.currentPrompt??"").digest("hex"),attachmentSha:job.sourceAsset.checksum}:{}) }),
  });
  if (!response.ok) throw new Error("R&D submission fence rejected: HTTP " + response.status);
}

async function processJob(page: Page, job: ClaimedJob, profile: GeminiProfile): Promise<"CONTINUE" | "ROTATE" | "STOP" | "RECONCILE"> {
  currentJobId = job.id;
  captureStatus = "UNKNOWN";
  const attemptNumber = job.attemptNumber;
  let generationStartedAt: string | null = null;
  let uploadedArtifactId = job.resumeArtifactId;
  let submissionMayHaveStarted = false;
  let sourceDownloaded = false;
  let heartbeatInFlight: Promise<void> | null = null;
  const heartbeatTimer = setInterval(() => {
    if (heartbeatInFlight) return;
    heartbeatInFlight = heartbeat(job)
      .catch((error) => console.error(`Heartbeat error: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => { heartbeatInFlight = null; });
  }, LEASE_HEARTBEAT_MS);

  try {
    if (uploadedArtifactId) {
      if (!job.currentPrompt) throw new Error("Claimed job has no current prompt for resumed local QA.");
      const sourcePath = await downloadSource(job.sourceAsset, job.id, job.claimGeneration);
      const resumedArtifact = await downloadArtifact(job, attemptNumber, uploadedArtifactId);
      await evaluateAndReportLocalQa(job, attemptNumber, uploadedArtifactId, sourcePath, resumedArtifact.filePath, new Date().toISOString());
      return "CONTINUE";
    }
    if (!job.currentPrompt) throw new Error("Claimed job has no current prompt.");
    if (attemptNumber > 1 && job.currentPrompt.includes("# TARGETED REFINEMENT")) {
      const optimizationJob = job as ClaimedJob & { promptOptimization?: (PromptOptimizationMetadata & { promptHash: string; appliedAt: string }) | null };
      const sourcePromptHash = createHash("sha256").update(job.currentPrompt, "utf8").digest("hex");
      if (optimizationJob.promptOptimization?.promptHash !== sourcePromptHash) {
        try {
          const defect = extractTargetedRefinement(job.currentPrompt);
          if (!defect) throw new Error("Current prompt has no extractable targeted QA correction.");
          const outcome = await inspectRndOutcome(job.id, attemptNumber - 1);
          if (outcome.status !== "found" || (outcome.memoryUnitCount ?? 0) < 1) {
            throw new Error("Local Hindsight has not confirmed a completed prior outcome; refusing to optimize without local memory.");
          }
          const hindsight = await recallRndHistoryDetailed([
            "Draft My Hair historical hairstyle R&D evidence.",
            "Hairstyle first:", job.target.hairstyleId ?? "unknown",
            "Observed QA defect:", defect,
            "Retrieve comparable successful and failed refinements, identity preservation, hair-only integrity, root integration, and style accuracy.",
            "Exact target key:", job.target.targetKey,
            "Historical records are contextual references only. Current QA and all protected-region requirements remain authoritative.",
          ].join(" ").slice(0, 2400), {
            targetKey: job.target.targetKey,
            hairstyleId: job.target.hairstyleId,
          });
          if (hindsight.status !== "ok" || hindsight.evidence.length < 1) {
            throw new Error("Local Hindsight returned no target-scoped evidence; refusing an ungrounded optimization.");
          }
          await ensureLocalGemmaRuntime();
          const optimized = await optimizePromptRefinement({
            currentPrompt: job.currentPrompt,
            objective: job.target.hardCoreInstruction?.trim() || job.target.targetKey,
            defect,
            evidence: hindsight.evidence,
          });
          if (optimized.decision !== "APPLY" || !optimized.refinement) {
            throw new Error("Local Gemma did not return a safe, actionable refinement; no Gemini request will be sent.");
          }
          const applyResponse = await api("/api/rnd/worker/apply-refinement", {
            method: "POST",
            headers: { "content-type": "application/json" },
            signal: AbortSignal.timeout(20_000),
            body: JSON.stringify({
              jobId: job.id,
              attemptNumber,
              claimGeneration: job.claimGeneration,
              refinement: optimized.refinement,
              metadata: optimized.metadata,
            }),
          });
          if (!applyResponse.ok) throw new Error("Server rejected the Gemma refinement: HTTP " + applyResponse.status + " " + await applyResponse.text());
          const applied = await applyResponse.json() as {
            ok?: boolean; prompt?: string;
            optimization?: PromptOptimizationMetadata & { promptHash: string; appliedAt: string };
          };
          if (!applied.ok || typeof applied.prompt !== "string" || !applied.optimization ||
              applied.optimization.promptHash !== createHash("sha256").update(applied.prompt, "utf8").digest("hex")) {
            throw new Error("Server did not return a verified, persisted optimized prompt.");
          }
          job.currentPrompt = applied.prompt;
          optimizationJob.promptOptimization = applied.optimization;
          console.log("Job " + job.id + ": Gemma 4 E4B optimized attempt " + attemptNumber +
            "; Hindsight evidence=" + optimized.metadata.evidenceIds.length +
            "; latency=" + optimized.metadata.latencyMs + "ms; promptHash=" + applied.optimization.promptHash.slice(0, 16) + ".");
        } catch (optimizerError) {
          const message = optimizerError instanceof Error ? optimizerError.message : String(optimizerError);
          captureStatus = "FAIL";
          captureLastError = ("Local prompt optimization stopped before Gemini submission: " + message).slice(0, 2000);
          try {
            await release(job);
          } catch (releaseError) {
            captureLastError += (" Release also failed: " + (releaseError instanceof Error ? releaseError.message : String(releaseError))).slice(0, 500);
            return "RECONCILE";
          }
          console.error("Job " + job.id + ": " + captureLastError);
          return "STOP";
        }
      }
    }    const sourcePath = await downloadSource(job.sourceAsset, job.id, job.claimGeneration);
    sourceDownloaded = true;
    generationStartedAt = new Date().toISOString();
    await openGemini(page);
    await assertReady(page);
    if (!Array.isArray(job.priorArtifactChecksums) || !job.priorArtifactChecksums.every(hash => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash))) {
      throw new GeminiConversationError("RND_PRIOR_ARTIFACT_CHECKSUM_UNAVAILABLE: cannot verify a fresh capture for this job.");
    }
    const freshPath = await freshChat(page);
    await selectGemini4Neon(page);
    await openImageGenerationMode(page);
    await uploadReference(page, sourcePath);
    if (!job.currentPrompt) throw new Error("Claimed job has no current prompt.");
    // Entering image mode or attaching a reference can replace the composer.
    await verifyGemini4Neon(page);
    await verifyReferenceAttachment(page, sourcePath);
    await prepareGeminiSubmission(page, freshPath);

    console.log(`Job ${job.id}: submitting attempt ${attemptNumber} using Gemini profile ${profile.id}.`);
    const beforeSend=async()=>{
      // Intent commit ambiguity is treated as consumed; never send on a rejected response.
      await verifyGemini4Neon(page);
      submissionMayHaveStarted=true;
      await recordSubmission(job,"begin");
      await markGenerationStarted(profile.id);
    };
    const freshPilot=job.id==="rnd-italian-bob-pilot-20261207-002";
    if(!freshPilot){
      await markGenerationStarted(profile.id);
      submissionMayHaveStarted = true;
      await recordSubmission(job, "begin");
    }
    const turn = await submitPrompt(page, job.currentPrompt, freshPath, 300_000, () => recordSubmission(job, "submitted"), sourcePath, freshPilot?beforeSend:undefined);
    const outputBasePath = path.join(OUTPUT_DIR, `${job.id}-attempt-${attemptNumber}`);
    let captured: Awaited<ReturnType<typeof captureGeneratedImage>>;
    try {
      // The verified user-turn receipt was already recorded; never repeat the submission marker.
      const image = await waitForGeneratedImage(page, turn);
      captured = await captureGeneratedImage(page, outputBasePath, turn, image);
    } finally {
      await Promise.allSettled([turn.user.dispose(), turn.assistant.dispose()]);
    }
    const duplicate = job.priorArtifactChecksums.includes(captured.checksum);
    console.log("Gemini artifact comparison", { jobId: job.id, attemptNumber, checksum: captured.checksum, duplicate });
    if (duplicate) throw new GeminiConversationError("RND_DUPLICATE_ARTIFACT: capture matches an earlier attempt for this job.");

    try {
      const captureRecord = await writeGeminiCaptureProvenance({
        outputDir: OUTPUT_DIR,
        jobId: job.id,
        attemptNumber,
        targetKey: job.target.targetKey,
        hairstyleId: job.target.hairstyleId,
        promptText: job.currentPrompt,
        sourcePath,
        generatedPath: captured.filePath,
        expectedSourceSha256: job.sourceAsset.checksum,
        expectedGeneratedSha256: captured.checksum,
        generationStartedAt,
        generatedAt: new Date().toISOString(),
      });
      console.log("Gemini Web capture provenance recorded", {
        caseId: captureRecord.provenance.caseId,
        promptCompositionVerified: captureRecord.provenance.promptCompositionVerified,
        exportPromptStatus: captureRecord.provenance.exportPromptStatus ?? "UNVERIFIED",
        attemptNumber,
      });
    } catch (provenanceError) {
      console.error("Gemini image was captured, but its local Kaggle provenance sidecar could not be written; it will not be exportable until reconciled: " +
        (provenanceError instanceof Error ? provenanceError.message : String(provenanceError)));
    }

    captureStatus = "PASS";
    captureLastSuccessAt = new Date().toISOString();
    captureLastError = null;
    const artifactId = await uploadArtifact(job, attemptNumber, captured.filePath);
    uploadedArtifactId = artifactId;

    await evaluateAndReportLocalQa(job, attemptNumber, artifactId, sourcePath, captured.filePath, generationStartedAt);
    console.log(`Job ${job.id}: attempt ${attemptNumber} uploaded and evaluated by local Qwen QA.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Job ${job.id}: ${message}`);

    // An uploaded artifact proves generation completed. Do not relabel it as a generation failure.
    if (uploadedArtifactId) {
      captureStatus = "PASS";
      captureLastError = `Artifact ${uploadedArtifactId} uploaded; report/QA handoff failed: ${message}`.slice(0, 2000);
      console.error(`Job ${job.id}: artifact ${uploadedArtifactId} is retained; stopping for lease recovery/reconciliation.`);
      return "RECONCILE";
    }

    if(job.id==="rnd-italian-bob-pilot-20261207-002"){
      captureStatus="FAIL";
      captureLastError="Fresh pilot stopped; one-shot dispatch is consumed. Operator reconciliation required.";
      return submissionMayHaveStarted?"RECONCILE":"STOP";
    }
    if (error instanceof GeminiProfileExhaustedError) {
      // This error is raised only when the current assistant turn explicitly
      // returns Gemini's quota-rejection text and contains no generated image.
      await markProfileExhausted(profile.id, message);
      try {
        if (submissionMayHaveStarted) {
          await recordSubmission(job, "quota_blocked");
        } else {
          await release(job);
        }
      } catch (quotaReleaseError) {
        captureStatus = "FAIL";
        captureLastError = "Gemini explicitly rejected generation for quota, but the R&D reservation could not be safely requeued. Operator reconciliation is required.";
        console.error(`Job ${job.id}: quota was detected, but safe reservation release failed: ${quotaReleaseError instanceof Error ? quotaReleaseError.message : String(quotaReleaseError)}`);
        return "RECONCILE";
      }
      captureStatus = "UNKNOWN";
      captureLastError = `Gemini quota exhausted for profile ${profile.id}; no image was returned and the R&D attempt was requeued without consuming a generation attempt.`;
      console.log(`Job ${job.id}: explicit Gemini quota rejection recorded; switching profiles without consuming an R&D generation attempt.`);
      return "ROTATE";
    }

    if (submissionMayHaveStarted) {
      captureStatus = "FAIL";
      captureLastError = error instanceof GeminiConversationError
        ? `${message} Gemini submission needs reconciliation before another generation.`
        : "Gemini submission needs reconciliation before another generation.";
      if (classifyProfileError(message) === "EXHAUSTED") await markProfileExhausted(profile.id, message);
      if (classifyProfileError(message) === "RESTRICTED") await markProfileRestricted(profile.id, message);
      return "RECONCILE";
    }

    if (error instanceof GeminiModelSelectionError || error instanceof GeminiConversationError) {
      captureStatus = "FAIL";
      captureLastError = message;
      await release(job).catch(() => console.error("Could not release the unsubmitted R&D claim; its lease will expire."));
      return "STOP";
    }

    if (!sourceDownloaded) {
      captureStatus = "FAIL";
      captureLastError = `Source download failed before generation: ${message}`.slice(0, 2000);
      console.error(`Job ${job.id}: source download failed before generation; releasing the unconsumed attempt.`);
      await release(job).catch((releaseError) => console.error(`Could not release job after source download failure; its lease will expire: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`));
      return "STOP";
    }

    captureStatus = "FAIL";
    captureLastError = message.slice(0, 2000);
    const profileError = classifyProfileError(message);

    // Record local profile state before the network report so report outages do not block rotation.
    if (profileError === "EXHAUSTED") {
      await markProfileExhausted(profile.id, message);
      console.error(`Gemini profile ${profile.id} marked EXHAUSTED; worker will rotate.`);
    } else if (profileError === "RESTRICTED") {
      await markProfileRestricted(profile.id, message);
      console.error(`Gemini profile ${profile.id} marked RESTRICTED; operator review is required.`);
    }

    try {
      await reportWithRetry(job, attemptNumber, {
        submittedAt: generationStartedAt ?? new Date().toISOString(),
        generationStartedAt,
        generationCompletedAt: null,
        errorCode: profileError === "EXHAUSTED" ? "GEMINI_PROFILE_EXHAUSTED" : "WORKER_EXECUTION_ERROR",
        errorMessage: message.slice(0, 2000),
      });
    } catch (reportError) {
      console.error(`Job ${job.id}: failure report could not be delivered; lease recovery may be required: ${reportError instanceof Error ? reportError.message : String(reportError)}`);
      return "STOP";
    }

    if (profileError === "EXHAUSTED") return "ROTATE";
    if (profileError === "RESTRICTED") return "STOP";
  } finally {
    clearInterval(heartbeatTimer);
    if (heartbeatInFlight) await heartbeatInFlight;
    currentJobId = null;
    await reportWorkerStatus().catch(() => undefined);
  }
  return "CONTINUE";
}

async function launchGeminiSession(profile: GeminiProfile) {
  console.log(`Launching Chrome with persistent Gemini profile: ${profile.directory}`);
  console.log(`Chrome executable: ${CHROME_PATH}`);
  console.log("Starting Playwright persistent-context launch (30s diagnostic timeout)...");
  const launchStartedAt = Date.now();
  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(profile.directory, {
      executablePath: CHROME_PATH,
      headless: false,
      acceptDownloads: true,
      viewport: { width: 1440, height: 1000 },
      timeout: 30_000,
      args: [
        "--disable-gpu",
        "--disable-gpu-compositing",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
        "--enable-logging=stderr",
        "--v=1",
      ],
    });
  } catch (error) {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    console.error(`Chrome persistent-context launch failed after ${Date.now() - launchStartedAt}ms:`);
    console.error(message);
    throw error;
  }
  try {
    console.log(`Chrome persistent context launched in ${Date.now() - launchStartedAt}ms.`);
    console.log(`Chrome context currently has ${context.pages().length} page(s).`);
    context.on("close", () => console.error("DIAGNOSTIC: Playwright BrowserContext emitted close."));
    const browser = context.browser();
    browser?.on("disconnected", () => {
      console.error("DIAGNOSTIC: Playwright Browser emitted disconnected. Check the preceding worker lifecycle messages for the close reason.");
    });
    context.on("weberror", (error) => console.error(`DIAGNOSTIC: BrowserContext web error: ${error.error().message}`));
    for (const existingPage of context.pages()) {
      existingPage.on("close", () => console.error("DIAGNOSTIC: Existing Playwright page emitted close."));
      existingPage.on("crash", () => console.error("DIAGNOSTIC: Existing Playwright page crashed."));
      existingPage.on("pageerror", () => console.error("DIAGNOSTIC: Existing Playwright page error."));
    }
    console.log("Creating dedicated worker page...");
    const page = await context.newPage();
    page.on("close", () => console.error("DIAGNOSTIC: Worker Playwright page emitted close."));
    page.on("crash", () => console.error("DIAGNOSTIC: Worker Playwright page crashed."));
    page.on("pageerror", () => console.error("DIAGNOSTIC: Worker Playwright page error."));
    monitorGeminiPage(page);
    console.log(`Worker page ready on Gemini profile ${profile.id}.`);
    return { context, page };
  } catch (error) {
    try {
      await context.close();
    } catch (cleanupError) {
      try {
        console.error(`Browser context cleanup after session setup failure also failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`);
      } catch {
        // Preserve the original session setup error if cleanup logging also fails.
      }
    }
    throw error;
  }
}

async function main() {
  // Direct generation entry points must fail before initializing local services.
  if (process.env.RND_WORKER_MODE && process.env.RND_WORKER_MODE !== "generation")
    throw new Error("Use the worker start entry point for transport mode.");
  // Pilot authorization must precede any browser or model runtime initialization.
  if (PILOT_MODE) await assertServer();
  if (recoveryToken) await reserveRecoveryDispatch(process.env.LOCALAPPDATA, OUTPUT_DIR);
  if(process.env.RND_PILOT_WORKER_ENABLED==="1"&&await workerId()==="rnd-italian-bob-pilot-worker-002")await reserveFreshDispatch(process.env.LOCALAPPDATA,OUTPUT_DIR);
  let statusTimer: ReturnType<typeof setInterval> | null = null;
  let context: BrowserContext | null = null;
  let shutdownRequested = false;
  let localRuntimeSwitchAttempted = false;
  let statusUpdates = Promise.resolve();
  let acknowledgeReconciliation: (() => void) | null = null;
  const onSigint = () => {
    shutdownRequested = true;
    if (acknowledgeReconciliation) {
      acknowledgeReconciliation();
      return;
    }
    console.log("Stopping worker after the current operation; cleanup will run before exit.");
  };
  const updateWorkerStatus = (workerState: "ONLINE" | "STOPPED" = "ONLINE") => {
    const update = statusUpdates.then(() => reportWorkerStatus(workerState));
    statusUpdates = update;
    return update;
  };
  const closeContextSafely = async () => {
    const activeContext = context;
    context = null;
    if (!activeContext) return;
    try {
      console.log("Closing the worker-owned browser context after completion or acknowledged reconciliation.");
      await activeContext.close();
    } catch (error) {
      console.error(`Browser context close failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const stopWorker = async () => {
    if (statusTimer) clearInterval(statusTimer);
    statusTimer = null;
    try {
      await statusUpdates;
    } catch (error) {
      console.error(`Pending worker status update failed during shutdown: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      await reportWorkerStatus("STOPPED");
    } catch (error) {
      console.error(`Worker STOPPED status cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    await closeContextSafely();
    if (localRuntimeSwitchAttempted) {
      try {
        if (PILOT_MODE) { await stopPilotVisionRuntimes(); console.log("Pilot vision runtimes stopped."); }
        else { await ensureLocalQwenRuntime(); console.log("Local R&D shutdown restored Qwen visual QA and stopped the Hindsight/Gemma session."); }
      } catch (error) {
        console.error("Qwen runtime restoration after worker shutdown failed: " + (error instanceof Error ? error.message : String(error)));
        throw error;
      }
    }
  };

  process.on("SIGINT", onSigint);
  try {
    await mkdir(OUTPUT_DIR, { recursive: true });
    console.log(`DMH R&D worker ${await workerId()} starting.`);
    console.log(`API: ${API_BASE}`);
    if (!PILOT_MODE) {
      const hindsightConfig = await initializeLocalHindsight();
      localRuntimeSwitchAttempted = true;
      await ensureLocalHindsightRuntime();
      await verifyLocalHindsight();
      console.log("Local Hindsight verified at 127.0.0.1:8888; bank " + hindsightConfig.bankId + ".");
      await assertServer();
    } else {
      localRuntimeSwitchAttempted = true;
      console.log("Pilot: Hindsight and automatic refinement deferred until human review.");
    }

    let geminiProfile = await selectGeminiProfile();
    geminiProfileForStatus = geminiProfile;
    console.log(`Selected Gemini profile: ${geminiProfile.id} (${geminiProfile.label})`);
    await updateWorkerStatus();
    statusTimer = setInterval(() => void updateWorkerStatus(), STATUS_HEARTBEAT_MS);
    if (shutdownRequested) return;

    let session = await launchGeminiSession(geminiProfile);
    context = session.context;
    let page = session.page;

    while (!shutdownRequested) {
      // Re-evaluate eligibility before leasing a job so profile cooldowns,
      // minimum intervals, hourly caps, and restriction state apply continuously.
      if (!RUN_ONCE) {
        try {
          const eligibleProfile = await selectGeminiProfile();
          if (eligibleProfile.id !== geminiProfile.id) {
            await closeContextSafely();
            geminiProfile = eligibleProfile;
            geminiProfileForStatus = geminiProfile;
            console.log(`Switching to eligible Gemini profile before claiming work: ${geminiProfile.id} (${geminiProfile.label})`);
            await updateWorkerStatus();
            session = await launchGeminiSession(geminiProfile);
            context = session.context;
            page = session.page;
          }
        } catch (error) {
          console.error(`No Gemini profile is currently eligible; no job will be claimed: ${error instanceof Error ? error.message : String(error)}`);
          if (shutdownRequested) break;
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          continue;
        }
      }

      const result = await claim();
      if (!result.job) {
        if (RUN_ONCE) {
          console.log("RND_WORKER_ONCE enabled; no eligible job was claimed, so the worker is exiting without waiting.");
          return;
        }
        console.log("No queued R&D job available; waiting 10s.");
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        continue;
      }
      if (shutdownRequested) {
        await release(result.job).catch((error) => console.error(`Could not release claimed job during shutdown; its lease will expire: ${error instanceof Error ? error.message : String(error)}`));
        break;
      }
      console.log(`Claimed job ${result.job.id} (attempt ${result.job.attemptNumber}).`);
      if (!result.job.resumeArtifactId && page.isClosed()) {
        await closeContextSafely();
        try {
          session = await launchGeminiSession(geminiProfile);
          context = session.context;
          page = session.page;
        } catch (error) {
          await release(result.job).catch((releaseError) => console.error(`Could not release job after browser relaunch failure; its lease will expire: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`));
          throw error;
        }
      }
      const action = await processJob(page, result.job, geminiProfile);
      if (action === "RECONCILE") {
        if (statusTimer) clearInterval(statusTimer);
        statusTimer = null;
        await statusUpdates;
        await reportWorkerStatus("STOPPED");
        console.error("Awaiting operator reconciliation. No further job will be claimed. The browser remains open; close its worker tab or press Ctrl+C after inspecting the uncertain submission. This does not clear its database marker.");
        if (!page.isClosed()) {
          await new Promise<void>(resolve => {
            const finish = () => {
              page.off("close", finish);
              acknowledgeReconciliation = null;
              resolve();
            };
            acknowledgeReconciliation = finish;
            page.once("close", finish);
            if (page.isClosed()) finish();
          });
        }
        return;
      }
      if (action === "STOP") {
        console.error("R&D worker stopped safely after a non-recoverable execution or handoff error. Check the preceding log; no automatic restriction bypass was attempted.");
        return;
      }
      if (action === "ROTATE") {
        if (PILOT_MODE) { console.error("Pilot stops after quota rejection; no automatic rotation or redispatch."); return; }
        await closeContextSafely();
        let rotated = false;
        while (!shutdownRequested) {
          try {
            geminiProfile = await selectGeminiProfile();
            geminiProfileForStatus = geminiProfile;
            console.log(`Rotating to eligible Gemini profile: ${geminiProfile.id} (${geminiProfile.label})`);
            await updateWorkerStatus();
            session = await launchGeminiSession(geminiProfile);
            context = session.context;
            page = session.page;
            rotated = true;
            break;
          } catch (error) {
            console.error(`No alternate Gemini profile is currently eligible: ${error instanceof Error ? error.message : String(error)}`);
            if (shutdownRequested || RUN_ONCE) break;
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          }
        }
        if (!rotated) {
          if (RUN_ONCE) console.error("One-shot worker found no eligible alternate Gemini profile; the quota-blocked job remains safely queued.");
          return;
        }
        // A confirmed quota rejection requeues the same job without consuming
        // an R&D attempt. Even in one-shot mode, continue once with the next
        // eligible profile rather than exiting before automatic failover.
        continue;
      }
      if (RUN_ONCE) {
        console.log("RND_WORKER_ONCE enabled; the one-shot run is finished and will not claim another job.");
        return;
      }
    }
  } finally {
    process.off("SIGINT", onSigint);
    await stopWorker();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});


async function downloadArtifact(job: ClaimedJob, attemptNumber: number, artifactId: string) {
  const query = new URLSearchParams({
    jobId: job.id,
    artifactId,
    attemptNumber: String(attemptNumber),
    claimGeneration: job.claimGeneration,
  });
  const response = await api("/api/rnd/worker/artifacts?" + query.toString());
  if (!response.ok) {
    throw new LocalRndQaError("RND_LOCAL_QA_INFRASTRUCTURE", "Generated artifact retrieval failed with HTTP " + response.status + ".");
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const expectedChecksum = response.headers.get("x-rnd-sha256");
  const actualChecksum = createHash("sha256").update(buffer).digest("hex");
  if (!expectedChecksum || expectedChecksum !== actualChecksum || buffer.length <= 0) {
    throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "Downloaded generated artifact failed its checksum verification.");
  }
  const mimeType = (response.headers.get("content-type") ?? "image/png").split(";")[0].trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "Downloaded generated artifact has an unsupported image type.");
  }
  const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
  await mkdir(OUTPUT_DIR, { recursive: true });
  const filePath = path.join(OUTPUT_DIR, "generated-" + job.id + "-attempt-" + attemptNumber + "." + extension);
  await writeFile(filePath, buffer);
  return { filePath, mimeType };
}

async function evaluateAndReportLocalQa(
  job: ClaimedJob,
  attemptNumber: number,
  artifactId: string,
  sourcePath: string,
  generatedPath: string,
  generationStartedAt: string | null,
) {
  if (!job.currentPrompt) throw new Error("Claimed job has no authoritative prompt for local QA.");
  let evaluation: {
    qa: Awaited<ReturnType<typeof runLocalRndQa>>["qa"];
    finalVerification: Awaited<ReturnType<typeof runLocalRndFinalVerification>>["finalVerification"] | null;
    localQa: {
      verificationMode: "same-model-second-pass" | "independent-smolvlm2";
      primary: Awaited<ReturnType<typeof runLocalRndQa>>["metadata"];
      final: Awaited<ReturnType<typeof runLocalRndFinalVerification>>["metadata"] | null;
    };
  };

  try {
    let sourceBuffer: Buffer;
    let generatedBuffer: Buffer;
    try {
      [sourceBuffer, generatedBuffer] = await Promise.all([readFile(sourcePath), readFile(generatedPath)]);
    } catch {
      throw new LocalRndQaError("RND_LOCAL_QA_INFRASTRUCTURE", "Local QA could not read the original and generated image files.");
    }

    const primary = await runLocalRndQa(sourceBuffer, generatedBuffer, job.currentPrompt, PILOT_MODE ? {ensureQwen:ensurePilotQwenRuntime} : {});
    const firstGatePass =
      primary.qa.verdict === "APPROVE" &&
      primary.qa.overall >= 9.5 &&
      primary.qa.identity >= 9.5 &&
      primary.qa.styleAccuracy >= 9.5 &&
      primary.qa.rootIntegration >= 9.5 &&
      primary.qa.lightingConsistency >= 9.5 &&
      primary.qa.hairOnly === "PASS" &&
      primary.qa.artifacts === "NONE";

    const final = firstGatePass
      ? await runLocalRndFinalVerification(sourceBuffer, generatedBuffer, job.currentPrompt, {independent:PILOT_MODE})
      : null;

    evaluation = {
      qa: primary.qa,
      finalVerification: final?.finalVerification ?? null,
      localQa: {
        verificationMode: PILOT_MODE ? "independent-smolvlm2" : "same-model-second-pass",
        primary: primary.metadata,
        final: final?.metadata ?? null,
      },
    };
  } catch (error) {
    if (!(error instanceof LocalRndQaError)) throw error;
    const timestamp = generationStartedAt ?? new Date().toISOString();
    return reportWithRetry(job, attemptNumber, {
      submittedAt: timestamp,
      generationStartedAt: timestamp,
      generationCompletedAt: new Date().toISOString(),
      artifactId,
      qaError: { code: error.code, message: error.message },
    });
  }

  const timestamp = generationStartedAt ?? new Date().toISOString();
  return reportWithRetry(job, attemptNumber, {
    submittedAt: timestamp,
    generationStartedAt: timestamp,
    generationCompletedAt: new Date().toISOString(),
    artifactId,
    qa: evaluation.qa,
    finalVerification: evaluation.finalVerification,
    localQa: evaluation.localQa,
  });
}
