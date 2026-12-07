export type RndQaResult = {
  overall: number;
  identity: number;
  hairOnly: "PASS" | "FAIL";
  styleAccuracy: number;
  rootIntegration: number;
  lightingConsistency: number;
  artifacts: "NONE" | "FOUND";
  verdict: "APPROVE" | "REGENERATE";
  reason: string;
  refinement: string;
};

export type RndFinalVerificationResult = {
  overall: number;
  identity: number;
  hairOnly: "PASS" | "FAIL";
  styleAccuracy: number;
  rootIntegration: number;
  lightingConsistency: number;
  artifacts: "NONE" | "FOUND";
  verdict: "PASS" | "REJECT";
  reason: string;
  refinement: string;
};

export const RND_QA_PROMPT = [
  "You are the primary visual QA evaluator for Draft My Hair.",
  "One comparison image is supplied. SOURCE is the LEFT panel; GENERATED is the RIGHT panel.",
  "Compare GENERATED directly with SOURCE and the AUTHORITATIVE STYLE PROMPT.",
  "Preserve the same person and photograph. Face, skin, expression, ears, neck, head geometry, pose, framing, camera perspective, lighting, exposure, color balance, background and photographic texture must remain unchanged.",
  "Only hair may change, and only when the authoritative prompt requests a hairstyle change. If the prompt explicitly asks to preserve the original hairstyle unchanged, the SOURCE hair is the correct target and unchanged hair is a pass.",
  "Score scale: 0 is completely wrong; 10 is perfect. Use meaningful scores, not placeholders. identity 10 means no perceptible non-hair change; styleAccuracy 10 means every explicit hairstyle requirement is satisfied; rootIntegration 10 means seamless natural scalp/root blending; lightingConsistency 10 means the hair lighting matches the source.",
  "hairOnly must be PASS only when all non-hair regions are preserved. artifacts must be NONE only when no visible image defects are present.",
  "Reason must be a non-empty evidence sentence of at least 12 characters citing visible facts from the comparison. Never return an empty reason or unsupported claims.",
  "Return exactly this JSON shape, with numeric scores from 0 to 10 and no additional keys: {\"overall\":0,\"identity\":0,\"hairOnly\":\"PASS\",\"styleAccuracy\":0,\"rootIntegration\":0,\"lightingConsistency\":0,\"artifacts\":\"NONE\",\"verdict\":\"APPROVE\",\"reason\":\"\",\"refinement\":\"\"}. hairOnly must be PASS or FAIL; artifacts must be NONE or FOUND; verdict must be APPROVE or REGENERATE.",
  "Overall is server-derived: the server calculates the mean of identity, styleAccuracy, rootIntegration and lightingConsistency, rounded to one decimal place.",
  "APPROVE requires overall >= 9.5 and every component score >= 9.5, hairOnly PASS and artifacts NONE. If any criterion is below 9.5 or uncertain, verdict must be REGENERATE.",
  "If regenerating, provide exactly one targeted refinement grounded in an existing authoritative requirement or an observed unwanted characteristic. Never invent a new hairstyle characteristic.",
  "If no safe targeted correction exists, return an empty refinement rather than changing the authoritative hairstyle definition or a protected non-hair region.",
].join("\n");

