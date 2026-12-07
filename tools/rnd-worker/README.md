# Draft My Hair R&D Windows Worker

This is the server-backed Gemini Web execution worker for the local R&D pipeline. The worker runs on the Windows PC, launches visible Chrome with the persistent Gemini profile, executes the generation in Gemini Web, and reports the artifact back to the server for automated QA.

## Locked responsibilities

The worker is deliberately limited to execution:

1. authenticate to the R&D worker API with `RND_WORKER_TOKEN`;
2. atomically claim one server-side R&D job;
3. download and checksum the immutable original source;
4. open the persistent Chrome/Gemini session;
5. submit the server-provided `currentPrompt` unchanged;
6. capture the generated image;
7. upload the generated artifact;
8. report the attempt for server-side QA.

It does **not** perform QA, mutate prompts, create queue files, or touch production generation/credit APIs.

## First-time setup on the Windows worker PC

From the repository root:

```cmd
cd tools\rnd-worker
npm install
npx playwright install chromium
```

The worker uses one effective local Gemini profile registry selected by `RND_GEMINI_PROFILES_FILE` in `.env`. The interactive linker and worker both load that same `.env` file, so they cannot silently use different registries. The registry maps each logical account to a separate Chrome `--user-data-dir`; that directory is the authenticated Gemini Web session. It is array-based and supports multiple accounts without a hard-coded two-profile limit. Keep every `id` unique and every Chrome `directory` distinct. The worker never reads or stores Google passwords, cookies, or session tokens.

For two separately subscribed Google AI Pro accounts, configure two distinct Google logins and two distinct Chrome directories. Do not treat family-shared member logins as independent Gemini Web quotas when Google applies a shared family limit. Run `setup-gemini-profiles.cmd <profile-id>` to open only the selected account's isolated Chrome profile. Sign in manually, verify that it is the intended separately subscribed account, close that browser window, and confirm activation in the terminal. The linker marks the profile ACTIVE only after that explicit confirmation; otherwise it remains PAUSED. For example: `setup-gemini-profiles.cmd gemini-pro-02`.

The worker explicitly selects and verifies Gemini Web `4 Neon` (the `Deeper analysis` option in the current Gemini UI). It requires an exact visible model option and an unambiguous selected state; a generic "Pro" label or an absent model option is not accepted.

Profile state is stored locally in the path selected by `RND_GEMINI_PROFILE_STATE_FILE` and is not committed. The worker applies a local rolling-hour safety cap (default 30 generations/hour), a 2-minute minimum interval per profile, and a 5-hour quota re-check cooldown by default. Per-profile `hourlyLimit` and `minIntervalMs` override their defaults; environment overrides are `RND_PROFILE_HOURLY_LIMIT`, `RND_PROFILE_MIN_INTERVAL_MS`, and `RND_PROFILE_COOLDOWN_MS`. Gemini's live Usage Limits page remains authoritative; the local cooldown is only a re-check delay, not a claim about Google's exact reset time.

When the current assistant turn explicitly returns Gemini's image-generation quota rejection text and contains no image, the worker marks that profile EXHAUSTED and calls the R&D submission endpoint with `phase: "quota_blocked"`. The endpoint resets only the fenced, image-free reservation and requeues the same job without consuming a generation attempt. The worker then selects the next eligible ACTIVE profile. This rotation is processed before the one-shot exit check, so `RND_WORKER_ONCE=1` can safely retry the requeued job once with the next eligible profile. If all profiles are cooling down or locally ineligible, the worker leaves the job queued and exits safely in one-shot mode; continuous mode waits until a profile becomes eligible. If the result is ambiguous, an image/artifact exists, or a submission cannot be safely reconciled, the worker stops for operator reconciliation instead of generating a duplicate. Account restriction, policy, suspension, or access-denied errors mark the profile RESTRICTED and stop; they are never treated as quota exhaustion.

**Deployment requirement:** the updated `app/api/rnd/worker/submission/route.ts` must be deployed to the isolated R&D Preview before the worker can use `quota_blocked`. Do not deploy this route to Production.

Set these environment variables in the worker process:

```text
RND_API_BASE_URL=<approved exact isolated Protocol 2 Preview origin>
RND_WORKER_TOKEN=<Preview R&D worker token>
CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
```

