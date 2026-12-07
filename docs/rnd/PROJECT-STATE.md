# DraftMyHair Local R&D — Authoritative Project State

Last verified: 2026-11-29
Authority: This file is the current-state index. Older dated progress logs are historical records; where they conflict with this file, this file and the latest explicit user instruction take precedence.

## Mission and boundary

The R&D system exists to test and improve the user's existing hairstyle prompts through Gemini Web/browser execution, use local model assistance and local Hindsight memory to learn from outcomes, and route results meeting the 9.5 threshold for human approval. It is NOT an image-generation project.

Production is protected baseline infrastructure. Local R&D must prove itself before any production integration. Do not modify production code, production QA, production model routing, production data, deployments, or production jobs as part of local R&D unless the user explicitly authorizes that exact action.

The user's hardware target is the existing workstation: 16 GB system RAM and 8 GB GPU. Do not redesign/reconstruct the system around a larger hardware requirement. Do not download or replace models without explicit approval.

## Authoritative prompt sources — strict

Use only:
1. MASTER_PROMPT_V3_SINGLE from lib/engine/prompts/master-v3-single.ts (prompt version 937986cd16c9).
2. C:\Users\IC\Downloads\dmh-promptversion-export (1).json.

Do not use other master prompt variants, the separate Markdown style library, inferred fallbacks, or hosted LLM prompt invention. Preserve JSON prompt version and ACTIVE/DRAFT status. Do not silently promote DRAFT entries or invent source/version selection.

The two-source integration was implemented and validated on 2026-11-26:
- Export catalog uses exact, case-sensitive promptKey matching and joins versions by hairstyleId.
- A single ACTIVE version wins; if none exists, a unique DRAFT may be used for R&D with DRAFT status retained. Ambiguous, invalid, missing, duplicate, inactive or malformed sources fail closed.
- Autonomous prompt composition uses V3_SINGLE plus the selected export record. Vertex/GoogleGenAI initial prompt generation was removed from this R&D path.
- Local refinements are accepted only when the input matches an exact authorized compiled prompt source.
- DRAFT source identity is preserved through refinement.
- The runtime-bundled JSON copy is byte-identical to the Downloads source at the recorded audit; SHA-256: D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA.
- Validation recorded: test-rnd-prompt-catalog.ts PASS; test-rnd-learning.mock.ts PASS (107 checks); root TypeScript PASS; git diff --check PASS.
- The compiled master was not to be edited as part of this integration unless separately approved.

## Local model and memory state

### Gemma
- Local Gemma is the prompt-refinement/optimization model in the Windows R&D worker.
- It shares the llama.cpp runtime with Qwen; do not assume both can run simultaneously. Existing startup safeguards refuse concurrent llama-server use and require substantial free RAM/full GPU offload.
- Do not change Gemma runtime settings or download another model without approval.

### Qwen3-VL
- Qwen3-VL-8B Q4_K_M model file and vision projector are present under D:\DMH-RND-LocalQA\Models\Qwen3-VL-8B.
- Recorded sizes: model approximately 5.03 GB; vision projector approximately 752 MB.
- The llama.cpp Vulkan runtime exists under D:\DMH-RND-LocalQA\Runtime\llama.cpp.
- Prior local benchmark used port 65334. A previous port probe that omitted 65334 was incomplete; do not repeat the claim that the runtime is absent.
- Existing benchmark: 10 repeated evaluations of the same J2 contact-sheet fixture; 10/10 parting judgments and 10/10 valid JSON; average latency 3.265 seconds; median 2.905 seconds; minimum free RAM 4.07 GB; peak server working set approximately 5.078 GB.
- This is repeatability evidence on one fixture, NOT proof of general visual-QA accuracy or production readiness. The benchmark warned that grounding may need more than the 256 image tokens used.
- Current server/process state must be checked before a new inference run; do not assume it is running.

### Hindsight
- Hindsight is local at http://127.0.0.1:8888; the Windows worker accesses it directly.
- Tenant key is read from D:\HindsightLocal\.env; never print, copy, or log secret values.
- The worker enforces loopback-only access, checks local health/database/bank before claiming jobs, recalls target-scoped history before refinement, retains completed outcomes and verifies readback. Persistence failure fails closed; no hosted Hindsight or tunnel fallback.
- The Next.js Hindsight-check route is retired (HTTP 410); app routes do not call Hindsight.
- Isolated synthetic smoke test passed in bank localqa-smoke-20261126-1435. This is infrastructure test evidence only, not authoritative production R&D evidence.
- PostgreSQL remains authoritative for jobs, attempts, QA, prompts and approvals. Hindsight is advisory and cannot change thresholds or approve work.

## QA research direction — local R&D only

The current requested work is to evaluate Qwen3-VL as a local visual evaluator in the R&D environment. Do not investigate or change production QA implementation as the work target. Production QA may be referenced only if the user explicitly asks for a comparison, and it remains untouched.

Next research task:
1. Inventory existing local benchmark images, paired source/result images, prompts, and human labels already on D:.
2. Build a diverse local-only evaluation set; avoid treating repeated seeds of one contact sheet as independent samples.
3. Test actual two-image inputs and a production-like scoring schema locally, including identity, style accuracy, root integration, lighting, hair-only and artifact judgments.
4. Measure resolution/image-token settings, JSON/schema reliability, repeatability, latency, RAM and GPU usage on the existing 16 GB/8 GB workstation.
5. Compare against available human-reviewed evidence. Do not make claims of equivalence based on one fixture.
6. Keep the 9.5 minimum and all existing hard-gate semantics in any experimental scoring. Any passing result is still only a candidate for human approval.
7. Keep the work in local R&D. No production integration until local evidence proves capability and the user explicitly authorizes a separate integration phase.

No production integration, deployment, or automatic human approval is authorized by this research task.

## Gemini Web versus paid API

Gemini Web/browser execution is an intentional part of the R&D research workflow. It is distinct from Vertex Gemini API calls. The two-source prompt integration removed Vertex from initial prompt generation in the R&D path. Local Qwen QA is not yet validated as a replacement for any production QA service. Do not describe the entire system as zero-API-cost without separately verified evidence.

## Operating rules for every assistant / coding agent

