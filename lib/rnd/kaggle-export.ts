import { createHash, randomUUID } from "node:crypto";
import { constants, readFileSync } from "node:fs";
import {
  copyFile,
  mkdir,
  lstat,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import {
  buildRndPromptFromExport,
  identifyRndPromptSource,
  PROMPT_EXPORT_SHA256,
  PROMPT_EXPORT_SOURCE_PATH,
} from "./prompt-catalog";
import {
  MASTER_PROMPT_V3_SINGLE,
  PROMPT_VERSION_V3_SINGLE,
} from "../engine/prompts/master-v3-single";

export const KAGGLE_CAPTURE_SCHEMA_VERSION = "dmh.gemini-web-capture.v1";
export const KAGGLE_CASE_SCHEMA_VERSION = "dmh.kaggle-independent-qa.v1";
export const KAGGLE_PROMPT_SOURCE_LABEL =
  "MASTER_PROMPT_V3_SINGLE + dmh-promptversion-export (1).json";
export const KAGGLE_GEMINI_MODEL_LABEL = "Gemini Web (underlying model ID not exposed)";
export const KAGGLE_GEMINI_WEB_OPTION = "4 Neon";
export const KAGGLE_EXECUTION_CHANNEL = "GEMINI_WEB_CHROME";
export const KAGGLE_MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const KAGGLE_MAX_PROMPT_CHARS = 30_000;

const EXPECTED_MASTER_PROMPT_VERSION = "937986cd16c9";
const HEX_SHA256 = /^[a-f0-9]{64}$/i;
const CASE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{1,95}$/;
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export type GeminiCaptureProvenanceInput = {
  outputDir: string;
  jobId: string;
  attemptNumber: number;
  targetKey: string;
  hairstyleId: string | null;
  promptText: string;
  sourcePath: string;
  generatedPath: string;
  expectedSourceSha256?: string;
  expectedGeneratedSha256?: string;
  generationStartedAt: string | null;
  generatedAt?: string;
};

export type GeminiCaptureProvenance = {
  schemaVersion: typeof KAGGLE_CAPTURE_SCHEMA_VERSION;
  caseId: string;
  attemptNumber: number;
  sourceGroup: string;
  sourceImage: string;
  generatedImage: string;
  sourceSha256: string;
  generatedSha256: string;
  sourceImageWidth: number;
  sourceImageHeight: number;
  generatedImageWidth: number;
  generatedImageHeight: number;
  promptText: string;
  promptTextSha256: string;
  masterPromptVersion: string;
  masterPromptSha256: string;
  exportCatalogSha256: string;
  promptSource: string;
  promptKey: string;
  hairstyleId: string | null;
  hairstyleName: string | null;
  exportPromptVersion: number | null;
  exportPromptVersionId: string | null;
  exportPromptStatus: "ACTIVE" | "DRAFT" | null;
  exportPromptQaStatus: string | null;
  promptCompositionVerified: boolean;
  promptRefinementPresent: boolean;
  geminiModelLabel: typeof KAGGLE_GEMINI_MODEL_LABEL;
  geminiWebOption: typeof KAGGLE_GEMINI_WEB_OPTION;
  modelLabelBasis: "underlying model ID not exposed; verified browser option recorded separately";
  executionChannel: typeof KAGGLE_EXECUTION_CHANNEL;
  generationStartedAt: string | null;
  generatedAt: string;
};

export type KaggleDatasetCase = {
  schemaVersion: typeof KAGGLE_CASE_SCHEMA_VERSION;
  caseId: string;
  sourceGroup: string;
  split: "PILOT" | "HOLDOUT";
  sourceImage: string;
  generatedImage: string;
  sourceSha256: string;
  generatedSha256: string;
  sourceImageWidth: number;
  sourceImageHeight: number;
  generatedImageWidth: number;
  generatedImageHeight: number;
  promptText: string;
  promptTextSha256: string;
  masterPromptVersion: string;
  masterPromptSha256: string;
  exportCatalogSha256: string;
  promptSource: string;
  promptKey: string;
  hairstyleId: string;
  hairstyleName: string;
  exportPromptVersion: number;
  exportPromptVersionId: string;
  exportPromptStatus: "ACTIVE" | "DRAFT";
  exportPromptQaStatus: string | null;
  promptCompositionVerified: true;
  promptRefinementPresent: false;
  attemptNumber: 1;
  geminiModelLabel: typeof KAGGLE_GEMINI_MODEL_LABEL;
  geminiWebOption: typeof KAGGLE_GEMINI_WEB_OPTION;
  executionChannel: typeof KAGGLE_EXECUTION_CHANNEL;
  generationStartedAt: string | null;
  generatedAt: string;
};

export type KaggleExportRejection = {
  sidecar: string;
  caseId: string | null;
  reason: string;
};

export type KaggleExportResult = {
  captureRoot: string;
  discoveredSidecars: number;
  eligibleCases: number;
  rejected: KaggleExportRejection[];
  cases: KaggleDatasetCase[];
  outputDir: string | null;
  written: boolean;
};

function sha256(buffer: Buffer | string) {
  return createHash("sha256").update(buffer).digest("hex");
}

function assertIsoDate(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) || !/[zZ]|[+-]\d{2}:\d{2}$/.test(value)) {
    throw new Error(label + " must be a timezone-aware ISO timestamp.");
  }
}

