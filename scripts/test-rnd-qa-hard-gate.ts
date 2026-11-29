/** Local parser and acceptance-gate tests; no cloud model or credentials are used. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseRndFinalVerificationResult, parseRndQaResult } from "../lib/rnd/qa";
import { passesRndCombinedHardGate } from "../lib/rnd/qa-hard-gate";

const goodQa = {
  overall: 9.5,
  identity: 9.5,
  styleAccuracy: 9.5,
  rootIntegration: 9.5,
  lightingConsistency: 9.5,
  hairOnly: "PASS",
  artifacts: "NONE",
  verdict: "APPROVE",
  reason: "Synthetic parser fixture.",
  refinement: "",
};
const goodFinal = { ...goodQa, verdict: "PASS" as const };
const integrity = { canvasMatch: true, faceTexturePreservationPass: true };
let assertions = 0;

assert.equal(parseRndQaResult(goodQa).overall, 9.5); assertions++;
assert.equal(parseRndFinalVerificationResult(goodFinal).verdict, "PASS"); assertions++;
assert.equal(parseRndQaResult(JSON.stringify(goodQa)).verdict, "APPROVE"); assertions++;

for (const metric of ["identity", "styleAccuracy", "rootIntegration", "lightingConsistency"] as const) {
  assert.equal(parseRndQaResult({ ...goodQa, [metric]: 9.49 }).verdict, "REGENERATE"); assertions++;
  assert.equal(parseRndFinalVerificationResult({ ...goodFinal, [metric]: 9.49 }).verdict, "REJECT"); assertions++;
}
for (const invalid of [
  null,
  [],
  {},
  { ...goodQa, identity: "9.5" },
  { ...goodQa, extra: true },
  { ...goodQa, hairOnly: "UNKNOWN" },
  { ...goodQa, artifacts: "MAYBE" },
  { ...goodQa, verdict: "PASS" },
]) {
  assert.throws(() => parseRndQaResult(invalid)); assertions++;
}
assert.equal(passesRndCombinedHardGate({ qa: goodQa, finalVerification: goodFinal, imageIntegrity: integrity }), true); assertions++;
for (const evaluator of ["qa", "finalVerification"] as const) {
  for (const metric of ["overall", "identity", "styleAccuracy", "rootIntegration", "lightingConsistency"] as const) {
    const input = { qa: { ...goodQa }, finalVerification: { ...goodFinal }, imageIntegrity: integrity };
    input[evaluator][metric] = 9.49;
    assert.equal(passesRndCombinedHardGate(input), false); assertions++;
  }
  for (const changes of [{ hairOnly: "FAIL" }, { artifacts: "FOUND" }, { verdict: evaluator === "qa" ? "REGENERATE" : "REJECT" }]) {
    const input = { qa: { ...goodQa }, finalVerification: { ...goodFinal }, imageIntegrity: integrity };
    Object.assign(input[evaluator], changes);
    assert.equal(passesRndCombinedHardGate(input), false); assertions++;
  }
}
for (const imageIntegrity of [null, { canvasMatch: false, faceTexturePreservationPass: true }, { canvasMatch: true, faceTexturePreservationPass: false }, { canvasMatch: true }]) {
  assert.equal(passesRndCombinedHardGate({ qa: goodQa, finalVerification: goodFinal, imageIntegrity }), false); assertions++;
}
assert.equal(passesRndCombinedHardGate({ qa: goodQa, finalVerification: null, imageIntegrity: integrity }), false); assertions++;

const qaModule = readFileSync("lib/rnd/qa.ts", "utf8");
const reportRoute = readFileSync("app/api/rnd/worker/report/route.ts", "utf8");
assert.doesNotMatch(qaModule, /GoogleGenAI|Vertex|gemini-2\.5|GOOGLE_CLOUD_PROJECT_ID/); assertions++;
assert.doesNotMatch(reportRoute, /runRndQa|runRndFinalVerification|gemini-2\.5|GoogleGenAI/); assertions++;
assert.match(reportRoute, /same-model-second-pass/); assertions++;
assert.match(reportRoute, /status: "HUMAN_APPROVAL"/); assertions++;
console.log(`PASS ${assertions} local QA parser, 9.5 hard-gate, deterministic-integrity, no-cloud-call and human-approval assertions.`);