1. Read this file and the latest progress log before proposing or performing work.
2. Read root AGENTS.md and relevant local docs before editing.
3. State the single next task and its boundary. Do not expand scope without user approval.
4. Do not re-investigate completed work unless new evidence or an explicit request requires it.
5. Do not inspect or modify production as a substitute for local R&D work.
6. Do not create images; this is prompt R&D, not image generation.
7. Do not call hosted Hindsight or Vertex for local R&D memory/refinement/QA experiments unless the user explicitly approves a paid call.
8. Do not use ChatGPT Work/Codex credits; user has said they are unavailable.
9. Preserve all existing uncommitted work. Never run git reset, git clean, destructive checkout, stash, stage, commit, push, merge or deploy without explicit authorization.
10. Do not stop services, change model configuration, download models, or start production jobs without explicit authorization.
11. After each completed task, update this D: state, the repository copy, and a dated progress log. Record exact files changed, tests and outcomes, hashes where relevant, and what was NOT done.
12. If unable to write/verify both locations, say so clearly. Never claim a save occurred without read-back verification.
13. At the end of each work session, provide a concise handoff: objective, completed work, verification, exact next step, and protected boundaries.

## Current workstation/repository checkpoint

- Device: Muntaha-1.
- Repository: C:\Users\IC\dmh-issue71-agent-learning.
- Branch at checkpoint: rnd/agent-learning-deerflow-v1.
- HEAD at checkpoint: 653eb50ad45cfc1b6bcb4bfae27bf7f7284520ea.
- Branch was reported as ahead 2 of origin.
- Worktree contains numerous existing modified and untracked files, including prompt masters, R&D routes, local worker/Hindsight/Gemma files, tests and work/. This work is user-owned and must be preserved. Do not infer that the tree is clean.
- No staging, commit, push or deployment was performed by the continuity update.

## Separate ChatGPT CLI discussion (not part of R&D architecture)

The user wants the same ChatGPT intelligence through a terminal, primarily to improve continuity and reduce unnecessary work. The Python package marcolardera/chatgpt-cli version 0.2.5 was installed successfully and pip was upgraded to 26.3. This is a third-party API client, not the official Codex CLI and not proof of terminal access to the same GPT-6.2 conversation. The installation output does not establish that any API request was made. Do not configure API keys or integrate this CLI into the R&D system without explicit instruction.

## Latest user priority

Stop losing project direction. Maintain the two progress locations, consult them before work, avoid unnecessary tasks, and work only on the user's explicitly approved next step. Local R&D first; production only after proven results and explicit authorization.

## 2026-11-27 update — local visual QA wiring (R&D only)

- The two hosted Vertex QA calls have been removed from the R&D report path. The Windows R&D worker now runs primary visual QA and a separate adversarial final pass through the pinned local Qwen3-VL-8B llama.cpp server at loopback port 65341.
- Source and generated images are assembled into one labelled comparison sheet (SOURCE left, GENERATED right) so the existing Phase C one-image vision configuration is reused without changing model weights, quantization, Vulkan placement, context size, batch settings, cache settings or image-token budget.
- llama.cpp receives strict JSON-schema response formats. The API revalidates the QA shape, model/runtime provenance, source/generated checksums and final-pass input digest. It independently recomputes image-integrity checks and retains the 9.5 hard gates.
- Final verification is a second adversarial pass by the same Qwen model, not an independent model-family verdict. It is not represented as independent confirmation. Deterministic image-integrity checks and mandatory human approval remain required.
- Gemma 4 E4B remains text-only (--no-mmproj) and is used only for prompt refinement. New Ensure wrappers switch the shared llama.cpp runtime sequentially: Qwen is stopped before Gemma starts; Gemma is stopped before Qwen starts. Exact owner PID/start-time/command-line/port checks, pinned hashes, 7 GiB Qwen startup admission, Gemma's existing 8 GiB admission and a 3.25 GiB inference hard floor fail closed.
- A generated-artifact download endpoint was added for bounded QA-infrastructure retries. The Windows worker can resume local QA on the already-generated artifact rather than regenerating it.
- Worker version: local-gemini-qwen-worker-v2. Gemini Web research/generation remains an intentional cloud workflow; local QA does not call Vertex or GoogleGenAI.
- Validation completed: worker TypeScript check, root TypeScript check, local QA tests, 45 QA/hard-gate assertions. Full worker-profile and report-budget suites are being rerun after mock updates. A live Qwen inference smoke test is in progress; no production deployment, Kaggle connection, model download, commit or push has occurred.
- Next step after live local QA and model-switch validation: prepare the Kaggle integration plan. Do not connect Kaggle until the local QA path is proven.


## Live verification addendum — 2026-11-27

- Live Qwen primary QA passed the identical-image / preserve-original-hairstyle smoke fixture: 10/10 component scores, APPROVE, with a non-empty visual explanation (27.4 s).
- Live Qwen final adversarial QA passed the same fixture: 10/10 component scores, PASS, with a separate non-empty visual explanation (28.6 s).
- Automatic runtime switching passed in both directions: Qwen → Gemma 4 E4B → Qwen. Gemma started with its pinned text-only runtime (4.65 GiB free RAM after load); Qwen restarted successfully (8.44 GiB free RAM before startup).
- Qwen is left active on loopback port 65341. The shared llama-server runtime did not run both models concurrently.
- Scope limitation: this live smoke validates the unchanged-hairstyle preservation case only. Before Kaggle integration, run a small held-out hairstyle-transformation benchmark with both positive and negative cases and human-labelled outcomes. Do not lower the 9.5 threshold based on this smoke.
- Final QA remains a same-model adversarial second pass, not independent model-family confirmation. Human approval and deterministic image-integrity checks remain mandatory.
- No production deployment, Kaggle connection, model download, commit or push occurred.


## Final automated validation — 2026-11-27

- Worker TypeScript check: PASS.
- Root TypeScript check: PASS.
- Local QA unit suite: PASS, 2/2.
- QA parser / 9.5 hard-gate suite: PASS, 45 assertions.
- Worker profile suite: PASS, 9/9, including the offline native-download and mocked worker-dispatch scenarios.
- R&D report-budget/retry mocks: PASS; covers attempt ceilings, terminal exhaustion, artifact-only recovery, bounded retries and stale fencing. This is not PostgreSQL concurrency evidence.
- Git whitespace check: PASS (git diff --check exit 0). No temporary smoke-test scripts remain.
- PostgreSQL concurrency integration was not run; it requires the project's explicitly disposable local test database.
- Qwen remains the only active llama-server, bound to 127.0.0.1:65341. Gemma port 61999 is released. No production deploy, commit, push or Kaggle connection was made.

## 2026-11-28 update — Kaggle evaluator notebook preparation (not connected)