function isInside(root: string, candidate: string) {
  const relative = path.relative(root, candidate);
  return Boolean(relative) && !path.isAbsolute(relative) &&
    relative !== ".." && !relative.startsWith(".." + path.sep);
}

function toPortableRelative(root: string, absolutePath: string) {
  const relative = path.relative(root, absolutePath);
  if (!isInside(root, absolutePath)) {
    throw new Error("Image path resolves outside the local R&D capture directory.");
  }
  return relative.split(path.sep).join("/");
}

async function resolveCaptureImage(root: string, relativePath: unknown, expectedHash: unknown) {
  if (typeof relativePath !== "string" || !relativePath.trim() ||
      path.isAbsolute(relativePath) || relativePath.includes("\0")) {
    throw new Error("Image path must be a non-empty relative path.");
  }
  const rootReal = await realpath(root);
  const resolved = await realpath(path.resolve(rootReal, relativePath));
  if (!isInside(rootReal, resolved)) {
    throw new Error("Image path escapes the local R&D capture directory.");
  }
  const fileStat = await stat(resolved);
  if (!fileStat.isFile() || fileStat.size <= 0 || fileStat.size > KAGGLE_MAX_IMAGE_BYTES) {
    throw new Error("Image file is missing, empty, or exceeds the 15 MiB limit.");
  }
  const extension = path.extname(resolved).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(extension)) {
    throw new Error("Only JPG, PNG, and WebP image files are accepted.");
  }
  const buffer = await readFile(resolved);
  const actualHash = sha256(buffer);
  if (typeof expectedHash !== "string" || !HEX_SHA256.test(expectedHash) ||
      actualHash !== expectedHash.toLowerCase()) {
    throw new Error("Image SHA-256 does not match its capture sidecar.");
  }
  const metadata = await sharp(buffer, { failOn: "error" }).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error("Image dimensions could not be verified.");
  }
  return {
    absolutePath: resolved,
    relativePath: toPortableRelative(rootReal, resolved),
    extension,
    sha256: actualHash,
    width: metadata.width,
    height: metadata.height,
  };
}

export function verifyKagglePromptSources() {
  if (PROMPT_VERSION_V3_SINGLE !== EXPECTED_MASTER_PROMPT_VERSION) {
    throw new Error("MASTER_PROMPT_V3_SINGLE version changed; review the Kaggle notebook contract before exporting.");
  }
  const canonicalPath = PROMPT_EXPORT_SOURCE_PATH;
  const bundledPath = fileURLToPath(new URL("./data/dmh-promptversion-export.json", import.meta.url));
  const canonicalBytes = readFileSync(canonicalPath);
  const bundledBytes = readFileSync(bundledPath);
  const canonicalHash = sha256(canonicalBytes).toUpperCase();
  const bundledHash = sha256(bundledBytes).toUpperCase();
  if (canonicalHash !== PROMPT_EXPORT_SHA256 ||
      bundledHash !== PROMPT_EXPORT_SHA256 ||
      canonicalHash !== bundledHash) {
    throw new Error("Downloads prompt export and bundled prompt catalog are not byte-identical to the approved SHA-256.");
  }
  return {
    masterPromptVersion: PROMPT_VERSION_V3_SINGLE,
    masterPromptSha256: sha256(MASTER_PROMPT_V3_SINGLE.trim()),
    exportCatalogSha256: canonicalHash,
    canonicalExportPath: canonicalPath,
    bundledExportPath: bundledPath,
  };
}


