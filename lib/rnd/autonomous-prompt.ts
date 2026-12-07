import { requestResearchPlan } from "@/lib/rnd/research-planner";
import { unsafeResearchText } from "@/lib/rnd/bounded-json";
import { buildRndPromptFromExport } from "@/lib/rnd/prompt-catalog";
import { PROMPT_VERSION_V3_SINGLE } from "@/lib/engine/prompts/master-v3-single";

export async function generateAutonomousPrompt(
  instruction: string,
  context: { targetKey: string },
) {
  const clean = instruction.trim();
  const targetKey = context?.targetKey;
  if (!clean || clean.length > 4000 || typeof targetKey !== "string" ||
      !targetKey || targetKey.length > 128 || unsafeResearchText(clean)) {
    throw new Error("Invalid human hairstyle objective or exact hairstyle prompt key.");
  }

  // No prompt model is called. The prompt is composed only from the locked
  // master template and the selected record in the user's production export.
  const built = buildRndPromptFromExport(targetKey);
  const research = await requestResearchPlan({ objective: clean, targetKey });

  return {
    prompt: built.prompt,
    diagnostics: {
      source: "prompt-version-export",
      model: "none",
      promptSource: built.diagnostics.promptSource,
      promptExportSourcePath: built.diagnostics.promptExportSourcePath,
      promptExportSha256: built.diagnostics.promptExportSha256,
      promptExportGeneratedAt: built.diagnostics.promptExportGeneratedAt,
      promptKey: built.diagnostics.promptKey,
      hairstyleId: built.diagnostics.hairstyleId,
      hairstyleName: built.diagnostics.hairstyleName,
      promptVersionId: built.diagnostics.promptVersionId,
      promptVersion: built.diagnostics.promptVersion,
      promptVersionStatus: built.diagnostics.promptVersionStatus,
      promptQaStatus: built.diagnostics.promptQaStatus,
      masterPromptVersion: PROMPT_VERSION_V3_SINGLE,
      revisionNote: "",
      instruction: clean,
      stylePromptLength: built.diagnostics.stylePromptLength,
      promptLength: built.diagnostics.finalPromptLength,
      planning: {
        memoryEnabled: false,
        memorySource: "local-worker-only",
        schemaVersion: "dmh.rnd.planning.v1",
        memory: [],
        memoryIds: [],
        plannerStatus: research.status,
        objectiveId: research.objectiveId,
        researchPlan: research.plan,
      },
    },
  };
}

/** Retained as a standalone policy helper for local refinement validation. */
export function isSafeRndStyleBlock(style: string, objective: string): boolean {
  if (unsafeResearchText(style) || /#\s*(?:master|identity|system|requested hairstyle)|\b(?:qa score|auto.?approv|publish|activate prompt)\b/i.test(style)) return false;
  for (const sentence of style.split(/[.!;\n]/)) {
    if (!/\b(?:face|facial|skin|ears?|neck|skull|background|lighting|framing|pose|body)\b/i.test(sentence)) continue;
    for (const action of sentence.matchAll(/\b(?:alter|change|modify|smooth|regenerate|reshape|replace|widen|narrow|lighten|darken)\b/gi)) {
      const prefix = sentence.slice(0, action.index).trimEnd();
      if (!/\b(?:do not|don't|never)(?:\s+ever)?$/i.test(prefix)) return false;
    }
  }
  if (!/\b(?:dye|recolou?r|bleach|colou?r change)\b/i.test(objective)) {
    const colors = style.match(/\b(?:blonde|platinum|auburn|brunette|ginger|black|brown|red|pink|blue|green|grey|gray|silver|white)\b/gi) ?? [];
    if (colors.some(color => !new RegExp("\\b" + color + "\\b", "i").test(objective))) return false;
  }
  return true;
}