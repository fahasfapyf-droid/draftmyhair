import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  buildRndPromptFromExport,
  getRndPromptCatalogSummary,
  PROMPT_EXPORT_SHA256,
  resolvePromptVersionFromCatalog,
  identifyRndPromptSource,
  type PromptCatalogExport,
} from "../lib/rnd/prompt-catalog";
import { MASTER_PROMPT_V3_SINGLE, PROMPT_VERSION_V3_SINGLE } from "../lib/engine/prompts/master-v3-single";
import { generateAutonomousPrompt } from "../lib/rnd/autonomous-prompt";
import { buildRndPrompt } from "../lib/rnd/prompt";

const raw = readFileSync(new URL("../lib/rnd/data/dmh-promptversion-export.json", import.meta.url));
assert.equal(createHash("sha256").update(raw).digest("hex").toUpperCase(), PROMPT_EXPORT_SHA256);

const summary = getRndPromptCatalogSummary();
assert.equal(summary.source, "production-database");
assert.equal(summary.styleCount, 162);
assert.equal(summary.promptVersionCount, 162);
assert.equal(summary.activeVersionCount, 12);
assert.equal(summary.draftVersionCount, 150);
assert.equal(summary.draftOnlyStyleCount, 149);
assert.equal(summary.missingPromptKeys.length, 0);
assert.equal(summary.inactivePromptKeys.length, 1);
assert.equal(summary.ambiguousPromptKeys.length, 0);

const active = resolvePromptVersionFromCatalog("italian-bob");
assert.equal(active.status, "ACTIVE");
assert.equal(active.version, 1);
const draftOnly = resolvePromptVersionFromCatalog("0-0-mm-buzz-cut-zero-guard");
assert.equal(draftOnly.status, "DRAFT");
assert.equal(draftOnly.version, 1);
const activeV2 = resolvePromptVersionFromCatalog("pixie-side-fringe");
assert.equal(activeV2.status, "ACTIVE");
assert.equal(activeV2.version, 2);
assert.equal(resolvePromptVersionFromCatalog("pixie-side-fringe", undefined, 1).status, "DRAFT");
const oldDraftPrompt = buildRndPromptFromExport("pixie-side-fringe", 1).prompt;
const identifiedDraft = identifyRndPromptSource(oldDraftPrompt);
assert.equal(identifiedDraft?.diagnostics.promptVersion, 1);
assert.equal(identifiedDraft?.diagnostics.promptVersionStatus, "DRAFT");

const built = buildRndPromptFromExport("italian-bob");
assert.equal(built.diagnostics.masterPromptVersion, PROMPT_VERSION_V3_SINGLE);
assert.equal(built.prompt, MASTER_PROMPT_V3_SINGLE.trim().replace("{{STYLE PROMPT}}", active.prompt));
assert.ok(built.prompt.includes(active.prompt));
assert.ok(!built.prompt.includes("{{STYLE PROMPT}}"));
assert.equal(built.diagnostics.promptVersionStatus, "ACTIVE");
assert.equal(built.diagnostics.promptExportSha256, PROMPT_EXPORT_SHA256);

function fixture(overrides: Partial<PromptCatalogExport> = {}): PromptCatalogExport {
  const style = { id: "style-1", name: "Fixture Bob", promptKey: "fixture-bob", isActive: true };
  const version = {
    id: "version-1", hairstyleId: "style-1", version: 1,
    prompt: "A sufficiently long fixture hairstyle prompt. " + "Keep the requested geometry precise. ".repeat(3),
    status: "DRAFT", qaStatus: "DRAFT",
    hairstyle: { id: "style-1", name: "Fixture Bob", promptKey: "fixture-bob" },
  };
  return {
    source: "production-database",
    generatedAt: "2026-11-23T11:59:38.013Z",
    counts: { styles: 1, promptVersions: 1 },
    styles: [style],
    promptVersions: [version],
    ...overrides,
  };
}
function expectCode(fn: () => unknown, code: string) {
  assert.throws(fn, (error: unknown) =>
    Boolean(error && typeof error === "object" && "code" in error && (error as { code: string }).code === code));
}

assert.equal(resolvePromptVersionFromCatalog("fixture-bob", fixture()).status, "DRAFT");
expectCode(() => resolvePromptVersionFromCatalog("missing", fixture()), "RND_PROMPT_STYLE_NOT_FOUND");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  styles: [
    { id: "style-1", name: "Fixture Bob", promptKey: "fixture-bob", isActive: true },
    { id: "style-2", name: "Duplicate Bob", promptKey: "fixture-bob", isActive: true },
  ],
  counts: { styles: 2, promptVersions: 1 },
})), "RND_PROMPT_STYLE_AMBIGUOUS");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  promptVersions: [], counts: { styles: 1, promptVersions: 0 },
})), "RND_PROMPT_VERSION_NOT_FOUND");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  promptVersions: [
    { ...fixture().promptVersions[0], id: "a", status: "ACTIVE" },
    { ...fixture().promptVersions[0], id: "b", version: 2, status: "ACTIVE" },
  ],
  counts: { styles: 1, promptVersions: 2 },
})), "RND_PROMPT_ACTIVE_VERSION_AMBIGUOUS");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  promptVersions: [
    { ...fixture().promptVersions[0], id: "a" },
    { ...fixture().promptVersions[0], id: "b", version: 2 },
  ],
  counts: { styles: 1, promptVersions: 2 },
})), "RND_PROMPT_DRAFT_VERSION_AMBIGUOUS");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  promptVersions: [{ ...fixture().promptVersions[0], status: "RETIRED" }],
})), "RND_PROMPT_STATUS_INVALID");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  styles: [{ id: "style-1", name: "Fixture Bob", promptKey: "fixture-bob", isActive: false }],
})), "RND_PROMPT_STYLE_INACTIVE");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  promptVersions: [{ ...fixture().promptVersions[0], prompt: "too short" }],
})), "RND_PROMPT_RECORD_INVALID");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture(), 99), "RND_PROMPT_VERSION_NOT_FOUND");
expectCode(() => resolvePromptVersionFromCatalog("fixture-bob", fixture({
  counts: { styles: 9, promptVersions: 1 },
})), "RND_PROMPT_EXPORT_COUNT_MISMATCH");


