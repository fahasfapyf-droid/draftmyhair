import { spawn } from "node:child_process";

const POWERSHELL = process.env.SystemRoot
  ? process.env.SystemRoot + "\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
  : "powershell.exe";

const SMOL_ENSURE_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\SmolVLM2-IndependentQA\\Ensure-SmolVLM2-IndependentQA.ps1";
const SMOL_STOP_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\SmolVLM2-IndependentQA\\Stop-SmolVLM2-IndependentQA.ps1";
const QWEN_ENSURE_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\Qwen3VL-QA\\Ensure-Qwen3VL-QA.ps1";
const QWEN_STOP_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\Qwen3VL-QA\\Stop-Qwen3VL-QA.ps1";
const GEMMA_ENSURE_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\GemmaPromptOptimizer\\Ensure-Gemma4-E4B-PromptOptimizer.ps1";
const GEMMA_STOP_SCRIPT = "D:\\DMH-RND-LocalQA\\Runtime\\GemmaPromptOptimizer\\Stop-Gemma4-E4B-PromptOptimizer.ps1";
const HINDSIGHT_START_SCRIPT = "D:\\HindsightLocal\\start-rnd-hindsight-local.ps1";
const HINDSIGHT_STOP_SCRIPT = "D:\\HindsightLocal\\stop-hindsight.ps1";

export class LocalModelRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalModelRuntimeError";
  }
}

async function runScript(scriptPath: string, description: string, timeout = 240_000) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(POWERSHELL, [
      "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath,
    ], {
      windowsHide: true,
      // Runtime scripts launch long-lived owned services. Ignore inherited stdio
      // so descendants cannot keep this orchestration process's pipes open.
      stdio: "ignore",
    });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new LocalModelRuntimeError(
        description + " exceeded its " + timeout + "ms startup/shutdown deadline; inspect the local runtime logs.",
      ));
    }, timeout);
    child.once("error", (error) => {
      finish(new LocalModelRuntimeError(description + " could not be started: " + error.message));
    });
    child.once("close", (code, signal) => {
      if (code === 0) finish();
      else finish(new LocalModelRuntimeError(
        description + " exited with code " + String(code) +
        (signal ? " (signal " + signal + ")" : "") +
        "; inspect the local runtime logs.",
      ));
    });
  });
  console.log(description + " ready.");
}

export async function stopLocalHindsightRuntime() {
  await runScript(HINDSIGHT_STOP_SCRIPT, "Local Hindsight shutdown", 120_000);
}

/**
 * Release the exclusive local model slot without terminating a process owned
 * by the wrong runtime. Hindsight owns its own Gemma sidecar; the standalone
 * Gemma optimizer owns a separate PID record. If Hindsight correctly refuses
 * to stop while the optimizer owns the port, stop that exact optimizer owner
 * and retry the Hindsight stop. A mismatched owner still fails closed.
 */
async function stopOwnedModelSlot() {
  try {
    await stopLocalHindsightRuntime();
  } catch (hindsightStopError) {
    await runScript(GEMMA_STOP_SCRIPT, "Gemma optimizer shutdown", 60_000);
    try {
      await stopLocalHindsightRuntime();
    } catch {
      throw hindsightStopError;
    }
  }
  await runScript(GEMMA_STOP_SCRIPT, "Gemma optimizer shutdown", 60_000);
}

export async function ensureLocalHindsightRuntime() {
  await runScript(QWEN_STOP_SCRIPT, "Qwen runtime shutdown", 60_000);
  await stopOwnedModelSlot();
  await runScript(HINDSIGHT_START_SCRIPT, "Local Hindsight and Gemma runtime", 1_200_000);
}

export async function ensureLocalQwenRuntime() {
  await stopOwnedModelSlot();
  await runScript(QWEN_ENSURE_SCRIPT, "Qwen3-VL runtime");
}

export async function ensureLocalGemmaRuntime() {
  await runScript(QWEN_STOP_SCRIPT, "Qwen runtime shutdown", 60_000);
  await stopOwnedModelSlot();
  await runScript(GEMMA_ENSURE_SCRIPT, "Gemma 4 E4B prompt-optimizer runtime");
}

export async function stopPilotVisionRuntimes() {
  await runScript(SMOL_STOP_SCRIPT,"SmolVLM2 shutdown",60_000);
  await runScript(QWEN_STOP_SCRIPT,"Qwen shutdown",60_000);
}
export async function ensurePilotQwenRuntime() {
  await runScript(SMOL_STOP_SCRIPT,"SmolVLM2 shutdown",60_000);
  await ensureLocalQwenRuntime();
}
export async function ensurePilotIndependentRuntime() {
  await runScript(QWEN_STOP_SCRIPT,"Qwen shutdown",60_000);
  await stopOwnedModelSlot();
  await runScript(SMOL_ENSURE_SCRIPT,"SmolVLM2 independent QA",240_000);
}