export async function writeGeminiCaptureProvenance(
  input: GeminiCaptureProvenanceInput,
): Promise<{ sidecarPath: string; provenance: GeminiCaptureProvenance }> {
  const sourceIdentity = verifyKagglePromptSources();
  if (!Number.isInteger(input.attemptNumber) || input.attemptNumber < 1 ||
      !input.jobId.trim() || !input.targetKey.trim() ||
      !input.promptText.trim() || input.promptText.length > KAGGLE_MAX_PROMPT_CHARS) {
    throw new Error("Gemini capture provenance input is incomplete or outside its safety bounds.");
  }

  const root = await realpath(input.outputDir);
  const source = await resolveCaptureImage(root, path.relative(root, await realpath(input.sourcePath)), input.expectedSourceSha256 ??
    sha256(await readFile(input.sourcePath)));
  const generated = await resolveCaptureImage(root, path.relative(root, await realpath(input.generatedPath)), input.expectedGeneratedSha256 ??
    sha256(await readFile(input.generatedPath)));

  const identified = identifyRndPromptSource(input.promptText);
  const diagnostics = identified?.diagnostics;
  const promptRefinementPresent = input.promptText.includes("# TARGETED REFINEMENT");
  const promptCompositionVerified = Boolean(
    input.attemptNumber === 1 &&
    identified?.prompt === input.promptText &&
    diagnostics?.promptKey === input.targetKey &&
    diagnostics?.hairstyleId === input.hairstyleId &&
    diagnostics?.masterPromptVersion === sourceIdentity.masterPromptVersion &&
    diagnostics?.promptExportSha256 === sourceIdentity.exportCatalogSha256 &&
    !promptRefinementPresent
  );
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  assertIsoDate(generatedAt, "generatedAt");
  if (input.generationStartedAt !== null) assertIsoDate(input.generationStartedAt, "generationStartedAt");

  const caseId = "DMH-" + sha256(input.jobId + ":" + input.attemptNumber).slice(0, 16).toUpperCase();
  const provenance: GeminiCaptureProvenance = {
    schemaVersion: KAGGLE_CAPTURE_SCHEMA_VERSION,
    caseId,
    attemptNumber: input.attemptNumber,
    sourceGroup: source.sha256,
    sourceImage: source.relativePath,
    generatedImage: generated.relativePath,
    sourceSha256: source.sha256,
    generatedSha256: generated.sha256,
    sourceImageWidth: source.width,
    sourceImageHeight: source.height,
    generatedImageWidth: generated.width,
    generatedImageHeight: generated.height,
    promptText: input.promptText,
    promptTextSha256: sha256(input.promptText),
    masterPromptVersion: sourceIdentity.masterPromptVersion,
    masterPromptSha256: sourceIdentity.masterPromptSha256,
    exportCatalogSha256: sourceIdentity.exportCatalogSha256,
    promptSource: promptCompositionVerified ? KAGGLE_PROMPT_SOURCE_LABEL : "UNVERIFIED",
    promptKey: diagnostics?.promptKey ?? input.targetKey,
    hairstyleId: diagnostics?.hairstyleId ?? input.hairstyleId,
    hairstyleName: diagnostics?.hairstyleName ?? null,
    exportPromptVersion: diagnostics?.promptVersion ?? null,
    exportPromptVersionId: diagnostics?.promptVersionId ?? null,
    exportPromptStatus: diagnostics?.promptVersionStatus ?? null,
    exportPromptQaStatus: diagnostics?.promptQaStatus ?? null,
    promptCompositionVerified,
    promptRefinementPresent,
    geminiModelLabel: KAGGLE_GEMINI_MODEL_LABEL,
    geminiWebOption: KAGGLE_GEMINI_WEB_OPTION,
    modelLabelBasis: "underlying model ID not exposed; verified browser option recorded separately",
    executionChannel: KAGGLE_EXECUTION_CHANNEL,
    generationStartedAt: input.generationStartedAt,
    generatedAt,
  };

  const metadataDir = path.join(root, "capture-metadata");
  await mkdir(metadataDir, { recursive: true });
  const sidecarPath = path.join(metadataDir, caseId + ".json");
  await writeFile(sidecarPath, JSON.stringify(provenance, null, 2) + "\n", {
    encoding: "utf8",
    flag: "wx",
  });
  return { sidecarPath, provenance };
}