- User clarified the R&D objective: make the existing authoritative prompts reliable when executed through Gemini Web in Chrome using the Gemini Pro Image 3 workflow. Kaggle is optional additional compute for an independent evaluator; it is not an image-generation route and does not replace Gemini Web, Gemma, Qwen, Hindsight or PostgreSQL.
- Prepared locally: D:\DMH-RND-LocalQA\Experiments\Kaggle-Gemini-Image3-Evaluator-20261128\DMH-Kaggle-Gemini-Image3-Independent-Evaluator.ipynb, cases.template.jsonl and README.md.
- Added repository design record: docs\rnd\kaggle-gemini-image3-evaluator.md.
- Candidate evaluator: upstream Mistral Ministral 3 14B Instruct 2512, using the community EnlistedGhost GGUF Q6_K conversion (approximately 11.1 GB) through llama.cpp. Upstream license is Apache 2.0. This is a different model family from local Qwen3-VL and Gemma. Kaggle T4 x2 compatibility, memory use and hairstyle-task accuracy remain unverified.
- Notebook reproduces the local 1024x800 SOURCE-left / GENERATED-right comparison sheet and local QA rubric. It requires exact composed prompt text/hash, MASTER_PROMPT_V3_SINGLE version 937986cd16c9, export catalog SHA-256 D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA, promptKey, hairstyleId, export version/status, image hashes and Gemini Web/Chrome execution metadata.
- The existing 14 historical benchmark candidates have no recovered authoritative prompts and cannot be used for target-style accuracy scoring. New prompt-provenance-complete Gemini Web cases are required.
- Safe defaults: dataset access, llama.cpp build, model download/server start and inference are all disabled. Kaggle accelerator metadata is absent. Initial pilot is limited to four cases. The 9.5 threshold and hard gates are unchanged; human approval remains mandatory.
- Kaggle account UI showed GPU T4 x2 selectable with 30 hours remaining. The user cancelled the activation prompt, so no GPU session was started.
- Results are written as blind JSONL predictions and a summary for manual local import. No direct Gemini/Vertex API, Hindsight, PostgreSQL, tunnel or local-PC callback is used. No automatic prompt rewrite or production promotion is authorized.
- Validation: notebook JSON PASS; all eight Python code cells compile; safe defaults PASS; input template JSON PASS; local llama-server help confirms the planned flags. Local PIL helper runtime test was not possible because Pillow is not installed in Windows Python; no package was installed. The notebook has not been run on Kaggle.
- Local Qwen remains active at 127.0.0.1:65341, PID 8668. No model weights downloaded, Kaggle GPU session started, Kaggle API token configured, private images/prompts uploaded, Hindsight/PostgreSQL modified, production code changed, or Git staging/commit/push/deployment performed.
- Progress record: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261128-Kaggle-Notebook-Prep.md.
- Confirmed canonical prompt sources: lib\engine\prompts\master-v3-single.ts exports MASTER_PROMPT_V3_SINGLE version 937986cd16c9; C:\Users\IC\Downloads\dmh-promptversion-export (1).json is the canonical hairstyle prompt export; lib\rnd\prompt-catalog.ts owns the exact ACTIVE/DRAFT selection and composition logic. Canonical Downloads JSON and bundled runtime JSON are byte-identical at SHA-256 D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA. Master prompt content SHA-256: 879d19801497f7b4eb4b65461ee797e594500021bf1de3c5481ec25efda0a2b4.
- Verified the prompt-to-browser path read-only: autonomous-enqueue calls generateAutonomousPrompt; that calls buildRndPromptFromExport; built.prompt is persisted as job.currentPrompt; the worker submits that same currentPrompt unchanged to Gemini Web after verifying the 4 Neon browser option. The sidecar is written from that exact string after capture, and the exporter recompiles promptKey + export version and requires byte-for-byte equality.
- Implemented lib\rnd\kaggle-export.ts, scripts\export-kaggle-gemini-cases.ts and scripts\test-kaggle-gemini-export.ts. Updated tools\rnd-worker\worker.ts to write a best-effort local capture sidecar after a successful Gemini Web capture. Sidecars retain exact prompt/hash, master/export fingerprints, promptKey, hairstyleId, export version ID/number and ACTIVE/DRAFT status, source/generated paths, dimensions and hashes, attempt/refinement state, timestamps, and Gemini Pro Image 3 user-declared label plus verified 4 Neon browser option.
- Exporter only accepts exact first-attempt, unrefined V3_SINGLE + export-catalog compositions. It rejects ambiguous/missing prompt provenance, hash mismatches, path traversal, unsupported images and duplicate case IDs. It groups by source-image SHA-256, requires explicit PILOT/HOLDOUT split, defaults to four cases and dry-run, never overwrites an existing output folder, and does not upload to Kaggle.
- Tightened Kaggle notebook/template: requires master prompt SHA, exact prompt composition verification, no refinement, attempt 1, export version ID/status, source group hash and 4 Neon execution metadata. Updated Q6_K alias to dmh-ministral-3-14b-q6k and prompt limit to 30000. All four run switches remain False; Kaggle accelerator metadata remains absent.
- Existing worker output path: C:\Users\IC\AppData\Local\DraftMyHair\RND\issue71-output. It contains four older Gemini capture images dated November 12, 13, 14 and 20, before the two-source prompt integration completed November 26. No capture sidecars exist; these old images are excluded. Exporter dry-run correctly reports 0 eligible cases and creates no dataset.
- Verification: synthetic exporter tests PASS (including ACTIVE/DRAFT preservation, prompt/image SHA-256, tampered image, prompt tampering, path traversal, attempt-2 exclusion, dry-run and no-overwrite); existing prompt-catalog regression PASS; worker mocked profile/browser/Hindsight suite PASS (9 tests, 0 failures); worker TypeScript check PASS; root TypeScript check PASS; notebook JSON and all eight Python code cells PASS; strict provenance/safe-default checks PASS; git diff --check PASS (line-ending warnings only).
- Runtime state unchanged: local Qwen llama-server still listens on 127.0.0.1:65341 (PID 8668); no R&D worker process is running. No Kaggle GPU session, model download, Kaggle upload, API token setup, Hindsight/PostgreSQL write, production change, Git staging/commit/push or deployment occurred.
- Progress record: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261128-Gemini-Capture-Exporter.md.
- Exact next step: run one new first-attempt, unrefined Gemini Web/Chrome R&D job through the existing worker using the authoritative V3_SINGLE + selected hairstyle export prompt. The worker will write its sidecar automatically. Then run the exporter dry-run and review the exact cases. Only after approved/consented samples are selected should a local four-case dataset be written; Kaggle upload and GPU T4 x2 activation remain separate explicit steps.


## Execution attempt — 2026-11-28 — blocked before generation

The user approved proceeding with one new Gemini Web R&D test case. Before starting the worker, the isolated Preview database and producer configuration were inspected read-only.

Confirmed isolated database identity from the branch-scoped Vercel Preview variables:
- Neon project: flat-block-22639366
- Branch: br-summer-forest-b8qqkw44
- Database: dmh_rnd
- Role: dmh_rnd_app
- Expected endpoint host: ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech
- This is the dedicated R&D database, not the archived production branch.