Optional:

```text
DMH_GEMINI_PROFILE_DIR=C:\path\to\persistent\chrome-profile
DMH_RND_OUTPUT_DIR=C:\path\to\rnd-worker-output
RND_WORKER_ID_FILE=C:\path\to\.rnd-worker-id
```

Do not commit `.env`, the worker ID file, `profiles.json`, `profile-state.json`, generated images, or any Chrome profile.

## Transport-only connection test

For Milestone 1, use `start-rnd-transport.cmd`, not `start-rnd-worker.cmd`. The transport launcher forces `RND_WORKER_MODE=transport` before invoking the existing start command. `start.ts` then imports only `transport-worker.ts` and exits after one JSON receipt attempt. This path does not initialize Playwright/Chrome, Qwen, Gemma, or Hindsight and does not generate an image.

Do not launch it until the fresh-batch Preview has its verified Vercel OIDC context, `BLOB_READ_WRITE_TOKEN_STORE_ID` resolves to the private `dmh-rnd-artifacts` store, the live Neon identity is verified, and the Preview SQL table has been applied to that isolated database. The hosted transport API uses OIDC for Blob access; the Windows worker needs only the approved Preview origin and existing `RND_WORKER_TOKEN` in `.env`. Do not copy secrets into source control or chat.

## Isolated one-shot execution

For a controlled R&D test, use the single-job allowlist rather than relying on
RND_WORKER_ONCE=1 alone:

1. Set RND_WORKER_ISOLATED_JOB_ID in the **Preview** deployment environment
   to the exact ID of the newly created test job.
2. Set the same exact ID in tools/rnd-worker/.env, and set
   RND_WORKER_ONCE=1.
3. Keep the worker stopped until the Preview deployment is ready and the
   Preview database destination has been independently verified.

The worker sends the ID during the authenticated hello and claim requests.
The server requires an exact match with its own Preview environment setting.
In isolated mode, the claim transaction:
- considers only that ID while it is QUEUED and eligible;
- requires attemptCount = 0 and infrastructureRetryCount = 0;
- refuses the job if its first attempt already has a reservation;
- skips the global over-limit failure sweep; and
- never falls back to expired PROCESSING lease recovery.

A missing or mismatched ID is rejected before the claim transaction. If the
designated job is not fresh and eligible, the worker receives no job and exits
without claiming a different one. One-shot mode without the ID fails before
Chrome is launched. Do not configure this variable in Production.

## Run

```cmd
start-rnd-worker.cmd

or directly:

npm start
```

On startup the worker performs the `/api/rnd/worker/hello` handshake, then polls `/claim` every 10 seconds.

For the isolated R&D Preview deployment, set the server-side `RND_WORKER_ISOLATED_JOB_ID` to the exact authorized job ID. Preview claim requests fail closed if this value is missing or malformed. Claim, heartbeat, submission, source download, artifact upload/download, report, refinement, and worker-status job references are all checked against that same ID. Source downloads also verify the job's exact source asset and active lease. Do not put this server-side setting in the local worker `.env`.

To give a newly producer-created job a one-generation ceiling without lowering the global queue budget, set the Preview server variable `RND_PRODUCER_MAX_GENERATION_ATTEMPTS=1` before creating it. This value must be between 1 and `RND_MAX_GENERATION_ATTEMPTS`; the resulting limit is stored on the job and enforced by claim and report routes.

A claimed job receives a 120-second server lease. The worker renews the lease every 40 seconds while Gemini is running.

Every generation attempt is reported to `/report`. The server remains authoritative for attempt count and the two-attempt autonomous ceiling.

## Deployment Protection note

The Preview deployment currently has Vercel Authentication in front of it. The worker's application Bearer token is separate from Vercel Deployment Protection. For a long-running local worker, do not use a temporary shareable URL as the permanent transport credential. Configure an appropriate Vercel automation/trusted-source/exception mechanism before unattended operation; the worker code keeps the application-level Bearer token mandatory regardless.

## Local-only Hindsight memory

Hindsight is a local Windows dependency, not a hosted API:

- The worker reads the tenant key from D:\HindsightLocal\.env (or HINDSIGHT_LOCAL_ENV_FILE).
- It connects only to http://127.0.0.1:8888 and the draftmyhair-rnd bank.
- Startup stops only the exact owned Qwen/Gemma model processes, starts or reuses the owned local Hindsight API/PostgreSQL/Gemma session, and verifies the local health endpoint, database, and bank before claiming jobs.
- Recall, prior-outcome inspection, and synchronous outcome retention run directly from this worker.
- A completed report is retained locally and read back before the worker continues. A failed local retention stops the worker; there is no cloud fallback.
- Hindsight's Gemma sidecar has a separate ownership record from the prompt-optimizer Gemma server. Before Qwen visual QA or prompt-optimizer use, the worker stops only the exact owned Hindsight session; before retention, it starts or reuses that Hindsight session, then stops it and restores Qwen in a finally-safe path. If startup, retention, or Qwen restoration fails, the worker stops and preserves the error.
- The Vercel /hindsight-check route is retired. Vercel report and prompt-planning routes do not call Hindsight or receive its API key.
- The local Hindsight model, ONNX embeddings, and ONNX reranker stay on the Windows machine. The Cloudflare tunnel is not used for Hindsight memory traffic.

The worker .env may set HINDSIGHT_LOCAL_ENV_FILE=D:\HindsightLocal\.env, HINDSIGHT_LOCAL_API_URL=http://127.0.0.1:8888, and HINDSIGHT_LOCAL_BANK=draftmyhair-rnd. Do not copy the tenant key into the repository or Vercel environment.


## Local visual QA and model switching

The worker uses the pinned Windows Qwen3-VL-8B llama.cpp server for both visual QA stages. It builds one labelled comparison sheet from the source and generated image, calls the loopback OpenAI-compatible endpoint on 127.0.0.1:65341, and sends strict, schema-validated QA results plus checksums/provenance to the R&D report API. The API independently checks the source/generated asset checksums, image integrity, 9.5 hard gates and human-approval state.

Final verification is a separate adversarial second pass by the same Qwen model, not a different model family. It is not treated as independent confirmation. Human approval remains mandatory.

Gemma 4 E4B is text-only in its current --no-mmproj configuration. A separate, ownership-tracked Gemma sidecar serves local Hindsight; the prompt-optimizer Gemma process is not shared with Hindsight. The worker invokes the guarded Ensure scripts automatically:
- Before Ensure-Gemma4-E4B-PromptOptimizer.ps1, the worker stops the exact owned Hindsight session; the script then stops an owned Qwen server before starting/reusing prompt-optimizer Gemma.
- Before Ensure-Qwen3VL-QA.ps1, the worker stops the exact owned Hindsight session; the script then stops an owned Gemma prompt-optimizer server before starting/reusing Qwen.
- Qwen uses the existing Phase C runtime settings and pinned model/projector/server hashes. Both wrappers fail closed on unknown llama-server processes, owner mismatch or RAM admission failure.

Run the isolated local checks from the repository root:
- npm --prefix tools/rnd-worker run check
- npm --prefix tools/rnd-worker run test:local-qa
- npx tsx scripts/test-rnd-qa-hard-gate.ts
- npx tsx scripts/test-rnd-budgets.mock.ts
- npx tsx scripts/test-rnd-worker-job-scope.mock.ts
- npx tsx scripts/test-rnd-worker-claim-scope.mock.ts
- npx tsx scripts/test-rnd-worker-source-scope.mock.ts
- npm --prefix tools/rnd-worker run test:runtime

This remains local R&D only. Do not deploy these changes to production or connect Kaggle until the live Qwen inference and Qwen/Gemma switching checks are recorded in the R&D progress log.


### Live local smoke result (2026-11-27)

The pinned Qwen primary and final passes both returned 10/10 with non-empty visual explanations on an identical-image preservation fixture. The Qwen → Gemma 4 E4B → Qwen sequential switch also passed; Qwen was left running on loopback port 65341. This is a preservation smoke, not a full hairstyle-transformation benchmark. Complete a held-out positive/negative transformation benchmark with human-labelled results before connecting Kaggle or considering production use. Keep the 9.5 threshold unchanged.