function validateSidecarShape(value: unknown): asserts value is GeminiCaptureProvenance {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Capture sidecar must contain a JSON object.");
  }
  const row = value as Record<string, unknown>;
  if (row.schemaVersion !== KAGGLE_CAPTURE_SCHEMA_VERSION ||
      typeof row.caseId !== "string" || !CASE_ID.test(row.caseId) ||
      !Number.isInteger(row.attemptNumber) ||
      typeof row.sourceGroup !== "string" || !row.sourceGroup.trim() ||
      typeof row.promptText !== "string" || !row.promptText.trim() ||
      typeof row.promptTextSha256 !== "string" ||
      typeof row.promptKey !== "string" || !row.promptKey.trim() ||
      typeof row.hairstyleId !== "string" || !row.hairstyleId.trim() ||
      typeof row.exportPromptVersion !== "number" ||
      typeof row.exportPromptVersionId !== "string" ||
      (row.exportPromptStatus !== "ACTIVE" && row.exportPromptStatus !== "DRAFT") ||
      typeof row.promptCompositionVerified !== "boolean" ||
      typeof row.promptRefinementPresent !== "boolean" ||
      typeof row.masterPromptVersion !== "string" ||
      typeof row.masterPromptSha256 !== "string" ||
      typeof row.exportCatalogSha256 !== "string" ||
      typeof row.promptSource !== "string" ||
      typeof row.geminiModelLabel !== "string" ||
      typeof row.geminiWebOption !== "string" ||
      typeof row.executionChannel !== "string" ||
      typeof row.generatedAt !== "string") {
    throw new Error("Capture sidecar is missing required provenance fields.");
  }
}