Current database inventory:
- RnDJob: 2 total — one QUEUED, one FAILED
- RnDAsset: 2 total — one SOURCE and one GENERATED
- RnDCampaign: 1
- active admin users: 0
- active Italian Bob hairstyle record: 1 (promptKey italian-bob)

The only queued job is issue71-authfix-e2e-20261120-j1, queued 2026-11-20, with targetKey issue71-authfix-e2e-italian-bob-20261120. This is an old E2E job and its target key is not the canonical prompt key italian-bob; it is not eligible for the new exact prompt-provenance contract. The other job, issue71-authfix-e2e-20261120-j2, is FAILED.

The branch-scoped Vercel Preview environment has no RND_PRODUCER_TOKEN and no RND_PRODUCER_USER_ID. The producer endpoint therefore cannot create a new job. The R&D database has no active admin users, so the admin run-builder path is unavailable. A stale RND_WORKER_ISOLATED_JOB_ID Preview variable currently points to the FAILED j2 job and must be reviewed before the next isolated run.

The local worker is configured for one-shot operation (RND_WORKER_ONCE=1) but was NOT started. Starting it now would claim the old queued November 20 job. No Gemini generation was submitted and no generation allowance was consumed. The local Hindsight service is currently not running; the existing Qwen llama-server remains running on port 65341. No local service was started or stopped.

Do not bypass the producer/admin authorization boundary with direct SQL inserts or by repurposing the old queued job. Next step requires user approval to provision a branch-scoped producer credential and producer identity (or the user to provide an already-authorized producer/admin path), then create a fresh target with targetKey=italian-bob, verify the exact V3_SINGLE + export-catalog prompt, update/review the one-job allowlist, and only then start the one-shot worker.


## Safety correction — execution plan re-audited before provisioning

The earlier proposal to provision producer credentials and redeploy was premature. A deeper read-only audit of the exact producer, worker-claim, retry-policy and Hindsight runtime code found additional blockers. No credentials, Preview environment variables, deployments, database rows or worker processes were changed after the user's approval.

Verified facts:
1. RND_WORKER_ISOLATED_JOB_ID is present in the branch-scoped Preview environment, but a repository-wide source search returned zero code references. It is NOT an implemented job allowlist.
2. app/api/rnd/worker/claim/route.ts claims the newest eligible QUEUED job globally (orderBy queuedAt desc); it does not filter by a configured job ID. The old Nov 20 E2E job remains QUEUED. A new job would probably sort ahead of it, but this is not a hard per-job isolation guard.
3. Preview RND_MAX_GENERATION_ATTEMPTS is currently 4. Local RND_WORKER_ONCE=1 means one job-processing loop, not a durable one-generation cap. The new job would inherit the Preview generation budget unless this is explicitly bounded to 1.
4. The worker calls initializeLocalHindsight() and verifyLocalHindsight() before claiming any job. Hindsight is currently offline. The worker cannot proceed until local Hindsight is healthy.
5. The local Hindsight startup preflight explicitly refuses to start its pinned Gemma 4 E4B Vulkan sidecar while the existing Qwen llama-server is active. Qwen is currently running at 127.0.0.1:65341. Model/Hindsight runtime sequencing must be resolved using the existing tested switch procedure; do not stop Qwen or start Gemma blindly.
6. The existing autonomous producer endpoint uploads the source image to private Vercel Blob (put(...)) and persists job state in the isolated Neon Preview database. This is not a fully local source-image pipeline. This data movement must be made explicit before selecting/uploading a source fixture.
7. generateAutonomousPrompt calls buildRndPromptFromExport(targetKey); the supplied instruction is used for optional research planning/diagnostics and does not rewrite the composed prompt. The worker later submits the persisted currentPrompt. The exact prompt-composition design itself remains correct.
8. The producer auth helper checks RND_PRODUCER_TOKEN; RND_PRODUCER_USER_ID is stored as the campaign's createdByUserId attribution string. It is not a user-authentication mechanism. Do not invent a human/admin identity.

Safe next plan before any Gemini generation:
- Decide whether private Vercel Blob storage of the source fixture is acceptable for this isolated R&D test; if not, do not use the current producer route.
- Resolve the local Hindsight/Qwen/Gemma sequencing with the existing runtime scripts and verify both the worker's startup dependencies and local QA availability without changing the current active model blindly.
- Add a real claim-time job-ID allowlist (or an equivalently hard, verified isolation mechanism) rather than relying on the unused Preview environment variable.
- Set and verify a one-attempt generation budget for the new job.
- Only then provision the branch-scoped producer token, use an explicit service attribution ID (not a fabricated person), create a fresh canonical italian-bob job, verify its exact compiled prompt and source checksum, and start one controlled worker run.

The earlier statement that the unused environment variable constituted a one-job allowlist is withdrawn. No Gemini generation has been submitted and no generation allowance has been consumed.


## 2026-11-28 update — one-job isolation and local runtime safeguards implemented

Code changes completed locally on branch rnd/agent-learning-deerflow-v1; no commit, push, or deployment.

Worker isolation:
- Added lib/rnd/worker-job-scope.ts. Vercel Preview worker claims fail closed when RND_WORKER_ISOLATED_JOB_ID is missing or malformed; when present, the exact ID is enforced.
- Applied the same job-scope check to claim, heartbeat, release, submission, source download, artifact upload/download, report, refinement, and worker-status job references.
- Claim cleanup and both queued/expired-lease candidate queries now include the exact configured job ID. Existing queued jobs outside the configured ID cannot be claimed or marked over-budget by this worker.
- Source download now requires jobId, claimGeneration, and the worker ID; it verifies the active lease and that the asset is exactly the source asset attached to that job.
- The current Preview RND_WORKER_ISOLATED_JOB_ID still points to the old FAILED j2 job. This is intentionally fail-closed until a fresh job ID is created and the Preview variable is updated. The old QUEUED j1 job remains untouched.

Durable one-generation cap:
- Added RND_PRODUCER_MAX_GENERATION_ATTEMPTS as a producer-only cap, validated to be between 1 and the global RND_MAX_GENERATION_ATTEMPTS.
- Producer-created jobs persist this value in maxGenerationAttempts. Setting it to 1 before creating the test job gives that job a durable one-generation ceiling without lowering the global budget or rewriting existing jobs.
- This new Preview variable has not yet been configured; no environment variables were changed.

Hindsight/Qwen/Gemma sequencing:
- Worker runtime now stops only ownership-verified Hindsight/Qwen/Gemma processes before changing the exclusive local model slot.
- Worker startup starts or reuses the local Hindsight API/PostgreSQL/Gemma session and verifies its local health/bank before claiming work.
- Before Qwen visual QA or prompt-optimizer Gemma use, the worker stops the exact owned Hindsight session. Before outcome retention it starts/reuses Hindsight, verifies the persisted outcome, then stops Hindsight and restores Qwen in a finally-safe path. Worker shutdown also attempts to restore Qwen.
- Added a fail-closed llama-server exclusivity check to D:\HindsightLocal\start-rnd-hindsight-local.ps1 when no active owned Hindsight session is being reused. It refuses to start a second local model server.
- PowerShell parser checks passed for the modified Hindsight startup/stop scripts and Qwen/Gemma ensure/stop scripts.