export const RND_FINAL_VERIFICATION_PROMPT = [
  "You are the final adversarial verification pass for Draft My Hair.",
  "This is a separate second inspection. Do not assume any earlier score, reasoning, or verdict is correct; perform your own inspection from the supplied comparison image and authoritative hairstyle prompt.",
  "One comparison image is supplied. SOURCE is the LEFT panel; GENERATED is the RIGHT panel.",
  "The authoritative style prompt is the only source of truth about whether hair should change. When it requests a new hairstyle, verify that the requested hairstyle is present. When it explicitly requests preservation of the original hairstyle, unchanged hair is correct and must not be penalized.",
  "The face is locked. Any visible or material change to facial identity, skin texture/tone, expression, jawline, ears, neck, head/skull geometry, pose, framing, camera perspective, lighting, exposure, color balance, background, or photographic texture is a rejection.",
  "Only hair may change when the authoritative prompt requests a hair change; otherwise preserve the original hair. For a preservation prompt, a pixel-identical image is the ideal pass. All non-hair regions must remain unchanged.",
  "Judge hairstyle accuracy against the authoritative prompt, not against a creative reinterpretation.",
  "This is an acceptance test, not a creative critique. Be conservative: when a hard requirement is not clearly satisfied, reject.",
  "Score scale: 0 is completely wrong; 10 is perfect. identity 10 means no perceptible non-hair change; 9.5 means only negligible variation; lower scores require visible differences. styleAccuracy 10 means every explicit hairstyle requirement is satisfied; rootIntegration 10 means seamless natural scalp/root blending; lightingConsistency 10 means the hair lighting matches the source. Use the full 0–10 scale meaningfully; never use zero as a placeholder.",
  "Reason must be a non-empty evidence sentence of at least 12 characters citing visible facts from the comparison. Never return an empty reason or unsupported claims.",
  "Return exactly this JSON shape, with numeric scores from 0 to 10 and no additional keys: {\"overall\":0,\"identity\":0,\"hairOnly\":\"PASS\",\"styleAccuracy\":0,\"rootIntegration\":0,\"lightingConsistency\":0,\"artifacts\":\"NONE\",\"verdict\":\"PASS\",\"reason\":\"\",\"refinement\":\"\"}. hairOnly must be PASS or FAIL; artifacts must be NONE or FOUND; verdict must be PASS or REJECT.",
  "Overall is a server-derived score: the server will calculate it as the arithmetic mean of identity, styleAccuracy, rootIntegration, and lightingConsistency, rounded to one decimal place. Do not use overall as an independent judgment.",
  "PASS requires the server-derived overall >= 9.5, identity >= 9.5, styleAccuracy >= 9.5, rootIntegration >= 9.5, lightingConsistency >= 9.5, hairOnly PASS, and artifacts NONE.",
  "If any hard gate fails, verdict must be REJECT.",
  "If rejected, refinement must contain exactly one targeted correction grounded in the authoritative hairstyle requirements or an observed unwanted characteristic. Never propose changes to the face or any protected non-hair region.",
].join("\n");

const QA_KEYS = [
  "overall", "identity", "hairOnly", "styleAccuracy", "rootIntegration",
  "lightingConsistency", "artifacts", "verdict", "reason", "refinement",
] as const;
const FINAL_KEYS = QA_KEYS;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseObject(value: unknown, label: string, expectedKeys: readonly string[]) {
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); }
    catch { throw new Error(label + " returned invalid JSON."); }
  }
  if (!isRecord(parsed) || Object.keys(parsed).sort().join(",") !== [...expectedKeys].sort().join(",")) {
    throw new Error(label + " returned an invalid object shape.");
  }
  return parsed;
}

function calculateOverall(value: Pick<RndQaResult, "identity" | "styleAccuracy" | "rootIntegration" | "lightingConsistency">) {
  return Math.round(((value.identity + value.styleAccuracy + value.rootIntegration + value.lightingConsistency) / 4) * 10) / 10;
}

function validateScores(value: Record<string, unknown>, label: string) {
  for (const key of ["overall", "identity", "styleAccuracy", "rootIntegration", "lightingConsistency"] as const) {
    if (typeof value[key] !== "number" || !Number.isFinite(value[key]) || value[key] < 0 || value[key] > 10) {
      throw new Error(label + " returned an invalid score.");
    }
  }
  if (!["PASS", "FAIL"].includes(String(value.hairOnly)) ||
      !["NONE", "FOUND"].includes(String(value.artifacts)) ||
      typeof value.reason !== "string" || value.reason.trim().length < 12 || value.reason.length > 2000 ||
      typeof value.refinement !== "string" || value.refinement.length > 1200) {
    throw new Error(label + " returned an invalid verdict or text field.");
  }
}

