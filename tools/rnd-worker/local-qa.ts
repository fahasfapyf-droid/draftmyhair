import { createHash } from "node:crypto";
import { createRndQaComparisonSheet } from "../../lib/rnd/qa-image.js";
import {
  parseRndFinalVerificationResult,
  parseRndQaResult,
  RND_FINAL_VERIFICATION_PROMPT,
  RND_FINAL_VERIFICATION_JSON_SCHEMA,
  RND_QA_PROMPT,
  RND_QA_JSON_SCHEMA,
  type RndFinalVerificationResult,
  type RndQaResult,
} from "../../lib/rnd/qa.js";
import { ensureLocalQwenRuntime, ensurePilotIndependentRuntime } from "./local-model-runtime.js";

const QWEN_API = "http://127.0.0.1:65341/v1/chat/completions";
const INDEPENDENT_API = "http://127.0.0.1:65342/v1/chat/completions";
const INDEPENDENT_ALIAS = "SmolVLM2-2.2B-Instruct";
const INDEPENDENT_SHA = "0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58";
const MODEL_ALIAS = "Qwen3VL-8B-Instruct";
const MODEL_SHA256 = "67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2";
const SERVER_SHA256 = "cf71ce63369f729a212b61041ffee09ed110c8ee9ff5cc3ca0bdfb170ace5a52";

export type LocalRndQaMetadata = {
  provider: "local-qwen3-vl" | "local-smolvlm2";
  modelAlias: string;
  modelSha256: string;
  serverSha256: string;
  pass: "PRIMARY" | "FINAL_ADVERSARIAL";
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  sourceSha256: string;
  generatedSha256: string;
  inputSha256: string;
  imageWidth: number;
  imageHeight: number;
};

export class LocalRndQaError extends Error {
  constructor(readonly code: "RND_LOCAL_QA_INFRASTRUCTURE" | "RND_LOCAL_QA_INVALID_RESPONSE", message: string) {
    super(message);
    this.name = "LocalRndQaError";
  }
}

