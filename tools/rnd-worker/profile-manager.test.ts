import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test("two separate Gemini profiles fail over after an explicit quota cooldown", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "dmh-gemini-profiles-"));
  const registryPath = path.join(root, "profiles.json");
  const statePath = path.join(root, "profile-state.json");
  const firstDirectory = path.join(root, "chrome-account-01");
  const secondDirectory = path.join(root, "chrome-account-02");
  await Promise.all([mkdir(firstDirectory), mkdir(secondDirectory)]);

  const previous = {
    registry: process.env.RND_GEMINI_PROFILES_FILE,
    state: process.env.RND_GEMINI_PROFILE_STATE_FILE,
    cooldown: process.env.RND_PROFILE_COOLDOWN_MS,
    hourly: process.env.RND_PROFILE_HOURLY_LIMIT,
    interval: process.env.RND_PROFILE_MIN_INTERVAL_MS,
  };

  try {
    process.env.RND_GEMINI_PROFILES_FILE = registryPath;
    process.env.RND_GEMINI_PROFILE_STATE_FILE = statePath;
    process.env.RND_PROFILE_COOLDOWN_MS = "60000";
    process.env.RND_PROFILE_HOURLY_LIMIT = "30";
    process.env.RND_PROFILE_MIN_INTERVAL_MS = "1";

    await writeFile(registryPath, JSON.stringify({ profiles: [
      { id: "account-01", label: "Separate Pro subscription 01", directory: firstDirectory, status: "ACTIVE", hourlyLimit: 30, minIntervalMs: 1 },
      { id: "account-02", label: "Separate Pro subscription 02", directory: secondDirectory, status: "ACTIVE", hourlyLimit: 30, minIntervalMs: 1 },
    ] }, null, 2));

    const manager = await import("./profile-manager.js");
    const first = await manager.selectGeminiProfile();
    assert.equal(first.id, "account-01");

    await manager.markGenerationStarted(first.id);
    await manager.markProfileExhausted(first.id, "GEMINI_PROFILE_EXHAUSTED: explicit image-generation limit response");
    const status = await manager.getGeminiProfileStatusSnapshot();
    assert.equal(status.find((item) => item.id === "account-01")?.effectiveStatus, "COOLDOWN");

    const second = await manager.selectGeminiProfile();
    assert.equal(second.id, "account-02");

    await manager.markProfileExhausted(second.id, "GEMINI_PROFILE_EXHAUSTED: explicit image-generation limit response");
    await assert.rejects(manager.selectGeminiProfile(), /No eligible ACTIVE Gemini profile/);

    const savedState = JSON.parse(await readFile(statePath, "utf8"));
    assert.ok(savedState.profiles["account-01"].cooldownUntil);
    assert.ok(savedState.profiles["account-02"].cooldownUntil);

    await writeFile(registryPath, JSON.stringify({ profiles: [
      { id: "duplicate", label: "A", directory: firstDirectory, status: "ACTIVE" },
      { id: "DUPLICATE", label: "B", directory: secondDirectory, status: "ACTIVE" },
    ] }));
    await assert.rejects(manager.loadGeminiProfiles(), /duplicate Gemini profile id/i);
  } finally {
    process.env.RND_GEMINI_PROFILES_FILE = previous.registry;
    process.env.RND_GEMINI_PROFILE_STATE_FILE = previous.state;
    process.env.RND_PROFILE_COOLDOWN_MS = previous.cooldown;
    process.env.RND_PROFILE_HOURLY_LIMIT = previous.hourly;
    process.env.RND_PROFILE_MIN_INTERVAL_MS = previous.interval;
    await rm(root, { recursive: true, force: true });
  }
});
