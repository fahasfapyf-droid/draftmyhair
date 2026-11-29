import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedLocalHindsightBaseUrl, parseHindsightEnv } from "./local-hindsight.js";
import { hindsightConfigurationStatus, recallRndHistoryDetailed } from "../../lib/rnd/hindsight.js";

test("parses the local tenant key without changing its value", () => {
  const parsed = parseHindsightEnv("\uFEFF# comment\r\nHINDSIGHT_API_TENANT_API_KEY=\"local-test-key\"\r\nOTHER=value=with=equals\r\n");
  assert.equal(parsed.HINDSIGHT_API_TENANT_API_KEY, "local-test-key");
  assert.equal(parsed.OTHER, "value=with=equals");
});

test("allows only the exact local Hindsight listener", () => {
  assert.equal(isAllowedLocalHindsightBaseUrl("http://127.0.0.1:8888"), true);
  assert.equal(isAllowedLocalHindsightBaseUrl("http://127.0.0.1:8888/"), true);
  assert.equal(isAllowedLocalHindsightBaseUrl("https://127.0.0.1:8888"), false);
  assert.equal(isAllowedLocalHindsightBaseUrl("http://localhost:8888"), false);
  assert.equal(isAllowedLocalHindsightBaseUrl("https://api.hindsight.ai"), false);
  assert.equal(isAllowedLocalHindsightBaseUrl("http://127.0.0.1:8888/proxy"), false);
});

test("refuses hosted Hindsight URLs without making a network request", async () => {
  const oldUrl = process.env.HINDSIGHT_API_URL;
  const oldKey = process.env.HINDSIGHT_API_KEY;
  const oldBank = process.env.HINDSIGHT_RND_BANK;
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  try {
    process.env.HINDSIGHT_API_URL = "https://api.hindsight.ai";
    process.env.HINDSIGHT_API_KEY = "test-only";
    process.env.HINDSIGHT_RND_BANK = "draftmyhair-rnd";
    globalThis.fetch = (async () => {
      fetchCount += 1;
      throw new Error("Network must not be called for hosted Hindsight.");
    }) as typeof fetch;
    assert.equal(hindsightConfigurationStatus(), "disabled");
    const result = await recallRndHistoryDetailed("local-only test query");
    assert.equal(result.status, "disabled");
    assert.equal(fetchCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldUrl === undefined) delete process.env.HINDSIGHT_API_URL; else process.env.HINDSIGHT_API_URL = oldUrl;
    if (oldKey === undefined) delete process.env.HINDSIGHT_API_KEY; else process.env.HINDSIGHT_API_KEY = oldKey;
    if (oldBank === undefined) delete process.env.HINDSIGHT_RND_BANK; else process.env.HINDSIGHT_RND_BANK = oldBank;
  }
});

test("local recall sends its request only to the loopback Hindsight API", async () => {
  const oldUrl = process.env.HINDSIGHT_API_URL;
  const oldKey = process.env.HINDSIGHT_API_KEY;
  const oldBank = process.env.HINDSIGHT_RND_BANK;
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  try {
    process.env.HINDSIGHT_API_URL = "http://127.0.0.1:8888";
    process.env.HINDSIGHT_API_KEY = "local-test-key";
    process.env.HINDSIGHT_RND_BANK = "draftmyhair-rnd";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({
        results: [{
          id: "local-evidence-1",
          type: "experience",
          context: "local test",
          metadata: { targetKey: "target-local-1" },
          text: "A previous local experiment for target-local-1 preserved identity while correcting the hairstyle perimeter.",
        }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const result = await recallRndHistoryDetailed("local test query", { targetKey: "target-local-1" });
    assert.equal(requestedUrl, "http://127.0.0.1:8888/v1/default/banks/draftmyhair-rnd/memories/recall");
    assert.equal(result.status, "ok");
    assert.equal(result.evidence[0]?.id, "local-evidence-1");
  } finally {
    globalThis.fetch = originalFetch;
    if (oldUrl === undefined) delete process.env.HINDSIGHT_API_URL; else process.env.HINDSIGHT_API_URL = oldUrl;
    if (oldKey === undefined) delete process.env.HINDSIGHT_API_KEY; else process.env.HINDSIGHT_API_KEY = oldKey;
    if (oldBank === undefined) delete process.env.HINDSIGHT_RND_BANK; else process.env.HINDSIGHT_RND_BANK = oldBank;
  }
});