Verification:
- Worker job-scope and producer-budget tests PASS.
- Claim-route isolation tests PASS; missing/malformed Preview scope causes no database query, and every claim discovery query is scoped to the exact ID.
- Source-route isolation tests PASS; exact job, target source asset, and active lease are enforced.
- R&D budget/retry mocks PASS.
- Local runtime coordinator tests PASS, 4/4.
- Local Qwen QA tests PASS, 2/2.
- Worker profile/browser/Hindsight suite PASS, 9/9.
- QA hard-gate suite PASS, 45 assertions.
- Prompt-catalog regression PASS.
- Kaggle exporter regression PASS.
- Worker TypeScript and root TypeScript checks PASS.
- git diff --check PASS.
- Pinned Hindsight Gemma model/server SHA-256 and environment-precedence checks PASS. No processes or services were started/stopped during these read-only preflights.

Live local runtime smoke attempt:
- The ownership-verified Qwen process was stopped, then the Hindsight startup script refused to start because C:\Users\IC\.pg0\instances\hindsight\data\postmaster.pid already exists and explicitly preserves the cluster for operator review.
- Read-only checks: marker PID 3236 does not exist; no postgres.exe process exists; port 5432 has no listener; pg_ctl status reports "no server running"; marker timestamp is 2026-11-26T08:51:34Z and its data-directory/port entries match the expected local cluster.
- The marker was NOT deleted, renamed, or modified. Hindsight/PostgreSQL were not started. The cleanup path ran, and Qwen was successfully restored to 127.0.0.1:65341 (current process PID 10060).
- This remains an operator-review blocker. Do not bypass it or remove the marker automatically.

No Gemini generation, producer credential provisioning, Vercel environment change, deployment, database row write, source-image upload, or Kaggle connection occurred. No generation allowance was consumed.

Remaining before the one-image test:
1. Operator approval to archive the verified-stale PostgreSQL marker (rather than delete it) and retry the local Hindsight smoke.
2. Explicit approval of the producer's private Vercel Blob source-image storage, or a separately scoped local-only source transport.
3. Preview deployment of the tested code, a fresh producer-authenticated canonical italian-bob job with RND_PRODUCER_MAX_GENERATION_ATTEMPTS=1, then updating RND_WORKER_ISOLATED_JOB_ID to that exact job ID before starting the one-shot worker.


## 2026-11-28 follow-up — stale PostgreSQL marker archived; Hindsight retry RAM-gated

User explicitly authorized archiving the reviewed stale marker and retrying the local Hindsight smoke.

Marker archive:
- Rechecked exact marker contents: PID 3236, data directory C:\Users\IC\.pg0\instances\hindsight\data, port 5432; marker last-write time 2026-11-26T08:51:34.445Z.
- Reconfirmed PID 3236 absent, no postgres.exe process, no listener on 5432, and pg_ctl status = "no server running".
- Archived by same-volume atomic rename, preserving the file rather than deleting it:
  C:\Users\IC\.pg0\instances\hindsight\data\postmaster.pid.stale-archive-20261128T133839944Z
- Verified archived SHA-256: 6DAB9749C081460F623D757485A8EEDBD85EDFFC6F4833D4E5D332B9D8E9A276. Original postmaster.pid path is absent. Database data directory was not modified.

Hindsight retry:
- Ownership-verified Qwen PID 10060 was stopped; no prompt-optimizer Gemma owner/process existed.
- Pinned Gemma model/server and Hindsight environment preflights passed.
- Hindsight startup advanced past the stale-marker gate but failed the Vulkan sidecar RAM admission: 7.34 GB available versus the configured 8.0 GB startup minimum. The threshold was not bypassed and no llama-server Gemma sidecar was started.
- The startup transaction rolled back the current-invocation PostgreSQL process; cleanup reported current-invocation-owned-processes-stopped.
- The actual inference/health integration smoke script did not run because startup did not complete. No Hindsight memory/test data was created.
- Final verification: zero postgres.exe processes, zero Hindsight API processes, zero Hindsight/Gemma listeners on 5432/8888/61999/55305, and zero Hindsight ownership records.

Qwen restoration:
- Pinned Qwen restored and independently verified: PID 13864, loopback port 65341, alias Qwen3VL-8B-Instruct, 37/37 GPU layers offloaded.
- Live process executable, command line, start time, model/projector/server hashes and unique port ownership matched its owner record; /v1/models returned the expected alias.
- Free RAM after restoration: 7.58 GiB, above the Qwen 3.25 GiB hard floor.
- The temporary orchestration PowerShell process was terminated after confirming all steps had finished; Qwen remained healthy afterward.

No Gemini image generation, Vercel environment changes, deployment, producer job creation, Blob upload, Kaggle connection, or Hindsight memory write occurred. The private Vercel Blob source-image approval remains outstanding.

Next action: retry the Hindsight/Gemma smoke only when available physical RAM is at least 8.0 GB while preserving the configured threshold. Do not terminate unrelated applications or lower the threshold automatically.


## 2026-11-28 follow-up — Hindsight/Gemma local inference and integration smoke PASS

- Live Windows memory check at 19:03 PKT showed 8.92 GiB available / 15.92 GiB total. A second preflight before startup showed 8.85 GiB. The configured 8.0 GiB startup minimum was met; threshold was not lowered.
- Revalidated the preserved stale PostgreSQL marker archive at C:\Users\IC\.pg0\instances\hindsight\data\postmaster.pid.stale-archive-20261128T133839944Z. SHA-256 remains 6DAB9749C081460F623D757485A8EEDBD85EDFFC6F4833D4E5D332B9D8E9A276; original postmaster.pid path remains absent.
- Verified the existing Qwen owner/process/start-time/executable/command line/port 65341/model alias/GPU offload and pinned hashes, then stopped only the recorded Qwen PID 13864. No prompt-optimizer Gemma owner record existed.
- Hindsight startup completed READY using the pinned Gemma4-E4B-it-Q4_0 model and llama.cpp Vulkan sidecar. First startup invocation 93d0b824-ed15-4306-ba76-edec1863b4d3: PostgreSQL PID 2708, API PID 11232, model PID 3236. Startup readiness confirmed DB connected and model alias gemma4-e4b-it.
- The repository's existing test-rnd-hindsight-local.ps1 exited FAIL with HTTP 404 before producing inference evidence. Inspection shows its first model-server probe requests GET /openapi.json from the llama.cpp server; this preflight is not a supported model-server endpoint. Its finally block reported STOPPED_CLEAN twice, with no remaining listeners or ownership records. The script was not modified.
- A second clean Hindsight startup (invocation f946c6b5-9025-4846-8789-febadca38b86; PostgreSQL PID 7304, API PID 6236, model PID 15944) was followed by direct checks against the supported endpoints:
  - POST http://127.0.0.1:61999/v1/chat/completions returned exactly HINDSIGHT_LOCAL_INFERENCE_OK. Gemma alias gemma4-e4b-it; 432 ms; 36 total tokens (24 prompt, 12 completion).
  - GET http://127.0.0.1:8888/health/ready returned status healthy and database connected.
  - GET /openapi.json on the Hindsight API confirmed /v1/default/banks/{bank_id}/health/llm exists.
  - Authenticated POST /v1/default/banks/draftmyhair-rnd/health/llm returned HTTP 200. retain, consolidation, and reflect all reported ok=true and status=connected (approximately 109 ms each).
  - Manual evidence saved to D:\HindsightLocal\logs\local-live-verification-manual-20261128.json. TestDataCreated=false; no memory/test data written.