export function parseRndQaResult(input: unknown): RndQaResult {
  const value = parseObject(input, "QA", QA_KEYS);
  validateScores(value, "QA");
  if (!["APPROVE", "REGENERATE"].includes(String(value.verdict))) throw new Error("QA returned an invalid verdict.");
  const result = {
    overall: calculateOverall(value as unknown as RndQaResult),
    identity: value.identity as number,
    hairOnly: value.hairOnly as "PASS" | "FAIL",
    styleAccuracy: value.styleAccuracy as number,
    rootIntegration: value.rootIntegration as number,
    lightingConsistency: value.lightingConsistency as number,
    artifacts: value.artifacts as "NONE" | "FOUND",
    verdict: value.verdict as "APPROVE" | "REGENERATE",
    reason: value.reason as string,
    refinement: value.refinement as string,
  };
  if (result.verdict === "APPROVE" &&
      (result.overall < 9.5 || result.identity < 9.5 || result.styleAccuracy < 9.5 ||
       result.rootIntegration < 9.5 || result.lightingConsistency < 9.5 ||
       result.hairOnly !== "PASS" || result.artifacts !== "NONE")) {
    result.verdict = "REGENERATE";
  }
  return result;
}

export function parseRndFinalVerificationResult(input: unknown): RndFinalVerificationResult {
  const value = parseObject(input, "Final verification", FINAL_KEYS);
  validateScores(value, "Final verification");
  if (!["PASS", "REJECT"].includes(String(value.verdict))) throw new Error("Final verification returned an invalid verdict.");
  const result = {
    overall: calculateOverall(value as unknown as RndFinalVerificationResult),
    identity: value.identity as number,
    hairOnly: value.hairOnly as "PASS" | "FAIL",
    styleAccuracy: value.styleAccuracy as number,
    rootIntegration: value.rootIntegration as number,
    lightingConsistency: value.lightingConsistency as number,
    artifacts: value.artifacts as "NONE" | "FOUND",
    verdict: value.verdict as "PASS" | "REJECT",
    reason: value.reason as string,
    refinement: value.refinement as string,
  };
  if (result.verdict === "PASS" &&
      (result.overall < 9.5 || result.identity < 9.5 || result.styleAccuracy < 9.5 ||
       result.rootIntegration < 9.5 || result.lightingConsistency < 9.5 ||
       result.hairOnly !== "PASS" || result.artifacts !== "NONE")) {
    result.verdict = "REJECT";
  }
  return result;
}

export const RND_QA_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    overall: { type: "number", minimum: 0, maximum: 10 },
    identity: { type: "number", minimum: 0, maximum: 10 },
    hairOnly: { type: "string", enum: ["PASS", "FAIL"] },
    styleAccuracy: { type: "number", minimum: 0, maximum: 10 },
    rootIntegration: { type: "number", minimum: 0, maximum: 10 },
    lightingConsistency: { type: "number", minimum: 0, maximum: 10 },
    artifacts: { type: "string", enum: ["NONE", "FOUND"] },
    verdict: { type: "string", enum: ["APPROVE", "REGENERATE"] },
    reason: { type: "string", minLength: 12, maxLength: 2000 },
    refinement: { type: "string", maxLength: 1200 },
  },
  required: ["overall", "identity", "hairOnly", "styleAccuracy", "rootIntegration", "lightingConsistency", "artifacts", "verdict", "reason", "refinement"],
} as const;

export const RND_FINAL_VERIFICATION_JSON_SCHEMA = {
  ...RND_QA_JSON_SCHEMA,
  properties: {
    ...RND_QA_JSON_SCHEMA.properties,
    verdict: { type: "string", enum: ["PASS", "REJECT"] },
  },
} as const;