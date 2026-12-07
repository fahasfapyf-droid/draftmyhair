# Hindsight R&D memory integration

The R&D control plane treats Hindsight as an optional learning layer. PostgreSQL remains the authoritative record for jobs, attempts, QA, prompts and approvals.

## Runtime configuration

Set these server-side environment variables:

- `HINDSIGHT_API_URL` — base URL of the Hindsight API.
- `HINDSIGHT_API_KEY` — optional bearer token when the Hindsight deployment requires authentication.
- `HINDSIGHT_RND_BANK` — optional memory bank ID; defaults to `draftmyhair-rnd`.

The Hindsight API exposes retain and recall operations through the memory endpoints. The DMH adapter uses asynchronous retain so generation/QA does not wait for memory extraction.

## Current integration boundary

After automated QA, DMH:

1. Recalls historical R&D outcomes for the same target/hairstyle and current defect.
2. Stores the recalled evidence in the attempt QA JSON for auditability.
3. Retains the completed/failed attempt as historical R&D evidence.

Historical memory is **advisory only** in this phase. It does not rewrite the authoritative prompt, bypass the transformation gate, change the 9.5 QA thresholds, or alter the one-refinement ceiling.

If Hindsight is unavailable, the R&D state machine continues normally.

## Intended next phase

Once the bank contains enough validated outcomes, the recalled evidence can feed a dedicated strategy selector. That selector must remain subordinate to the deterministic DMH prompt compiler, protected-region checks, QA gate and human approval path.
## Current verified architecture — 2026-11-26

This section supersedes the earlier server-side/optional-Hindsight runtime configuration above.

- Hindsight is a local Windows dependency used directly by tools/rnd-worker/worker.ts.
- The worker reads the key from D:\HindsightLocal\.env and is restricted to http://127.0.0.1:8888; hosted Hindsight endpoints and tunnel fallback are forbidden.
- Startup verifies local health, database connectivity and the configured bank before claiming jobs.
- Recall and prior-outcome inspection run locally before Gemma refinement. Completed outcomes are retained locally and read back before the worker proceeds. Persistence failure is fail-closed.
- The Next.js Hindsight-check route is retired (HTTP 410); Next.js report and autonomous-planning routes do not call Hindsight.
- Direct local integration smoke test passed in isolated QA bank localqa-smoke-20261126-1435. The synthetic marker is test evidence only, not production R&D evidence.
- PostgreSQL remains authoritative for jobs, attempts, QA, prompts and approvals. Hindsight remains advisory; it cannot alter QA thresholds, approve results, bypass integrity gates or replace human approval.

### Authoritative prompt inputs

Per the latest user decision, prompt assembly is restricted to MASTER_PROMPT_V3_SINGLE plus dmh-promptversion-export (1).json from Downloads. Other master versions and the separately discovered Markdown style library are excluded. The JSON's ACTIVE/DRAFT/version metadata must be preserved; no inferred fallback or silent draft promotion is allowed. The implementation of this source restriction is still pending.

### Remaining cloud calls

lib/rnd/autonomous-prompt.ts still uses Google Vertex through GoogleGenAI; lib/rnd/qa.ts still uses Vertex Gemini 2.5 Flash and 2.5 Pro for QA/final QA. These are separate from local Hindsight. Gemini Web browser execution remains the intended research interface. Do not describe the whole pipeline as API-free until those Vertex dependencies are migrated and validated.
## Two-source R&D prompt integration — 2026-11-26

### Implemented