- Stopped the second Hindsight invocation with stop-hindsight.ps1; result STOPPED_CLEAN.
- Restored Qwen using the pinned Ensure-Qwen3VL-QA.ps1 script. Final verification: PID 17380, port 65341 uniquely owned, alias Qwen3VL-8B-Instruct responds, owner/process/start-time/executable/command line match, model/projector/server hashes match, 37/37 GPU layers offloaded, 8.83 GiB free RAM (above Qwen 3.25 GiB floor).
- Final cleanup verification: zero postgres.exe processes, zero Hindsight API processes/children, zero Gemma sidecars, zero listeners on 5432/8888/61999/55305, and zero Hindsight ownership records. Qwen remained healthy.
- Both project-state copies were updated and hash-verified identical. Progress log updated.
- No Gemini image generation, Vercel environment changes, deployment, job creation, Blob upload, Kaggle connection, or Hindsight memory write occurred. Private Vercel Blob source-image approval remains outstanding.
- Note for future: the local inference and integration checks passed via supported endpoints; the existing smoke script has a stale model-server OpenAPI preflight (HTTP 404) and should be corrected separately before treating that script itself as green. No script/code change was made during this run.


## 2026-11-29 — corrected local Hindsight/Gemma smoke script; live smoke PASS; Qwen restored

Scope: repair only the unsupported llama.cpp model-server OpenAPI preflight in D:\HindsightLocal\test-rnd-hindsight-local.ps1, run the guarded local smoke, and restore Qwen. No repository application code or production code was changed.

Script repair:
- Original SHA-256: DED6605A0C3D1EAE3F15146783D826CAFA958B28B3E2BBF3D9E39ECC773B5891.
- Created exact backup: D:\HindsightLocal\test-rnd-hindsight-local.ps1.pre-model-api-openapi-fix-20261129-110554.bak (SHA-256 matches original).
- Patched D:\HindsightLocal\test-rnd-hindsight-local.ps1; new SHA-256: B9FEFCF4EBED80E0B6283936ED3D31CA85F62D1D623DDF557907AD0958775DE8.
- Removed GET /openapi.json against the llama.cpp sidecar. Replaced it with GET /v1/models and a unique exact match against local-session.json ModelAlias. The actual POST /v1/chat/completions inference check remains.
- Preserved the valid Hindsight API GET /openapi.json check on 127.0.0.1:8888, authenticated POST /health/llm check, health/database checks, evidence output, double ownership-safe shutdown, and cleanup assertions.
- PowerShell parser: 0 errors. Eight focused static assertions PASS. No dedicated Hindsight smoke-script test harness exists in D:\HindsightLocal\tests (that directory contains disposable PostgreSQL lifecycle fixtures); no unrelated test framework or new test file was added.

Live run:
- Pre-start live RAM: 9.18 GiB; configured 8.0 GiB startup floor met without changing it.
- Archived PostgreSQL marker verified unchanged: C:\Users\IC\.pg0\instances\hindsight\data\postmaster.pid.stale-archive-20261128T133839944Z, SHA-256 6DAB9749C081460F623D757485A8EEDBD85EDFFC6F4833D4E5D332B9D8E9A276. Original postmaster.pid path remains absent.
- Hindsight startup READY, invocation 26802f64-28d4-48f6-b462-3004aabbef9d: PostgreSQL PID 10564, API PID 8860, Gemma Vulkan sidecar PID 17980.
- Corrected smoke script PASS. Gemma POST /v1/chat/completions returned HTTP 200 and exact response HINDSIGHT_LOCAL_INFERENCE_OK in 418 ms (36 total tokens).
- Hindsight GET /health/ready: healthy; database connected.
- Authenticated POST /v1/default/banks/draftmyhair-rnd/health/llm: HTTP 200; retain, consolidation, reflect all ok=true/status=connected.
- TestDataCreated=false. No Hindsight memory or test data was written.
- Script shutdown and repeated shutdown both returned STOPPED_CLEAN. Zero remaining listeners and zero remaining Hindsight ownership records.
- Evidence read-back: D:\HindsightLocal\logs\local-live-verification.json, Result=PASS.

Qwen restoration and final checks:
- Qwen restored using the existing Ensure-Qwen3VL-QA.ps1; PID 14368, loopback port 65341, alias Qwen3VL-8B-Instruct.
- Owner record, process start time, executable path, command line, unique port ownership, API alias, pinned model/projector/server SHA-256 values, and 37/37 GPU layer offload all verified.
- Free RAM after Qwen restoration: 8.6 GiB at final runtime verification.
- Final cleanup: zero PostgreSQL processes, zero Hindsight API processes, zero Gemma sidecars, zero Hindsight listeners on 5432/8888/61999/55305, and zero Hindsight ownership records. Qwen API healthy.
- Archived PostgreSQL marker hash unchanged; original marker absent.
- Both project-state copies were updated and read-back hash-verified identical.

Not done: no Gemini generation, no Vercel environment changes, deployment, job creation, source-image upload, Kaggle connection, production changes, or Hindsight memory writes. Private Vercel Blob source-image approval remains outstanding. Existing producer/job-isolation/deployment blockers remain separate from this local smoke task.

Next local R&D task from the authoritative plan: inventory existing D: benchmark images, paired source/result images, prompts and human labels to build a diverse local-only Qwen evaluation set. Do not begin the one-image hosted producer test until the remaining source-storage and producer/job-isolation approvals are resolved.


Daily progress record for this task: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261129-Hindsight-Smoke-Repair.md (created and read-back verified).


