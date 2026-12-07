import promptVersionExport from "./data/dmh-promptversion-export.json";
import { MASTER_PROMPT_V3_SINGLE, PROMPT_VERSION_V3_SINGLE } from "../engine/prompts/master-v3-single";

export const PROMPT_EXPORT_SHA256 = "D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA";
export const PROMPT_EXPORT_SOURCE_PATH = "C:\\Users\\IC\\Downloads\\dmh-promptversion-export (1).json";
const PLACEHOLDER = "{{STYLE PROMPT}}";

export type PromptCatalogStyle = { id: string; name: string; promptKey: string; isActive: boolean };
export type PromptCatalogVersion = {
  id: string; hairstyleId: string; version: number; prompt: string; status: string; qaStatus?: string | null;
  hairstyle?: { id?: string; name?: string; promptKey?: string } | null;
};
export type PromptCatalogExport = {
  generatedAt: string; source: string; styles: PromptCatalogStyle[]; promptVersions: PromptCatalogVersion[];
  counts?: { styles: number; promptVersions: number };
};
export type ResolvedRndPromptVersion = {
  promptKey: string; hairstyleId: string; hairstyleName: string; promptVersionId: string;
  version: number; status: "ACTIVE" | "DRAFT"; qaStatus: string | null; prompt: string;
};

export class RndPromptCatalogError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.name = "RndPromptCatalogError"; this.code = code; }
}
const data = promptVersionExport as unknown as PromptCatalogExport;

function validateCatalog(catalog: PromptCatalogExport) {
  if (!catalog || catalog.source !== "production-database" || typeof catalog.generatedAt !== "string" ||
      !Array.isArray(catalog.styles) || !Array.isArray(catalog.promptVersions)) {
    throw new RndPromptCatalogError("RND_PROMPT_EXPORT_INVALID", "Authoritative prompt export structure is invalid.");
  }
  if (catalog.counts && (catalog.counts.styles !== catalog.styles.length || catalog.counts.promptVersions !== catalog.promptVersions.length)) {
    throw new RndPromptCatalogError("RND_PROMPT_EXPORT_COUNT_MISMATCH", "Authoritative prompt export counts do not match its records.");
  }
}

export function resolvePromptVersionFromCatalog(promptKey: string, catalog: PromptCatalogExport = data, explicitVersion?: number): ResolvedRndPromptVersion {
  validateCatalog(catalog);
  if (typeof promptKey !== "string" || !promptKey || promptKey !== promptKey.trim() || promptKey.length > 128) {
    throw new RndPromptCatalogError("RND_PROMPT_KEY_INVALID", "An exact hairstyle prompt key is required.");
  }
  const matches = catalog.styles.filter((style) => style.promptKey === promptKey);
  if (matches.length === 0) throw new RndPromptCatalogError("RND_PROMPT_STYLE_NOT_FOUND", "Hairstyle key is absent from the authoritative export: " + promptKey);
  if (matches.length !== 1) throw new RndPromptCatalogError("RND_PROMPT_STYLE_AMBIGUOUS", "Duplicate hairstyle keys exist in the authoritative export: " + promptKey);
  const style = matches[0];
  if (!style.id || !style.name || style.isActive !== true) {
    throw new RndPromptCatalogError("RND_PROMPT_STYLE_INACTIVE", "Hairstyle metadata is invalid or inactive in the authoritative export.");
  }

  const versions = catalog.promptVersions.filter((item) => item.hairstyleId === style.id);
  for (const item of versions) {
    if (item.status !== "ACTIVE" && item.status !== "DRAFT") {
      throw new RndPromptCatalogError("RND_PROMPT_STATUS_INVALID", "Unsupported prompt status for " + promptKey + ".");
    }
    if ((item.hairstyle?.id && item.hairstyle.id !== style.id) ||
        (item.hairstyle?.promptKey && item.hairstyle.promptKey !== style.promptKey)) {
      throw new RndPromptCatalogError("RND_PROMPT_RELATION_MISMATCH", "Prompt version hairstyle relation does not match the style record.");
    }
  }

  let selected: PromptCatalogVersion;
  if (explicitVersion !== undefined) {
    if (!Number.isInteger(explicitVersion) || explicitVersion < 1) {
      throw new RndPromptCatalogError("RND_PROMPT_VERSION_INVALID", "Explicit prompt version must be a positive integer.");
    }
    const exact = versions.filter((item) => item.version === explicitVersion);
    if (exact.length === 0) throw new RndPromptCatalogError("RND_PROMPT_VERSION_NOT_FOUND", "Requested prompt version is absent for " + promptKey + ".");
    if (exact.length !== 1) throw new RndPromptCatalogError("RND_PROMPT_VERSION_AMBIGUOUS", "Requested prompt version is duplicated for " + promptKey + ".");
    selected = exact[0];
  } else {
    const active = versions.filter((item) => item.status === "ACTIVE");
    const drafts = versions.filter((item) => item.status === "DRAFT");
    if (active.length > 1) throw new RndPromptCatalogError("RND_PROMPT_ACTIVE_VERSION_AMBIGUOUS", "Multiple ACTIVE versions exist for " + promptKey + ".");
    if (active.length === 1) selected = active[0];
    else if (drafts.length === 1) selected = drafts[0];
    else if (drafts.length === 0) throw new RndPromptCatalogError("RND_PROMPT_VERSION_NOT_FOUND", "No prompt version exists for " + promptKey + ".");
    else throw new RndPromptCatalogError("RND_PROMPT_DRAFT_VERSION_AMBIGUOUS", "Multiple DRAFT versions and no ACTIVE version exist for " + promptKey + ".");
  }

  if (!selected.id || !Number.isInteger(selected.version) || selected.version < 1 ||
      typeof selected.prompt !== "string" || selected.prompt.length < 80 || selected.prompt.length > 30000) {
    throw new RndPromptCatalogError("RND_PROMPT_RECORD_INVALID", "Selected prompt version has invalid ID, version, or prompt content.");
  }
  return {
    promptKey: style.promptKey, hairstyleId: style.id, hairstyleName: style.name,
    promptVersionId: selected.id, version: selected.version, status: selected.status as "ACTIVE" | "DRAFT",
    qaStatus: typeof selected.qaStatus === "string" ? selected.qaStatus : null, prompt: selected.prompt,
  };
}

