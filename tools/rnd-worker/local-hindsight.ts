import { readFile } from "node:fs/promises";
import { hindsightConfigurationStatus } from "../../lib/rnd/hindsight.js";

export {
  inspectRndOutcome,
  recallRndHistoryDetailed,
  retainRndOutcome,
} from "../../lib/rnd/hindsight.js";

const DEFAULT_ENV_FILE = "D:\\HindsightLocal\\.env";
const DEFAULT_BASE_URL = "http://127.0.0.1:8888";
const DEFAULT_BANK = "draftmyhair-rnd";

export function parseHindsightEnv(contents: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of contents.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    values[key] = value;
  }
  return values;
}

export function isAllowedLocalHindsightBaseUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.port === "8888" &&
      url.pathname === "/" &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

let initialized = false;

export async function initializeLocalHindsight(): Promise<{ bankId: string }> {
  if (initialized) return { bankId: process.env.HINDSIGHT_RND_BANK ?? DEFAULT_BANK };
  const envFile = process.env.HINDSIGHT_LOCAL_ENV_FILE?.trim() || DEFAULT_ENV_FILE;
  let contents: string;
  try {
    contents = await readFile(envFile, "utf8");
  } catch {
    throw new Error("Local Hindsight configuration file is unavailable; refusing to use any hosted memory service.");
  }
  const values = parseHindsightEnv(contents);
  const apiKey = values.HINDSIGHT_API_TENANT_API_KEY?.trim();
  if (!apiKey) throw new Error("Local Hindsight tenant key is missing from the local Hindsight configuration file.");

  const baseUrl = process.env.HINDSIGHT_LOCAL_API_URL?.trim() || DEFAULT_BASE_URL;
  if (!isAllowedLocalHindsightBaseUrl(baseUrl)) {
    throw new Error("Hindsight is restricted to http://127.0.0.1:8888; remote endpoints are forbidden.");
  }
  const bankId = process.env.HINDSIGHT_LOCAL_BANK?.trim() || DEFAULT_BANK;
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/i.test(bankId)) throw new Error("Local Hindsight bank identifier is invalid.");

  process.env.HINDSIGHT_API_URL = DEFAULT_BASE_URL;
  process.env.HINDSIGHT_API_KEY = apiKey;
  process.env.HINDSIGHT_RND_BANK = bankId;
  if (hindsightConfigurationStatus() !== "ok") {
    throw new Error("Local Hindsight configuration failed its loopback-only safety check.");
  }
  initialized = true;
  return { bankId };
}

export async function verifyLocalHindsight(): Promise<void> {
  const baseUrl = process.env.HINDSIGHT_API_URL || DEFAULT_BASE_URL;
  const apiKey = process.env.HINDSIGHT_API_KEY || "";
  const bankId = process.env.HINDSIGHT_RND_BANK || DEFAULT_BANK;
  if (!isAllowedLocalHindsightBaseUrl(baseUrl) || !apiKey) {
    throw new Error("Local Hindsight has not been initialized; refusing to continue.");
  }
  let health: Response;
  try {
    health = await fetch(baseUrl + "/health", { cache: "no-store", signal: AbortSignal.timeout(5_000) });
  } catch {
    throw new Error("Local Hindsight health endpoint is unreachable at 127.0.0.1:8888.");
  }
  if (!health.ok) throw new Error("Local Hindsight health check failed with HTTP " + health.status + ".");
  const healthBody = await health.json() as { status?: unknown; database?: unknown };
  if (healthBody.status !== "healthy" || healthBody.database !== "connected") {
    throw new Error("Local Hindsight is not healthy or its local database is disconnected.");
  }
  let bank: Response;
  try {
    bank = await fetch(baseUrl + "/v1/default/banks/" + encodeURIComponent(bankId) + "/stats", {
      headers: { authorization: "Bearer " + apiKey },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new Error("Local Hindsight bank verification could not connect.");
  }
  if (!bank.ok) throw new Error("Local Hindsight bank verification failed with HTTP " + bank.status + ".");
  await bank.json();
}
