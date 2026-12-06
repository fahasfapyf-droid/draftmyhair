import { get, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { verifyPreviewIdentity, isExactPreviewScope } from "./preview-identity";
import { resolveRndWorkerJobScope } from "./worker-job-scope";
import { RND_WORKER_PROTOCOL_VERSION } from "./worker-auth";
import { transportBytes, transportId, transportCapability, transportHeader, transportBlobStoreId } from "./transport-contract";
import { claimTransport, enqueueTransport, finishTransport, heartbeatTransport, readTransport,
  recordTransportArtifact, transportChecksum } from "./transport-store";

export function transportScope() {
  const scope = resolveRndWorkerJobScope();
  return isExactPreviewScope() && scope.kind === "isolated" && scope.jobIds.length === 1 && scope.jobIds[0] === transportId;
}

function error(status: number, code: string) {
  return Response.json({ code }, { status });
}

// Pin OIDC access to the verified private dmh-rnd-artifacts store; never fall back to the prompt-lab token.
function transportBlobCredentials(request: Request) {
  const oidcToken = request.headers.get("x-vercel-oidc-token")?.trim();
  const storeId = process.env.BLOB_READ_WRITE_TOKEN_STORE_ID?.trim();
  if (!oidcToken || storeId !== transportBlobStoreId) return null;
  return { oidcToken, storeId };
}

async function transportGate(request: Request) {
  if (!transportScope()) return error(404, "RND_TRANSPORT_SCOPE");
  if (!transportBlobCredentials(request)) return error(503, "RND_TRANSPORT_STORAGE_UNCONFIGURED");
  const identity = await verifyPreviewIdentity();
  return identity.ok ? null : identity;
}

export async function adminTransport(request: Request, admin?: string) {
  const denied = await transportGate(request);
  if (denied) return denied;
  const job = admin ? await enqueueTransport(prisma, admin) : await readTransport(prisma);
  return Response.json({ job }, { headers: { "cache-control": "no-store" } });
}

async function storeAndRead(key: string, request: Request) {
  const credentials = transportBlobCredentials(request);
  if (!credentials) throw new Error("The verified R&D Blob OIDC connection is unavailable.");
  const object = await put(key, transportBytes, { ...credentials, access: "private", contentType: "application/json",
    allowOverwrite: true, addRandomSuffix: false });
  const result = await get(object.url, { ...credentials, access: "private", useCache: false });
  if (result?.statusCode !== 200 || result.blob.pathname !== key || result.blob.size !== Buffer.byteLength(transportBytes))
    throw new Error("Transport object readback failed.");
  return new Uint8Array(await new Response(result.stream).arrayBuffer());
}

async function matchesFixture(request: Request) {
  if (request.headers.get("content-type") !== "application/json" || !request.body) return false;
  const expected = Buffer.from(transportBytes);
  const reader = request.body.getReader();
  let offset = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return offset === expected.length;
      if (!expected.subarray(offset, offset + value.length).equals(value)) {
        await reader.cancel();
        return false;
      }
      offset += value.length;
    }
  } finally { reader.releaseLock(); }
}

export async function workerTransport(request: Request, action: "claim" | "heartbeat" | "artifacts" | "report") {
  const h = request.headers;
  const owner = h.get("x-rnd-worker-id")?.trim();
  if (h.get(transportHeader) !== transportCapability || h.get("x-rnd-worker-protocol") !== RND_WORKER_PROTOCOL_VERSION ||
      !owner || owner.length > 128 || h.get("x-rnd-job-id") !== transportId) return error(409, "RND_TRANSPORT_PROTOCOL");
  const denied = await transportGate(request);
  if (denied) return denied;
  if (action === "claim") return Response.json({job: await claimTransport(prisma, owner)});
  const generation = h.get("x-rnd-claim-generation") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(generation))
    return error(400, "RND_TRANSPORT_GENERATION");
  const lease = { owner, generation };
  if (action === "artifacts") {
    if (!await matchesFixture(request)) return error(422, "RND_TRANSPORT_FIXTURE");
    if (await recordTransportArtifact(prisma, lease, (key) => storeAndRead(key, request))) return Response.json({ checksum: transportChecksum });
  } else if (action === "heartbeat") {
    if (await heartbeatTransport(prisma, lease)) return Response.json({ ok: true });
  } else if (h.get("x-rnd-artifact-sha256") === transportChecksum) {
    const receipt = await finishTransport(prisma, lease);
    if (receipt) return Response.json({ receipt });
  }
  return error(409, "RND_TRANSPORT_RECEIPT_CONFLICT");
}
