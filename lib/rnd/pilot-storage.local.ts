import { createHash, randomUUID } from "node:crypto";
import { get, list, put } from "@vercel/blob";
import { getVercelOidcToken } from "@vercel/oidc";
import { pilotJobId, recoveryJobId, freshJobId, scopedPilotJobId, pilotSourceChecksum, pilotScopeExact } from "./pilot-contract.local";
import { transportBlobStoreId } from "./transport-contract";

export const pilotSourceKey = "rnd/sources/preview-dashboard/" + pilotSourceChecksum + ".jpg";
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const maxBytes = 4 * 1024 * 1024;

async function credentials() {
  if (!pilotScopeExact() || process.env.BLOB_READ_WRITE_TOKEN_STORE_ID !== transportBlobStoreId) throw Error("RND_PILOT_STORAGE_SCOPE");
  const oidcToken = (await getVercelOidcToken()).trim();
  if (!oidcToken) throw Error("RND_PILOT_OIDC_REQUIRED");
  return { oidcToken, storeId: transportBlobStoreId };
}
// A private write can precede a failed DB attachment. Check both prefixes, without downloading bytes.
export async function recoveryArtifactPrefixesEmpty() { return prefixesEmpty([pilotJobId,recoveryJobId]); }
export async function freshArtifactPrefixEmpty() { return prefixesEmpty([freshJobId]); }
async function prefixesEmpty(ids:string[]) {
  // Bound the complete OIDC + two-prefix check inside Prisma's five-second transaction.
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(Error("RND_RECOVERY_STORAGE_TIMEOUT"));
      }, 2500);
    });
    const inspect = async () => {
      const creds = await credentials();
      for (const id of ids) {
        controller.signal.throwIfAborted();
        const result = await list({...creds, prefix:"rnd/attempts/" + id + "/", limit:1, abortSignal:controller.signal});
        if (result.blobs.length || result.hasMore) return false;
      }
      return true;
    };
    return await Promise.race([inspect(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
function validateKey(key: string, checksum: string, size: number) {
  const generatedPrefix = "rnd/attempts/" + scopedPilotJobId() + "/1-" + checksum + "-";
  if (!/^[a-f0-9]{64}$/.test(checksum) || !Number.isInteger(size) || size < 1 || size > maxBytes ||
      !(key === pilotSourceKey && checksum === pilotSourceChecksum ||
        key.startsWith(generatedPrefix) && /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key.slice(generatedPrefix.length)))) throw Error("RND_PILOT_ASSET_SCOPE");
}

export async function readPilotPrivateAsset(key: string, checksum: string, size: number) {
  validateKey(key, checksum, size);
  const creds = await credentials();
  const result = await get(key, { ...creds, access:"private", useCache:false });
  if (result?.statusCode !== 200 || result.blob.pathname !== key || result.blob.size !== size) throw Error("RND_PILOT_ASSET_READBACK");
  const bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
  if (bytes.length !== size || hash(bytes) !== checksum) throw Error("RND_PILOT_ASSET_INTEGRITY");
  return bytes;
}

// Candidate adapter only; existing worker routes do not call this yet.
export async function writePilotPrivateArtifact(bytes: Buffer, mimeType: string) {
  if (process.env.RND_PILOT_GENERATION_ENABLED !== "1") throw Error("RND_PILOT_GENERATION_LOCKED");
  const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "";
  if (!ext) throw Error("RND_PILOT_ARTIFACT_MIME");
  const checksum = hash(bytes);
  const storageKey = "rnd/attempts/" + scopedPilotJobId() + "/1-" + checksum + "-" + randomUUID() + "." + ext;
  validateKey(storageKey, checksum, bytes.length);
  const creds = await credentials();
  const blob = await put(storageKey, bytes, {...creds, access:"private",addRandomSuffix:false,contentType:mimeType});
  await readPilotPrivateAsset(storageKey, checksum, bytes.length);
  return {storageKey,blobUrl:blob.url,checksum,fileSize:bytes.length,mimeType};
}