type EvaluationResponse = {
  choices?: Array<{
    finish_reason?: unknown;
    message?: { content?: unknown };
  }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

type LocalQaDependencies = {
  ensureQwen?: () => Promise<void>;
  ensureIndependent?: () => Promise<void>;
  independent?: boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

function tokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

async function evaluate<T>(
  pass: "PRIMARY" | "FINAL_ADVERSARIAL",
  systemPrompt: string,
  sourceBuffer: Buffer,
  generatedBuffer: Buffer,
  authoritativePrompt: string,
  parse: (value: unknown) => T,
  dependencies: LocalQaDependencies,
): Promise<{ result: T; metadata: LocalRndQaMetadata }> {
  if (!authoritativePrompt.trim() || authoritativePrompt.length > 30_000) {
    throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "The authoritative hairstyle prompt is missing or outside its safety bounds.");
  }

  let sheet: Awaited<ReturnType<typeof createRndQaComparisonSheet>>;
  try { sheet = await createRndQaComparisonSheet(sourceBuffer, generatedBuffer); }
  catch { throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "Local QA could not prepare the source/generated comparison image."); }
  const independent = pass === "FINAL_ADVERSARIAL" && dependencies.independent === true;
  const alias = independent ? INDEPENDENT_ALIAS : MODEL_ALIAS;
  const ensureQwen = independent ? dependencies.ensureIndependent ?? ensurePilotIndependentRuntime : dependencies.ensureQwen ?? ensureLocalQwenRuntime;
  try {
    await ensureQwen();
  } catch (error) {
    throw new LocalRndQaError("RND_LOCAL_QA_INFRASTRUCTURE", error instanceof Error ? error.message : "Local Qwen runtime could not start.");
  }

  const prompt = [
    systemPrompt,
    "",
    "AUTHORITATIVE STYLE PROMPT:",
    authoritativePrompt,
    "",
    "IMAGE LAYOUT: SOURCE is the LEFT panel; GENERATED is the RIGHT panel.",
  ].join("\n");
  const fetchImpl = dependencies.fetchImpl ?? globalThis.fetch;
  const now = dependencies.now ?? Date.now;
  const started = now();
  let response: Response;
  try {
    response = await fetchImpl(independent ? INDEPENDENT_API : QWEN_API, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model: alias,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: "data:image/jpeg;base64," + sheet.buffer.toString("base64") } },
          ],
        }],
        temperature: 0,
        seed: 71,
        max_tokens: independent ? 384 : 192,
        stream: false,
        response_format: { type: "json_schema", json_schema: { name: pass === "PRIMARY" ? "rnd_qa" : "rnd_final_verification", strict: true, schema: pass === "PRIMARY" ? RND_QA_JSON_SCHEMA : RND_FINAL_VERIFICATION_JSON_SCHEMA } },
      }),
    });
  } catch (error) {
    throw new LocalRndQaError("RND_LOCAL_QA_INFRASTRUCTURE", error instanceof Error ? error.message : "Local Qwen request failed.");
  }
  if (!response.ok) {
    throw new LocalRndQaError("RND_LOCAL_QA_INFRASTRUCTURE", "Local Qwen returned HTTP " + response.status + ".");
  }

  let payload: EvaluationResponse;
  try { payload = await response.json() as EvaluationResponse; }
  catch { throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "Local Qwen returned invalid response JSON."); }
  const choice = payload.choices?.[0];
  if (!choice || choice.finish_reason === "length" || typeof choice.message?.content !== "string" || !choice.message.content.trim()) {
    throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", "Local Qwen returned an empty or truncated evaluation.");
  }

  let result: T;
  try { result = parse(choice.message.content); }
  catch (error) {
    throw new LocalRndQaError("RND_LOCAL_QA_INVALID_RESPONSE", error instanceof Error ? error.message : "Local Qwen output failed QA schema validation.");
  }

  const metadata: LocalRndQaMetadata = {
    provider: independent ? "local-smolvlm2" : "local-qwen3-vl",
    modelAlias: alias,
    modelSha256: independent ? INDEPENDENT_SHA : MODEL_SHA256,
    serverSha256: SERVER_SHA256,
    pass,
    latencyMs: Math.max(0, now() - started),
    promptTokens: tokenCount(payload.usage?.prompt_tokens),
    completionTokens: tokenCount(payload.usage?.completion_tokens),
    sourceSha256: sheet.sourceSha256,
    generatedSha256: sheet.generatedSha256,
    inputSha256: sheet.sha256,
    imageWidth: sheet.width,
    imageHeight: sheet.height,
  };
  return { result, metadata };
}

export async function runLocalRndQa(
  sourceBuffer: Buffer,
  generatedBuffer: Buffer,
  authoritativePrompt: string,
  dependencies: LocalQaDependencies = {},
): Promise<{ qa: RndQaResult; metadata: LocalRndQaMetadata }> {
  const evaluated = await evaluate("PRIMARY", RND_QA_PROMPT, sourceBuffer, generatedBuffer, authoritativePrompt, parseRndQaResult, dependencies);
  return { qa: evaluated.result, metadata: evaluated.metadata };
}

export async function runLocalRndFinalVerification(
  sourceBuffer: Buffer,
  generatedBuffer: Buffer,
  authoritativePrompt: string,
  dependencies: LocalQaDependencies = {},
): Promise<{ finalVerification: RndFinalVerificationResult; metadata: LocalRndQaMetadata }> {
  const evaluated = await evaluate("FINAL_ADVERSARIAL", RND_FINAL_VERIFICATION_PROMPT, sourceBuffer, generatedBuffer, authoritativePrompt, parseRndFinalVerificationResult, dependencies);
  return { finalVerification: evaluated.result, metadata: evaluated.metadata };
}

export function localQaInputDigest(sourceBuffer: Buffer, generatedBuffer: Buffer) {
  return {
    sourceSha256: createHash("sha256").update(sourceBuffer).digest("hex"),
    generatedSha256: createHash("sha256").update(generatedBuffer).digest("hex"),
  };
}