- Canonical source 1: MASTER_PROMPT_V3_SINGLE from lib/engine/prompts/master-v3-single.ts (version 937986cd16c9). The master file itself was not modified in this step.
- Canonical source 2: C:\Users\IC\Downloads\dmh-promptversion-export (1).json.
- A byte-identical runtime bundle copy is at lib/rnd/data/dmh-promptversion-export.json so the Next.js/serverless build can include the same source. Download and bundled-copy SHA-256 both equal D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA.
- lib/rnd/prompt-catalog.ts performs exact, case-sensitive promptKey matching and joins prompt versions by hairstyleId.
- Selection rule: one ACTIVE version wins; when no ACTIVE version exists, exactly one DRAFT version may be used as an R&D candidate. DRAFT status is retained and never promoted. Multiple ACTIVE/DRAFT candidates, unsupported statuses, duplicate keys, inactive styles, missing records, and malformed prompts fail closed. Explicit version selection is supported.
- Export audit: 162 styles, 162 prompt versions, 12 ACTIVE and 150 DRAFT; 149 styles are uniquely DRAFT-only; one inactive style has no eligible prompt version; no ambiguous prompt keys were found. Pixie with Side Fringe selects ACTIVE v2 over DRAFT v1.
- lib/rnd/autonomous-prompt.ts composes only V3_SINGLE plus the selected export prompt by replacing the master placeholder. It no longer imports or calls GoogleGenAI/Vertex for initial prompt generation. The legacy PROMPT_VERSION selector is ignored for this R&D path.
- Research-planner output is retained as diagnostics only; it cannot rewrite or add text to the authoritative prompt.
- Dashboard R&D queue creation passes the selected hairstyle promptKey and preflights every prompt before creating a campaign. Missing/ambiguous sources return HTTP 422 rather than creating partial campaigns.
- Autonomous producer enqueue uses the exact target prompt key. The R&D attempt counter remains promptVersionNumber: 1; export version/status/source fingerprint are stored in job diagnostics so source versioning does not corrupt the attempt counter.
- lib/rnd/prompt.ts no longer uses the database prompt builder or the separate Markdown style library. Local refinements are accepted only when the base prompt exactly matches a selected V3_SINGLE + export prompt; legacy/foreign prompt sources are rejected with HTTP 422.
- Local Hindsight style-evidence extraction now recognizes the V3_SINGLE STYLE section divider while retaining compatibility with the old # REQUESTED HAIRSTYLE marker. This preserves the exported hairstyle block in local experiment memory.

### Validation

- npx tsx scripts/test-rnd-prompt-catalog.ts: PASS. Covers export hash, exact master composition, ACTIVE preference, unique DRAFT-only selection, explicit version selection, duplicate/missing/invalid/inactive/ambiguous rejection, no Vertex initial prompt call, and local-refinement source verification.
- npx tsx scripts/test-rnd-learning.mock.ts: PASS — 107 learning/security checks. The mocked Hindsight endpoint is loopback-only; the test does not call a hosted Hindsight service.
- npx tsc --noEmit --incremental false: PASS (exit 0).
- git diff --check: PASS (exit 0; Git emitted only line-ending normalization notices).
- No production R&D job, campaign, deployment, commit, push, or human approval was run.

### Remaining cloud dependencies / next work

- lib/rnd/qa.ts still calls Vertex Gemini 2.5 Flash for QA and Gemini 2.5 Pro for final QA. Replacing these requires a separate local-model evaluation against the existing hard gates; preserve the 9.5 threshold and human approval.
- lib/rnd/refinement-learning.ts still contains a GoogleGenAI implementation, and repository search found references only in test harnesses/mocks, with no application or worker production call sites. Treat it as dormant legacy code until separately removed or migrated.
- Gemini Web/browser execution remains the intentional R&D research interface and is distinct from Vertex API calls.
- Do not claim the complete pipeline is zero-paid-API until QA/final-QA dependencies are migrated and validated.

No production runtime was started by this integration step. Existing user changes remain unstaged and uncommitted.
## Prompt-source refinement compatibility addendum — 2026-11-26

- Prompt-source identification now recognizes every exact exported version, not only the default-selected version. This allows a job explicitly created from Pixie with Side Fringe DRAFT v1 to retain its true DRAFT v1 provenance when local refinement runs, even though the default selector chooses ACTIVE v2.
- If the exact compiled prompt matches more than one export version, or no exported version, source identification rejects it rather than guessing.
- Added a regression assertion that DRAFT v1 remains DRAFT v1 through local refinement.
- Final rerun: prompt catalog/integration test PASS; existing R&D learning/security suite PASS (107 checks); root TypeScript check PASS; git diff --check PASS.
## 2026-11-27 continuity correction — authoritative current state

The authoritative current-state index is now D:\DMH-RND-LocalQA\PROJECT-STATE.md, mirrored at docs\rnd\PROJECT-STATE.md. Root AGENTS.md instructs future coding agents to read these files and the latest D: progress log before acting. This current-state index supersedes stale statements in older chronological entries.

The user's direction is local R&D first; production remains protected baseline infrastructure and may only receive local-model integration after demonstrated R&D capability and separate explicit authorization. The immediate next task is local Qwen3-VL evaluation using existing D: benchmark assets and human-reviewed evidence—not production QA inspection or modification.

This session also records the CLI discussion separately from R&D: the installed third-party marcolardera/chatgpt-cli v0.2.5 is not official Codex CLI and does not guarantee the same GPT-6.2 conversation experience. No API key was configured by this work.

No application code, model files/settings, running services, production resources, Git staging/commits, or deployments were changed by this continuity update.
