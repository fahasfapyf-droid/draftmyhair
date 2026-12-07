import assert from "node:assert/strict";
import { test } from "node:test";
import { isGeminiQuotaRejectionText } from "./gemini-page.js";

test("quota detection requires explicit Gemini image-generation limit text", () => {
  assert.equal(
    isGeminiQuotaRejectionText("I can create more images as soon as your limit resets. Check your usage in Settings."),
    true,
  );
  assert.equal(isGeminiQuotaRejectionText("You've reached your image generation limit."), true);
  assert.equal(isGeminiQuotaRejectionText("Image generation limit has been reached."), true);
  assert.equal(isGeminiQuotaRejectionText("This prompt has a 429 response in a diagnostic log."), false);
  assert.equal(isGeminiQuotaRejectionText("There is a limit to how many files can be attached."), false);
  assert.equal(isGeminiQuotaRejectionText("You've reached your general usage limit."), false);
  assert.equal(isGeminiQuotaRejectionText(""), false);
});
