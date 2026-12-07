import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

type ProfileStatus = "ACTIVE" | "PAUSED" | "EXHAUSTED" | "RESTRICTED";
type Profile = {
  id: string;
  label: string;
  directory: string;
  status: ProfileStatus;
  hourlyLimit?: number;
  minIntervalMs?: number;
};
type Config = { profiles: Profile[] };

const GEMINI_URL = "https://gemini.google.com/app";
const workerDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(workerDir, "../..");
const configuredPath = process.env.RND_GEMINI_PROFILES_FILE?.trim();
const configPath = configuredPath
  ? (path.isAbsolute(configuredPath) ? path.normalize(configuredPath) : path.resolve(repoRoot, configuredPath))
  : path.resolve(workerDir, "profiles.json");
const chromePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

function expandWindowsEnv(value: string) {
  return value.replace(/%([^%]+)%/g, (match, name: string) => process.env[name] ?? match);
}

function resolvedDirectory(profile: Profile) {
  const expanded = expandWindowsEnv(profile.directory);
  return path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(repoRoot, expanded);
}

async function saveConfig(config: Config) {
  const temporaryPath = `${configPath}.tmp`;
  await mkdir(path.dirname(configPath), { recursive: true });
  await writeFile(temporaryPath, JSON.stringify(config, null, 2) + "\n", "utf8");
  await rename(temporaryPath, configPath);
}

if (!existsSync(configPath)) {
  const examplePath = path.join(workerDir, "profiles.example.json");
  if (configuredPath) {
    throw new Error(`Configured Gemini profile registry is missing: ${configPath}. Refusing to create a different registry silently.`);
  }
  if (!existsSync(examplePath)) throw new Error("profiles.example.json is missing.");
  await copyFile(examplePath, configPath);
}

const config = JSON.parse(await readFile(configPath, "utf8")) as Config;
if (!Array.isArray(config.profiles) || config.profiles.length === 0) {
  throw new Error("The effective Gemini profile registry contains no profiles.");
}

const ids = new Set<string>();
const directories = new Set<string>();
for (const profile of config.profiles) {
  if (!profile.id?.trim() || !profile.label?.trim() || !profile.directory?.trim() ||
      !["ACTIVE", "PAUSED", "EXHAUSTED", "RESTRICTED"].includes(profile.status)) {
    throw new Error("The Gemini profile registry contains an invalid entry.");
  }
  const id = profile.id.trim().toLowerCase();
  const directory = resolvedDirectory(profile).toLowerCase();
  if (ids.has(id)) throw new Error(`Duplicate Gemini profile id: ${profile.id}`);
  if (directories.has(directory)) throw new Error(`Two Gemini profiles share the same Chrome directory: ${profile.directory}`);
  ids.add(id);
  directories.add(directory);
}

const requestedIds = process.argv
  .slice(2)
  .filter((value) => value && value !== "--")
  .flatMap((value) => value.split(","))
  .map((value) => value.trim())
  .filter(Boolean);

const profiles = requestedIds.length > 0
  ? requestedIds.map((id) => {
      const profile = config.profiles.find((candidate) => candidate.id === id);
      if (!profile) throw new Error(`Unknown Gemini profile id: ${id}`);
      return profile;
    })
  : config.profiles;

const rl = readline.createInterface({ input, output });

console.log("\n=== Draft My Hair - Gemini Profile Linker ===\n");
console.log("Each logical profile gets its own persistent Chrome user-data directory.");
console.log("Sign in manually to the intended, separately subscribed Google AI account.");
console.log("Passwords, cookies and session tokens are never read or copied by this tool.");
console.log(`Effective registry: ${configPath}`);
if (requestedIds.length > 0) {
  console.log("Selected profiles: " + profiles.map((profile) => profile.id).join(", "));
} else {
  console.log("Selected profiles: all configured profiles\n");
}

try {
  for (const profile of profiles) {
    if (profile.status === "RESTRICTED") {
      console.log(`[${profile.id}] is RESTRICTED. It will not be reactivated by the linker; operator review is required.`);
      continue;
    }

    const directory = resolvedDirectory(profile);
    await mkdir(directory, { recursive: true });

    console.log(`[${profile.id}] ${profile.label}`);
    console.log(`Current status: ${profile.status}`);
    console.log(`Chrome user-data-dir: ${directory}`);

    if (!existsSync(chromePath)) throw new Error(`Chrome executable not found: ${chromePath}`);

    const child = spawn(chromePath, [`--user-data-dir=${directory}`, GEMINI_URL], {
      detached: false,
      stdio: "ignore",
    });

    await rl.question("Sign in manually, confirm this is the intended separate Google AI Pro subscription, verify Gemini opens, close this Chrome window, then press Enter... ");
    if (!child.killed) child.kill();

    const confirmed = await rl.question("Did sign-in and Gemini access succeed for this account? Type Y to activate this profile, or N to leave it paused: ");
    if (/^y(es)?$/i.test(confirmed.trim())) {
      profile.status = "ACTIVE";
      await saveConfig(config);
      console.log(`[${profile.id}] marked ACTIVE in the effective registry.`);
    } else {
      profile.status = "PAUSED";
      await saveConfig(config);
      console.log(`[${profile.id}] remains PAUSED. No generation will be assigned to it.`);
    }
    console.log();
  }
} finally {
  rl.close();
}

console.log("Gemini profile linking complete.");
console.log(`Registry: ${configPath}`);
