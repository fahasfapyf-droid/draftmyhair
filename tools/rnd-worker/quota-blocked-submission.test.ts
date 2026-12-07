import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuotaBlockedAttemptSafe } from "../../lib/rnd/quota-blocked-submission.js";

test("quota-blocked reservation accepts only a fenced image-free begin/submitted reservation", () => {
  const started = new Date("2026-11-22T10:00:00.000Z");
  assert.equal(isQuotaBlockedAttemptSafe({
    verdict: "REFINE", promptRevision: "reserved-v2", generationStartedAt: started,
    submittedAt: null, generationCompletedAt: null, artifactId: null, errorCode: "RND_SUBMISSION_UNCERTAIN",
  }), true);
  assert.equal(isQuotaBlockedAttemptSafe({
    verdict: "REFINE", promptRevision: "reserved-v2", generationStartedAt: started,
    submittedAt: new Date("2026-11-22T10:00:01.000Z"), generationCompletedAt: null,
    artifactId: null, errorCode: "RND_SUBMITTED",
  }), true);
});

test("quota-blocked reservation rejects uncertain, completed, or artifact-bearing attempts", () => {
  const started = new Date("2026-11-22T10:00:00.000Z");
  const valid = {
    verdict: "REFINE", promptRevision: "reserved-v2", generationStartedAt: started,
    submittedAt: null, generationCompletedAt: null, artifactId: null, errorCode: "RND_SUBMISSION_UNCERTAIN",
  };
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, artifactId: "asset-1" }), false);
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, generationCompletedAt: started }), false);
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, generationStartedAt: null }), false);
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, promptRevision: "other" }), false);
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, verdict: "FAILED" }), false);
  assert.equal(isQuotaBlockedAttemptSafe({ ...valid, errorCode: "RND_SUBMITTED" }), false);
});