async function validateSidecar(
  captureRoot: string,
  sidecarName: string,
  split: "PILOT" | "HOLDOUT",
): Promise<{ record: KaggleDatasetCase; sourcePath: string; generatedPath: string }> {
  const sidecarPath = await realpath(path.join(captureRoot, "capture-metadata", sidecarName));
  if (!isInside(captureRoot, sidecarPath)) {
    throw new Error("Capture sidecar resolves outside the local R&D capture directory.");
  }
  const raw = await readFile(sidecarPath, "utf8");
  const value: unknown = JSON.parse(raw);
  validateSidecarShape(value);
  const row = value as GeminiCaptureProvenance;
  if (row.hairstyleId === null || row.exportPromptVersion === null ||
      row.exportPromptVersionId === null || row.exportPromptStatus === null) {
    throw new Error("Capture sidecar has no exact hairstyle ID and selected export prompt version.");
  }

  if (row.attemptNumber !== 1) throw new Error("Only first-attempt base prompts are eligible for this benchmark.");
  if (!row.promptCompositionVerified || row.promptRefinementPresent) {
    throw new Error("Prompt is not an exact, unrefined MASTER_PROMPT_V3_SINGLE + export-catalog composition.");
  }
  if (row.promptSource !== KAGGLE_PROMPT_SOURCE_LABEL ||
      row.masterPromptVersion !== PROMPT_VERSION_V3_SINGLE ||
      row.exportCatalogSha256 !== PROMPT_EXPORT_SHA256 ||
      row.geminiModelLabel !== KAGGLE_GEMINI_MODEL_LABEL ||
      row.geminiWebOption !== KAGGLE_GEMINI_WEB_OPTION ||
      row.executionChannel !== KAGGLE_EXECUTION_CHANNEL) {
    throw new Error("Capture provenance does not match the approved Gemini Web and prompt-source contract.");
  }
  if (row.promptText.length > KAGGLE_MAX_PROMPT_CHARS ||
      sha256(row.promptText) !== row.promptTextSha256.toLowerCase()) {
    throw new Error("Composed prompt text is too long or its SHA-256 is invalid.");
  }
  if (!HEX_SHA256.test(row.masterPromptSha256) ||
      row.masterPromptSha256.toLowerCase() !== sha256(MASTER_PROMPT_V3_SINGLE.trim()) ||
      !HEX_SHA256.test(row.exportCatalogSha256)) {
    throw new Error("Master prompt or export-catalog fingerprint is invalid.");
  }
  assertIsoDate(row.generatedAt, "generatedAt");
  if (row.generationStartedAt !== null) assertIsoDate(row.generationStartedAt, "generationStartedAt");

  const compiled = buildRndPromptFromExport(row.promptKey, row.exportPromptVersion);
  if (compiled.prompt !== row.promptText ||
      compiled.diagnostics.masterPromptVersion !== row.masterPromptVersion ||
      compiled.diagnostics.promptExportSha256 !== row.exportCatalogSha256 ||
      compiled.diagnostics.hairstyleId !== row.hairstyleId ||
      compiled.diagnostics.promptVersionId !== row.exportPromptVersionId ||
      compiled.diagnostics.promptVersionStatus !== row.exportPromptStatus ||
      compiled.diagnostics.hairstyleName !== row.hairstyleName) {
    throw new Error("The prompt no longer recompiles byte-for-byte from the recorded authoritative sources.");
  }

  const source = await resolveCaptureImage(captureRoot, row.sourceImage, row.sourceSha256);
  const generated = await resolveCaptureImage(captureRoot, row.generatedImage, row.generatedSha256);
  if (source.absolutePath === generated.absolutePath) {
    throw new Error("Source and generated image paths must be distinct.");
  }
  if (row.sourceGroup !== row.sourceSha256) {
    throw new Error("sourceGroup must equal the exact source-image checksum for leakage-safe grouping.");
  }

  const record: KaggleDatasetCase = {
    schemaVersion: KAGGLE_CASE_SCHEMA_VERSION,
    caseId: row.caseId,
    sourceGroup: row.sourceGroup,
    split,
    sourceImage: "images/" + row.caseId + "-source" + source.extension,
    generatedImage: "images/" + row.caseId + "-generated" + generated.extension,
    sourceSha256: source.sha256,
    generatedSha256: generated.sha256,
    sourceImageWidth: source.width,
    sourceImageHeight: source.height,
    generatedImageWidth: generated.width,
    generatedImageHeight: generated.height,
    promptText: row.promptText,
    promptTextSha256: row.promptTextSha256.toLowerCase(),
    masterPromptVersion: row.masterPromptVersion,
    masterPromptSha256: row.masterPromptSha256.toLowerCase(),
    exportCatalogSha256: row.exportCatalogSha256.toUpperCase(),
    promptSource: row.promptSource,
    promptKey: row.promptKey,
    hairstyleId: row.hairstyleId,
    hairstyleName: row.hairstyleName ?? "",
    exportPromptVersion: row.exportPromptVersion,
    exportPromptVersionId: row.exportPromptVersionId,
    exportPromptStatus: row.exportPromptStatus,
    exportPromptQaStatus: row.exportPromptQaStatus,
    promptCompositionVerified: true,
    promptRefinementPresent: false,
    attemptNumber: 1,
    geminiModelLabel: row.geminiModelLabel,
    geminiWebOption: row.geminiWebOption,
    executionChannel: row.executionChannel,
    generationStartedAt: row.generationStartedAt,
    generatedAt: row.generatedAt,
  };

  return {
    record,
    sourcePath: source.absolutePath,
    generatedPath: generated.absolutePath,
  };
}

