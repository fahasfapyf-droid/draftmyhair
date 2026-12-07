import { createHash, randomUUID } from "node:crypto";
import { transportBytes, transportCapability, transportHeader, transportId, transportPurpose } from "../../lib/rnd/transport-contract.js";
import { RND_WORKER_PROTOCOL_VERSION, verifyRndWorkerHello } from "../../lib/rnd/worker-protocol.js";

export async function runTransport(exchange: typeof fetch, origin: string, token: string) {
  if (!/^https:\/\/draftmyhair-[a-z0-9-]+-draftmyhair\.vercel\.app$/.test(origin) || !token)
    throw new Error("Transport requires a DraftMyHair Preview origin and worker token.");
  const headers = new Headers({ authorization: `Bearer ${token}`, [transportHeader]: transportCapability,
    "x-rnd-worker-protocol": RND_WORKER_PROTOCOL_VERSION, "x-rnd-worker-id": randomUUID(), "x-rnd-job-id": transportId });
  async function call(action: string, method = "POST", body?: string) {
    const send = () => exchange(`${origin}/api/rnd/worker/${action}`, {
      method, headers, body, redirect: "error", signal: AbortSignal.timeout(30000),
    });
    // Replay with the same owner, claim generation and bytes after a lost response.
    let response = await send().catch(() => null);
    if (!response || response.status >= 500) response = await send();
    if (!response.ok) throw new Error(`Transport ${action} failed (HTTP ${response.status}).`);
    return response;
  }
  await verifyRndWorkerHello(await call("hello", "GET"));
  await call("identity");
  const {job} = await (await call("claim")).json();
  if (!job) return null;
  if (job.id !== transportId || job.purpose !== transportPurpose || typeof job.generation !== "string")
    throw new Error("Unexpected transport claim.");
  headers.set("x-rnd-claim-generation", job.generation);
  await call("heartbeat");
  headers.set("content-type", "application/json");
  const {checksum} = await (await call("artifacts", "POST", transportBytes)).json();
  if (checksum !== createHash("sha256").update(transportBytes).digest("hex")) throw new Error("Transport checksum mismatch.");
  headers.set("x-rnd-artifact-sha256", checksum);
  const {receipt} = await (await call("report")).json();
  if (receipt?.id !== job.id || receipt.purpose !== job.purpose || receipt.generation !== job.generation ||
      receipt.checksum !== checksum || receipt.state !== "COMPLETED") throw new Error("Invalid terminal transport receipt.");
  return receipt;
}