function compile(record: ResolvedRndPromptVersion) {
  const template = MASTER_PROMPT_V3_SINGLE.trim();
  if (template.split(PLACEHOLDER).length - 1 !== 1) {
    throw new RndPromptCatalogError("RND_MASTER_TEMPLATE_INVALID", "MASTER_PROMPT_V3_SINGLE must contain exactly one STYLE PROMPT placeholder.");
  }
  const prompt = template.replace(PLACEHOLDER, record.prompt);
  if (prompt.includes(PLACEHOLDER) || !prompt.includes(record.prompt)) {
    throw new RndPromptCatalogError("RND_PROMPT_COMPILE_FAILED", "Could not compile the authorized master and hairstyle prompt.");
  }
  return prompt;
}

export function buildRndPromptFromExport(promptKey: string, explicitVersion?: number) {
  const record = resolvePromptVersionFromCatalog(promptKey, data, explicitVersion);
  const prompt = compile(record);
  return {
    prompt, record,
    diagnostics: {
      promptSource: "dmh-promptversion-export" as const,
      promptExportSourcePath: PROMPT_EXPORT_SOURCE_PATH,
      promptExportSha256: PROMPT_EXPORT_SHA256,
      promptExportGeneratedAt: data.generatedAt,
      promptKey: record.promptKey,
      hairstyleId: record.hairstyleId,
      hairstyleName: record.hairstyleName,
      promptVersionId: record.promptVersionId,
      promptVersion: record.version,
      promptVersionStatus: record.status,
      promptQaStatus: record.qaStatus,
      masterPromptVersion: PROMPT_VERSION_V3_SINGLE,
      stylePromptLength: record.prompt.length,
      finalPromptLength: prompt.length,
    },
  };
}

export function identifyRndPromptSource(prompt: string) {
  if (typeof prompt !== "string" || !prompt) return null;
  const matches: ReturnType<typeof buildRndPromptFromExport>[] = [];
  for (const style of data.styles) {
    const versions = data.promptVersions
      .filter((item) => item.hairstyleId === style.id)
      .map((item) => item.version);
    for (const version of [...new Set(versions)]) {
      try {
        const built = buildRndPromptFromExport(style.promptKey, version);
        if (built.prompt.trim() === prompt.trim()) matches.push(built);
      } catch {
        // Missing, inactive, or ambiguous export records are not eligible sources.
      }
    }
  }
  return matches.length === 1 ? matches[0] : null;
}
export function getRndPromptCatalogSummary() {
  const activeVersionCount = data.promptVersions.filter((item) => item.status === "ACTIVE").length;
  const draftVersionCount = data.promptVersions.filter((item) => item.status === "DRAFT").length;
  const draftOnlyPromptKeys: string[] = [];
  const missingPromptKeys: string[] = [];
  const inactivePromptKeys: string[] = [];
  const ambiguousPromptKeys: string[] = [];
  for (const style of data.styles) {
    try {
      if (resolvePromptVersionFromCatalog(style.promptKey).status === "DRAFT") draftOnlyPromptKeys.push(style.promptKey);
    } catch (error) {
      const code = error instanceof RndPromptCatalogError ? error.code : "UNKNOWN";
      if (code === "RND_PROMPT_VERSION_NOT_FOUND") missingPromptKeys.push(style.promptKey);
      else if (code === "RND_PROMPT_STYLE_INACTIVE") inactivePromptKeys.push(style.promptKey);
      else ambiguousPromptKeys.push(style.promptKey);
    }
  }
  return {
    source: data.source, generatedAt: data.generatedAt,
    styleCount: data.styles.length, promptVersionCount: data.promptVersions.length,
    activeVersionCount, draftVersionCount, draftOnlyStyleCount: draftOnlyPromptKeys.length,
    missingPromptKeys, inactivePromptKeys, ambiguousPromptKeys,
  };
}