export async function exportKaggleGeminiCases(input: {
  captureRoot: string;
  split: "PILOT" | "HOLDOUT";
  limit?: number;
  outputDir?: string;
  write?: boolean;
}): Promise<KaggleExportResult> {
  verifyKagglePromptSources();
  if (input.split !== "PILOT" && input.split !== "HOLDOUT") {
    throw new Error("split must be PILOT or HOLDOUT.");
  }
  const limit = input.limit ?? 4;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    throw new Error("limit must be an integer between 1 and 1000.");
  }

  const captureRoot = await realpath(input.captureRoot);
  const metadataDir = path.join(captureRoot, "capture-metadata");
  let names: string[];
  try {
    names = (await readdir(metadataDir))
      .filter((name) => name.toLowerCase().endsWith(".json"))
      .sort((a, b) => a.localeCompare(b));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return {
        captureRoot,
        discoveredSidecars: 0,
        eligibleCases: 0,
        rejected: [],
        cases: [],
        outputDir: null,
        written: false,
      };
    }
    throw error;
  }

  const rejected: KaggleExportRejection[] = [];
  const accepted: Array<{ record: KaggleDatasetCase; sourcePath: string; generatedPath: string }> = [];
  const seenCaseIds = new Set<string>();

  for (const name of names) {
    let caseId: string | null = null;
    try {
      const raw = JSON.parse(await readFile(path.join(metadataDir, name), "utf8")) as Record<string, unknown>;
      caseId = typeof raw.caseId === "string" ? raw.caseId : null;
      const validated = await validateSidecar(captureRoot, name, input.split);
      if (seenCaseIds.has(validated.record.caseId)) {
        throw new Error("Duplicate caseId found in capture sidecars.");
      }
      seenCaseIds.add(validated.record.caseId);
      accepted.push(validated);
    } catch (error) {
      rejected.push({
        sidecar: name,
        caseId,
        reason: (error instanceof Error ? error.message : String(error)).slice(0, 500),
      });
    }
  }

  accepted.sort((left, right) =>
    left.record.generatedAt.localeCompare(right.record.generatedAt) ||
    left.record.caseId.localeCompare(right.record.caseId));
  const selected = accepted.slice(0, limit);
  if (input.write && selected.length === 0) {
    throw new Error("No eligible Gemini Web captures are available; no Kaggle dataset was written.");
  }
  if (input.write && !input.outputDir) {
    throw new Error("outputDir is required when write=true.");
  }

  let outputDir: string | null = null;
  if (input.write) {
    outputDir = path.resolve(input.outputDir!);
    try {
      await lstat(outputDir);
      throw new Error("Output directory already exists; refusing to overwrite it.");
    } catch (error) {
      if (error instanceof Error && error.message.includes("already exists")) throw error;
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
    }
    const parent = path.dirname(outputDir);
    await mkdir(parent, { recursive: true });
    const staging = outputDir + ".staging-" + randomUUID();
    try {
      await mkdir(staging, { recursive: false });
      await mkdir(path.join(staging, "images"), { recursive: false });
      for (const item of selected) {
        await copyFile(
          item.sourcePath,
          path.join(staging, item.record.sourceImage),
          constants.COPYFILE_EXCL,
        );
        await copyFile(
          item.generatedPath,
          path.join(staging, item.record.generatedImage),
          constants.COPYFILE_EXCL,
        );
      }
      const jsonl = selected.map((item) => JSON.stringify(item.record)).join("\n") + "\n";
      await writeFile(path.join(staging, "cases.jsonl"), jsonl, { encoding: "utf8", flag: "wx" });
      const summary = {
        schemaVersion: "dmh.kaggle-export-summary.v1",
        createdAt: new Date().toISOString(),
        split: input.split,
        requestedLimit: limit,
        discoveredSidecars: names.length,
        eligibleCases: selected.length,
        rejected,
        promptSource: KAGGLE_PROMPT_SOURCE_LABEL,
        masterPromptVersion: PROMPT_VERSION_V3_SINGLE,
        masterPromptSha256: sha256(MASTER_PROMPT_V3_SINGLE.trim()),
        exportCatalogSha256: PROMPT_EXPORT_SHA256,
        geminiModelLabel: KAGGLE_GEMINI_MODEL_LABEL,
        geminiWebOption: KAGGLE_GEMINI_WEB_OPTION,
        executionChannel: KAGGLE_EXECUTION_CHANNEL,
        humanLabelsIncluded: false,
        kaggleUploadPerformed: false,
        productionPromotionAuthorized: false,
      };
      await writeFile(path.join(staging, "export-summary.json"), JSON.stringify(summary, null, 2) + "\n", {
        encoding: "utf8",
        flag: "wx",
      });
      await rename(staging, outputDir);
    } catch (error) {
      await rm(staging, { recursive: true, force: true });
      throw error;
    }
  }

  return {
    captureRoot,
    discoveredSidecars: names.length,
    eligibleCases: selected.length,
    rejected,
    cases: selected.map((item) => item.record),
    outputDir,
    written: Boolean(input.write),
  };
}