async function runIntegrationTests() {
const savedEnv = {
  promptVersion: process.env.PROMPT_VERSION,
  plannerUrl: process.env.RND_PLANNER_URL,
  googleProject: process.env.GOOGLE_CLOUD_PROJECT_ID,
  googleLocation: process.env.GOOGLE_CLOUD_LOCATION,
  googleCredentials: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
};
try {
  process.env.PROMPT_VERSION = "v1";
  delete process.env.RND_PLANNER_URL;
  delete process.env.GOOGLE_CLOUD_PROJECT_ID;
  delete process.env.GOOGLE_CLOUD_LOCATION;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;

  const generated = await generateAutonomousPrompt("Italian Bob", { targetKey: "italian-bob" });
  assert.equal(generated.prompt, built.prompt);
  assert.equal(generated.diagnostics.model, "none");
  assert.equal(generated.diagnostics.masterPromptVersion, PROMPT_VERSION_V3_SINGLE);
  assert.equal(generated.diagnostics.promptVersionStatus, "ACTIVE");
  assert.equal(generated.diagnostics.planning.plannerStatus, "DISABLED");

  const rndBase = await buildRndPrompt({ promptKey: "italian-bob" });
  assert.equal(rndBase.prompt, built.prompt);
  const refined = await buildRndPrompt({
    prompt: rndBase.prompt,
    refinement: "Maintain the existing compact perimeter and preserve every passing geometry requirement.",
  });
  assert.equal("refinementApplied" in refined.diagnostics && refined.diagnostics.refinementApplied, true);
  const draftRefined = await buildRndPrompt({ prompt: oldDraftPrompt, refinement: "Maintain the existing compact perimeter and preserve every passing geometry requirement." });
  assert.equal(draftRefined.diagnostics.promptVersion, 1);
  assert.equal(draftRefined.diagnostics.promptVersionStatus, "DRAFT");
  await assert.rejects(
    buildRndPrompt({ prompt: "Legacy generated prompt not present in the export.", refinement: "Keep the perimeter stable." }),
    /RND_PROMPT_SOURCE_NOT_AUTHORIZED/,
  );

  const autonomousSource = readFileSync(new URL("../lib/rnd/autonomous-prompt.ts", import.meta.url), "utf8");
  assert.ok(!autonomousSource.includes("GoogleGenAI"));
  assert.ok(!autonomousSource.includes("@google/genai"));
  assert.ok(!autonomousSource.includes("generateContent"));
  assert.ok(!autonomousSource.includes("gemini-2.5"));
  assert.ok(!autonomousSource.includes("master-v2"));
  assert.ok(!autonomousSource.includes('from "@/lib/engine/prompts/master"'));
  assert.match(autonomousSource, /master-v3-single/);
  const rndPromptSource = readFileSync(new URL("../lib/rnd/prompt.ts", import.meta.url), "utf8");
  assert.ok(!rndPromptSource.includes("buildPrompt("));
  assert.ok(!rndPromptSource.includes("STYLE_PROMPTS"));
  assert.ok(!rndPromptSource.includes("promptBuilder"));
} finally {
  if (savedEnv.promptVersion === undefined) delete process.env.PROMPT_VERSION; else process.env.PROMPT_VERSION = savedEnv.promptVersion;
  if (savedEnv.plannerUrl === undefined) delete process.env.RND_PLANNER_URL; else process.env.RND_PLANNER_URL = savedEnv.plannerUrl;
  if (savedEnv.googleProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT_ID; else process.env.GOOGLE_CLOUD_PROJECT_ID = savedEnv.googleProject;
  if (savedEnv.googleLocation === undefined) delete process.env.GOOGLE_CLOUD_LOCATION; else process.env.GOOGLE_CLOUD_LOCATION = savedEnv.googleLocation;
  if (savedEnv.googleCredentials === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON; else process.env.GOOGLE_SERVICE_ACCOUNT_JSON = savedEnv.googleCredentials;
}

console.log("PASS prompt source catalog and R&D integration: exact export hash, deterministic V3_SINGLE composition, version/status selection, no Vertex prompt generation, local refinement source gate, and invalid/ambiguous record rejection.");
}
void runIntegrationTests().catch((error) => { console.error(error); process.exitCode = 1; });