## 2026-11-29 — Qwen evaluation inventory completed (metadata-only)

- Inventory folder: D:\DMH-RND-LocalQA\Experiments\LocalQwen-Evaluation-Inventory-20261129-v1.
- Contents: README.md, pair-inventory.csv (35 rows), source-only-pool.csv (19 rows), prompt-source-inventory.csv (4 rows), inventory-summary.json. All five outputs were read-back verified and SHA-256 fingerprinted.
- D:\models contains 180 JPEGs (179 unique hashes, one duplicate group) and 19 PSDs. D:\model testing contains 19 originals, all exact matches to D:\models; it is not an independent holdout.
- PSD audit: 19 PSDs parsed, 19 source-background copies, 19 composites, 25 generated variants, 6 hidden alternatives, 16 source groups. 14 historical pairs selected in the held-out pack have complete files and manifest-matching hashes, but no recovered original prompts and no human labels.
- The held-out pack has 20 primary cases: 14 historical candidates, 4 synthetic non-hair controls, 2 unchanged-image known controls. Six hidden PSD alternatives remain exploratory. Five PSD variants are not in the pack (three duplicate source groups, one beard collage, one beard-shave task).
- Four synthetic controls have generated hashes matching but manifest source hashes do not match the referenced source paths. All four are blocked pending source-provenance resolution and human confirmation.
- Both reviewer CSVs have 20 rows, no reviewedAt timestamps and all identity/hair-only labels UNCERTAIN. The legacy 25-row PSD adjudication queue is entirely pending. The 19 Qwen source annotations are machine-generated and pending human review, not labels.
- J2 is the only independent reference and only for parting=centre_or_near_centre_fails. Repeated Qwen/Gemma runs are not independent cases. The synthetic mannequin group has three legacy Gemini outputs; one Account01 manual-review JSON conflicts with the captured image.
- Current prompt sources verified: MASTER_PROMPT_V3_SINGLE version 937986cd16c9, content SHA-256 879d19801497f7b4eb4b65461ee797e594500021bf1de3c5481ec25efda0a2b4, plus canonical Downloads JSON SHA-256 D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA. Downloads, runtime bundle and D-drive copy are byte-identical. scripts/test-kaggle-gemini-export.ts PASS.
- Worker output has 32 older images (2026-11-12 to 2026-11-20), zero capture sidecars and zero cases eligible for the strict Kaggle exporter.
- Qwen healthy at PID 14368 / port 65341, alias Qwen3VL-8B-Instruct, 37/37 GPU offload, 9.02 GiB available RAM. Hindsight/Gemma/PostgreSQL stopped with zero leftover processes/listeners/ownership records.
- No source assets copied or modified. No Qwen inference, Gemini generation, Kaggle connection/upload, Vercel/deployment, production changes or Hindsight writes occurred.
- Progress record: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261129-Qwen-Evaluation-Inventory.md.
- Next step: two independent human reviewers adjudicate the 14 historical pairs for non-target-style criteria; recover original prompts before target-style scoring; resolve four synthetic source-hash mismatches; re-review the conflicting Account01 mannequin output. Keep all splits source-group-aware.


### Diversity coverage — 2026-11-29 inventory addendum
- D:\models: 155 portrait JPEGs, 25 landscape JPEGs.
- D:\model testing: 18 portrait and 1 landscape original; one low-resolution 900x1600 image.
- The 14 primary historical pairs contain 13 portrait and 1 landscape case. Recorded task labels: 7 hairstyle, 4 unclassified-root, 2 bald, 1 hair color. These labels are descriptive metadata, not adjudicated ground truth.


## 2026-11-29 update â€” Qwen evaluation remediation and provenance correction

- Created additive review package: D:\DMH-RND-LocalQA\Experiments\LocalQwen-Evaluation-Remediation-20261129-v1. It includes two independent reviewer templates, 14 per-case comparison sheets, four contact sheets, pair/hash verification, prompt-provenance assessment, synthetic-control hash reconciliation, reviewer protocol and progress log.
- Reverified the authoritative prompt pipeline with the existing verifyKagglePromptSources() function: MASTER_PROMPT_V3_SINGLE version 937986cd16c9; master content SHA-256 879d19801497f7b4eb4b65461ee797e594500021bf1de3c5481ec25efda0a2b4; canonical JSON SHA-256 D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA. The runtime bundle and D-drive JSON copy match the canonical Downloads export byte-for-byte.
- A second Downloads export named dmh-promptversion-export.json without (1) has a different SHA-256 (8B7D59603F084AE94B0A3B308740CE3A2F0B5DE3AB359CD9A8DFDE2EC66D35FF). Use only the canonical dmh-promptversion-export (1).json specified above.
- Recomputed raw source and generated-file hashes for all 14 historical candidates: 14/14 source files and 14/14 generated files match the original manifest. The 14 cases have 14 distinct source groups.
- All 14 source PSD projects are dated Aprilâ€“July 2026 and predate the 2026-11-26 V3+JSON two-source integration. Exact original generation prompts remain unrecovered. These historical pairs can be human-reviewed for integrity criteria, but target-style accuracy remains NOT_SCORABLE_PROMPT_PROVENANCE_MISSING.
- CORRECTION: the earlier 2026-11-29 inventory statement that four synthetic-control source hashes were unresolved mismatches is withdrawn. The manifest source hashes for BENCH-015 through BENCH-018 are normalized model-input hashes, not raw source-file hashes. Reproducing the exact Sharp normalization matches all 4/4 manifest and prediction source hashes; all 4/4 raw generated-file hashes match the manifest. No source-path mapping error or source-file corruption was found. Human confirmation of the expected negative-control labels is still required.
- Human labels remain pending. Both new reviewer CSVs have blank criterion fields and PENDING_REVIEW status; no human approvals or model ground truth were invented. The original benchmark and inventory remain unchanged.
- No Qwen inference, Gemini generation, Kaggle connection/upload, GPU activation, model download, Hindsight write, production change, or service start/stop occurred. Only the new remediation package and these project-state copies were written.
- Next step: two independent human reviewers complete the 14 historical cases without seeing Qwen predictions; a third adjudicator resolves disagreements. For current V3+JSON target-style evaluation, create new first-attempt cases with complete provenance sidecars only after explicit user authorization. Maintain the 30-pair minimum / 50-preferred promotion gate and source-group-safe splits.
- Progress record: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261129-Qwen-Evaluation-Remediation.md.


## 2026-11-29 update — fresh Gemini Web batch prepared; blocked before upload/generation

