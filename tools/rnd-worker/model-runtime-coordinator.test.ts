import assert from "node:assert/strict";
import { test } from "node:test";
import { withLocalHindsightRuntime } from "./model-runtime-coordinator.js";

test("starts Hindsight for retention and restores Qwen after success", async () => {
  const events: string[] = [];
  const result = await withLocalHindsightRuntime(
    async () => { events.push("hindsight-retain"); return "retained"; },
    async () => { events.push("start-hindsight-gemma"); },
    async () => { events.push("stop-hindsight-start-qwen"); },
  );
  assert.equal(result, "retained");
  assert.deepEqual(events, ["start-hindsight-gemma", "hindsight-retain", "stop-hindsight-start-qwen"]);
});

test("restores Qwen after Hindsight retention fails", async () => {
  const events: string[] = [];
  await assert.rejects(
    withLocalHindsightRuntime(
      async () => { events.push("hindsight-retain"); throw new Error("retention failed"); },
      async () => { events.push("start-hindsight-gemma"); },
      async () => { events.push("stop-hindsight-start-qwen"); },
    ),
    /retention failed/,
  );
  assert.deepEqual(events, ["start-hindsight-gemma", "hindsight-retain", "stop-hindsight-start-qwen"]);
});

test("attempts Qwen restoration when Hindsight startup fails", async () => {
  const events: string[] = [];
  await assert.rejects(
    withLocalHindsightRuntime(
      async () => { events.push("hindsight-retain"); return "unreachable"; },
      async () => { events.push("start-hindsight-gemma"); throw new Error("Hindsight startup failed"); },
      async () => { events.push("stop-hindsight-start-qwen"); },
    ),
    /Hindsight startup failed/,
  );
  assert.deepEqual(events, ["start-hindsight-gemma", "stop-hindsight-start-qwen"]);
});

test("preserves both failures when Qwen restoration also fails", async () => {
  const events: string[] = [];
  await assert.rejects(
    withLocalHindsightRuntime(
      async () => { events.push("hindsight-retain"); throw new Error("retention failed"); },
      async () => { events.push("start-hindsight-gemma"); },
      async () => { events.push("stop-hindsight-start-qwen"); throw new Error("Qwen restoration failed"); },
    ),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.match(error.message, /Qwen runtime restoration also failed/);
      assert.equal(error.errors.length, 2);
      return true;
    },
  );
  assert.deepEqual(events, ["start-hindsight-gemma", "hindsight-retain", "stop-hindsight-start-qwen"]);
});
