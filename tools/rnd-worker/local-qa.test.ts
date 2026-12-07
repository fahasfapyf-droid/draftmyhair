import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { LocalRndQaError, runLocalRndFinalVerification, runLocalRndQa } from "./local-qa.js";

const goodQa = {
  overall: 9.5, identity: 9.5, styleAccuracy: 9.5, rootIntegration: 9.5, lightingConsistency: 9.5,
  hairOnly: "PASS", artifacts: "NONE", verdict: "APPROVE", reason: "Synthetic local QA fixture.", refinement: "",
};
const goodFinal = { ...goodQa, verdict: "PASS" };

async function fixtureImages() {
  const source = await sharp({ create: { width: 640, height: 960, channels: 3, background: { r: 170, g: 130, b: 100 } } }).png().toBuffer();
  const generated = await sharp({ create: { width: 640, height: 960, channels: 3, background: { r: 120, g: 90, b: 70 } } }).png().toBuffer();
  return { source, generated };
}

test("local Qwen primary and adversarial QA send one labelled two-panel image to loopback", async () => {
  const { source, generated } = await fixtureImages();
  let ensureCount = 0;
  let requestCount = 0;
  let tick = 100;
  const fetchImpl: typeof fetch = async (input, init) => {
    requestCount += 1;
    assert.equal(String(input), "http://127.0.0.1:65341/v1/chat/completions");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, "Qwen3VL-8B-Instruct");
    assert.equal(body.temperature, 0);
    assert.equal(body.max_tokens, 192);
    assert.equal(body.response_format.type, "json_schema");
    assert.equal(body.response_format.json_schema.strict, true);
    const parts = body.messages[0].content;
    assert.equal(parts[0].type, "text");
    assert.match(parts[0].text, /SOURCE is the LEFT panel/);
    assert.match(parts[0].text, /AUTHORITATIVE STYLE PROMPT/);
    assert.equal(parts[1].type, "image_url");
    const dataUri = parts[1].image_url.url as string;
    assert.match(dataUri, /^data:image\/jpeg;base64,/);
    const imageBuffer = Buffer.from(dataUri.slice("data:image/jpeg;base64,".length), "base64");
    const metadata = await sharp(imageBuffer).metadata();
    assert.equal(metadata.width, 1024);
    assert.equal(metadata.height, 800);
    const isFinal = /final adversarial verification pass/i.test(parts[0].text);
    const response = {
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify(isFinal ? goodFinal : goodQa) } }],
      usage: { prompt_tokens: 1500, completion_tokens: 80 },
    };
    return new Response(JSON.stringify(response), { status: 200, headers: { "content-type": "application/json" } });
  };
  const dependencies = {
    ensureQwen: async () => { ensureCount += 1; },
    fetchImpl,
    now: () => { tick += 15; return tick; },
  };

  const primary = await runLocalRndQa(source, generated, "Authoritative short bob hairstyle.", dependencies);
  const final = await runLocalRndFinalVerification(source, generated, "Authoritative short bob hairstyle.", dependencies);
  assert.equal(primary.qa.verdict, "APPROVE");
  assert.equal(final.finalVerification.verdict, "PASS");
  assert.equal(primary.metadata.pass, "PRIMARY");
  assert.equal(final.metadata.pass, "FINAL_ADVERSARIAL");
  assert.equal(primary.metadata.provider, "local-qwen3-vl");
  assert.equal(primary.metadata.modelSha256, "67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2");
  assert.equal(primary.metadata.inputSha256, final.metadata.inputSha256);
  assert.equal(primary.metadata.sourceSha256, final.metadata.sourceSha256);
  assert.equal(primary.metadata.generatedSha256, final.metadata.generatedSha256);
  assert.equal(primary.metadata.latencyMs, 15);
  assert.equal(ensureCount, 2);
  assert.equal(requestCount, 2);
});

test("truncated local Qwen output fails closed with a retryable local-QA error", async () => {
  const { source, generated } = await fixtureImages();
  await assert.rejects(
    runLocalRndQa(source, generated, "Authoritative hairstyle prompt.", {
      ensureQwen: async () => undefined,
      fetchImpl: async () => new Response(JSON.stringify({
        choices: [{ finish_reason: "length", message: { content: "{" } }],
      }), { status: 200, headers: { "content-type": "application/json" } }),
    }),
    (error: unknown) => error instanceof LocalRndQaError && error.code === "RND_LOCAL_QA_INVALID_RESPONSE",
  );
});

test("pilot uses distinct pinned SmolVLM2 loopback and preserves image binding; no same-model fallback", async()=>{
 const {source,generated}=await fixtureImages();let independent=0,qwen=0;
 const primary=await runLocalRndQa(source,generated,"Italian Bob fixture",{ensureQwen:async()=>{qwen++},fetchImpl:async(url)=>{assert.equal(String(url),"http://127.0.0.1:65341/v1/chat/completions");return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(goodQa)}}]})}});
 const final=await runLocalRndFinalVerification(source,generated,"Italian Bob fixture",{independent:true,ensureQwen:async()=>assert.fail("no Qwen fallback"),ensureIndependent:async()=>{independent++},fetchImpl:async(url,init)=>{assert.equal(String(url),"http://127.0.0.1:65342/v1/chat/completions");const body=JSON.parse(String(init?.body));assert.equal(body.model,"SmolVLM2-2.2B-Instruct");assert.equal(body.response_format.json_schema.strict,true);return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(goodFinal)}}]})}});
 assert.equal(qwen,1);assert.equal(independent,1);assert.equal(final.metadata.provider,"local-smolvlm2");assert.equal(final.metadata.modelSha256,"0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58");assert.equal(final.metadata.inputSha256,primary.metadata.inputSha256);
 await assert.rejects(runLocalRndFinalVerification(source,generated,"Italian Bob fixture",{independent:true,ensureQwen:async()=>assert.fail("no fallback"),ensureIndependent:async()=>{throw Error("fixture offline")},fetchImpl:async()=>assert.fail("no request")}),/fixture offline/);
});