- Prepared four-case pilot folder: D:\DMH-RND-LocalQA\Experiments\LocalGeminiWeb-FreshBatch-20261129-v1.
- Source selection used D:\models. Excluded the 14 historical PSD source groups and 19-image D:\model testing source-only pool; checked against 9 old worker source images using 8x8 grayscale average hashes (near-duplicate threshold <=5), with no near matches. Excluded one exact duplicate and landscape/small images; 136 unique portrait candidates remained.
- Four distinct source groups were selected. Four ACTIVE prompt records were matched: Butterfly Cut v1, Italian Bob v1, Blunt Lob v1, and Pixie with Side Fringe v2. Exact prompt text was compiled using the existing buildRndPromptFromExport() implementation and saved with per-case SHA-256 hashes.
- Frozen prompt fingerprints: MASTER_PROMPT_V3_SINGLE version 937986cd16c9, master content SHA-256 879d19801497f7b4eb4b65461ee797e594500021bf1de3c5481ec25efda0a2b4; canonical Downloads JSON SHA-256 D22E2759D476E41C0A5122D50E1B88F418E56E0BAFA150E74B475A26E7DDBFBA.
- Model roles recorded: Gemini Web 4 Neon generation; local Hindsight loopback-only recall/retention (advisory); local Gemma 4 E4B targeted refinement only when a QA defect and relevant Hindsight evidence exist; local Qwen3-VL-8B primary and adversarial final QA (same model family, not independent confirmation). Hindsight/Gemma/Qwen runtimes are switched sequentially by the worker.
- Read-only runtime snapshot: Qwen healthy at 127.0.0.1:65341, 9.26 GiB available RAM, Hindsight stopped, two Gemini profiles marked ACTIVE, worker configured one-shot. Live Gemini authentication/quota remains to be checked by worker.
- verify-pilot.mjs PASS: 4 source files/hashes verified, 4 distinct source groups, 4 compiled prompt hashes verified, canonical catalog hash verified, all prompt versions ACTIVE, zero generated image files.
- Batch folder contains README.md, candidate selector, pilot-candidates.json, pilot-manifest.json, four compiled prompts, compile/verification scripts. Progress log: D:\DMH-RND-LocalQA\Logs\RND-Progress-20261129-FreshBatch-Preparation.md.
- Not done: no source upload to private Vercel Blob or Gemini Web; no Gemini generation; no Qwen or Gemma inference; no Hindsight memory write; no Kaggle; no Production changes/deployment; no Git commit/push; no original images or prompt sources modified.
- Blocker: the existing worker requires an authenticated R&D producer job in the isolated Vercel Preview database and uploads each source to private Vercel Blob. The last authoritative Preview audit found no branch-scoped producer token/identity, no active R&D admin user, and RND_WORKER_ISOLATED_JOB_ID still pointing to an old FAILED job. Do not bypass the producer/controller boundary, reuse old jobs, or insert database rows directly.
- Next step requires explicit authorization for private Vercel Blob storage of the selected source photos and the R&D-only Preview producer/job/allowlist setup and deployment. Production must remain untouched.


## 2026-11-29 update — Hindsight/Gemma preflight PASS; Preview branch setup pending

### Model preflight
- Local Hindsight read-only target-scoped recall completed for all four pilot cases in bank draftmyhair-rnd. Each target returned zero prior evidence; memoryWrites=0. Hindsight was stopped after the pass. Evidence: Experiments\LocalGeminiWeb-FreshBatch-20261129-v1\hindsight-recall-preflight.json.
- Local Gemma4 E4B read-only prompt consistency audit completed for all four exact compiled V3_SINGLE + canonical JSON prompts. All four verdicts PASS. PromptMutationCount=0; refinementAppliedCount=0. Model alias gemma4-e4b-it, SHA-256 a555b900214b477d8880e7832e0b8925e139b0159640036b09fe472b6f2097f2, runtime context 4096 tokens. Evidence: preflight-model-audit.json.
- Qwen3-VL-8B was restored after the Gemma pass and is healthy at 127.0.0.1:65341. No visual QA has run because no generated images exist yet.
- The Gemma launch script was backed up before raising context to 4096. The worker's guarded lifecycle stops Qwen before Gemma and restores Qwen afterward; the Hindsight Gemma sidecar and optimizer runtime must never overlap.

### Code and tests
- Patched producer enqueue to require the dedicated RND Blob token and persist configuredProducerGenerationBudget() as maxGenerationAttempts (branch cap will be 1).
- Patched worker hello to validate the server-side finite job allowlist. The local worker no longer sends a client-supplied job ID; the allowlist remains authoritative in Preview.
- Scoped worker Preview DB identity gate to rnd/fresh-batch-preview-deploy.
- Updated lease-fence and worker-isolation tests to reflect local Hindsight recall and server-side allowlisting.
- Worker package check and profile/local-QA/runtime test suites passed.
- 17 R&D unit/regression tests passed.
- Root TypeScript compilation, changed-file ESLint, and git diff --check passed.
- Repository-wide lint still reports pre-existing errors in unrelated files; changed source files passed targeted lint.

### Preview deployment sequence
- User explicitly authorized private Blob uploads and the R&D-only Preview producer/job/allowlist setup and deployment.
- The dedicated Neon R&D connection identity was verified via Neon: project flat-block-22639366, branch br-summer-forest-b8qqkw44, database dmh_rnd, role dmh_rnd_app, expected pooled endpoint ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech. No Vercel environment variables have been created yet.
- Vercel requires the Git branch to exist remotely before branch-scoped environment variables can be created. The branch rnd/fresh-batch-preview-deploy is prepared locally but not yet pushed.
- The existing private R&D Blob credential RND_BLOB_READ_WRITE_TOKEN is branch-scoped to the superseded rnd/agent-learning-deerflow-v1 branch. It will be moved to the fresh batch branch after push; the superseded branch will no longer own that credential. The producer route uses this explicit RND token, not the general BLOB_READ_WRITE_TOKEN.
- An empty private Blob store store_y3z44z1RclC78nFN (region bom1) was created without project connection or credentials and remains unused with zero objects. A connected-store attempt was blocked by the project's existing global Preview BLOB_READ_WRITE_TOKEN; no existing project environment variables were changed.
- No active human admin account is required by the current producer route; it uses the explicit service attribution label rnd-producer-service. Do not create or impersonate a user account.
- Next: commit and push rnd/fresh-batch-preview-deploy; create branch-scoped Preview DB/service/blob/budget variables; deploy and verify identity/hello; enqueue four jobs through the authenticated producer API with maxGenerationAttempts=1; set the finite four-job allowlist; then run the one-shot worker.

### Still not performed
- No source-image upload, Gemini Web generation, or Qwen visual QA.
- No Gemma refinement (audit only) and no Hindsight memory writes (read-only recall only).
- No Kaggle, paid GPU, Production changes/deployment, or Git push yet.
- No source photographs, historical benchmark assets, canonical prompt export, or PSDs modified.
