const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {createHash}=require("node:crypto");
const {transformSync}=require("esbuild");
test("server enforces distinct model provenance for pilot and preserves other branches",()=>{
 const text=readFileSync("app/api/rnd/worker/report/route.ts","utf8");
 const constants=text.slice(text.indexOf("const LOCAL_INDEPENDENT_ALIAS"),text.indexOf("type ReportBody"));
 const fn=text.slice(text.indexOf("function validateLocalQaMetadata("),text.indexOf("export async function POST("));
 const env={VERCEL_GIT_COMMIT_REF:"rnd/isolated-italian-bob-pilot"};
 const validate=new Function("process","createHash","isRecord",transformSync(constants+fn,{loader:"ts"}).code+"\nreturn validateLocalQaMetadata;")({env},createHash,x=>x!==null&&typeof x==="object");
 const s=Buffer.from("source"),g=Buffer.from("generated"),hash=b=>createHash("sha256").update(b).digest("hex");
 const meta={provider:"local-qwen3-vl",modelAlias:"Qwen3VL-8B-Instruct",modelSha256:"67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2",serverSha256:"cf71ce63369f729a212b61041ffee09ed110c8ee9ff5cc3ca0bdfb170ace5a52",pass:"PRIMARY",latencyMs:1,promptTokens:null,completionTokens:null,sourceSha256:hash(s),generatedSha256:hash(g),inputSha256:hash(Buffer.from("sheet")),imageWidth:1024,imageHeight:800};
 const final={...meta,pass:"FINAL_ADVERSARIAL",provider:"local-smolvlm2",modelAlias:"SmolVLM2-2.2B-Instruct",modelSha256:"0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58"};
 assert.equal(validate(meta,"PRIMARY",s,g).provider,"local-qwen3-vl");
 assert.equal(validate(final,"FINAL_ADVERSARIAL",s,g).provider,"local-smolvlm2");
 assert.throws(()=>validate({...meta,pass:"FINAL_ADVERSARIAL"},"FINAL_ADVERSARIAL",s,g),/INVALID_RESPONSE/);
 assert.throws(()=>validate({...final,sourceSha256:hash(g)},"FINAL_ADVERSARIAL",s,g),/INVALID_RESPONSE/);
 assert.throws(()=>validate({...final,modelSha256:hash(g)},"FINAL_ADVERSARIAL",s,g),/INVALID_RESPONSE/);
 env.VERCEL_GIT_COMMIT_REF="other";assert.equal(validate({...meta,pass:"FINAL_ADVERSARIAL"},"FINAL_ADVERSARIAL",s,g).provider,"local-qwen3-vl");
 assert.throws(()=>validate(final,"FINAL_ADVERSARIAL",s,g),/INVALID_RESPONSE/);
});
test("pilot outcome retention exits before any Hindsight operation",async()=>{
 const text=readFileSync("tools/rnd-worker/worker.ts","utf8");
 const fn=text.slice(text.indexOf("async function retainReportedOutcome("),text.indexOf("async function reportWithRetry("));
 const retain=new Function("PILOT_MODE","console","stringOrNull","withLocalHindsightRuntime",transformSync(fn,{loader:"ts"}).code+"\nreturn retainReportedOutcome;")(true,{log:()=>{}},()=>assert.fail("unexpected retention processing"),()=>assert.fail("unexpected Hindsight call"));
 await retain({},1,{},{status:"HUMAN_APPROVAL",attemptId:"fixture"});
 await retain({},1,{},{status:"FAILED",attemptId:"fixture"});
});
