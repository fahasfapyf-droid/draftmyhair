import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";
import { getVercelOidcToken } from "@vercel/oidc";
import sharp from "sharp";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { transportScope } from "@/lib/rnd/transport-api";
import { verifyPreviewIdentity } from "@/lib/rnd/preview-identity";
import { transportBlobStoreId } from "@/lib/rnd/transport-contract";

export const runtime = "nodejs";
const prefix = "rnd/sources/preview-dashboard/";
const maxBytes = 4 * 1024 * 1024;
const formats = { "image/jpeg": { format: "jpeg", ext: "jpg" }, "image/png": { format: "png", ext: "png" }, "image/webp": { format: "webp", ext: "webp" } } as const;
const assetSelect = { id: true, originalFilename: true, displayName: true } as const;
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function gate() {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") return reply({ error: "Unauthorized" }, 401);
  if (!transportScope()) return reply({ error: "Preview source scope unavailable" }, 404);
  const identity = await verifyPreviewIdentity();
  return identity.ok ? null : identity;
}
async function credentials() {
  if (process.env.BLOB_READ_WRITE_TOKEN_STORE_ID?.trim() !== transportBlobStoreId) return null;
  try {
    const oidcToken = (await getVercelOidcToken()).trim();
    return oidcToken ? { oidcToken, storeId: transportBlobStoreId } : null;
  } catch { return null; }
}
export async function GET() {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  const denied = await gate();
  if (denied) return denied;
  const sources = await prisma.rnDAsset.findMany({
    where: { kind: "SOURCE", storageKey: { startsWith: prefix } },
    select: assetSelect, orderBy: { createdAt: "desc" },
  });
  return reply({ sources });
}
export async function POST(request: Request) {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  const denied = await gate();
  if (denied) return denied;
  const creds = await credentials();
  if (!creds) return reply({ error: "Private Preview source storage is unavailable" }, 503);
  const form = await request.formData().catch(() => null);
  const image = form?.get("image");
  if (!(image instanceof File) || !Object.hasOwn(formats, image.type)) return reply({ error: "Choose a JPEG, PNG or WebP photo" }, 400);
  if (!image.size || image.size > maxBytes) return reply({ error: "Photo must be 4 MB or smaller" }, 413);
  const buffer = Buffer.from(await image.arrayBuffer());
  const format = formats[image.type as keyof typeof formats];
  let width: number, height: number;
  try {
    const metadata = await sharp(buffer, { limitInputPixels: 40_000_000, failOn: "error" }).metadata();
    if (metadata.format !== format.format || !metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1)
      return reply({ error: "Image format or dimensions are invalid" }, 400);
    await sharp(buffer, { limitInputPixels: 40_000_000, failOn: "error" }).stats();
    width = metadata.width; height = metadata.height;
  } catch { return reply({ error: "Image could not be decoded" }, 400); }
  const checksum = createHash("sha256").update(buffer).digest("hex");
  const storageKey = prefix + checksum + "." + format.ext;
  try {
    const existing = await prisma.rnDAsset.findUnique({ where: { storageKey } });
    if (existing && (existing.kind !== "SOURCE" || existing.checksum !== checksum || existing.fileSize !== buffer.length))
      return reply({ error: "Source record integrity conflict" }, 409);
    const objectUrl = existing?.blobUrl ?? (await put(storageKey, buffer, {
      ...creds, access: "private", contentType: image.type, addRandomSuffix: false, allowOverwrite: true,
    })).url;
    const readback = await get(objectUrl, { ...creds, access: "private", useCache: false });
    if (readback?.statusCode !== 200 || readback.blob.pathname !== storageKey || readback.blob.size !== buffer.length ||
        createHash("sha256").update(Buffer.from(await new Response(readback.stream).arrayBuffer())).digest("hex") !== checksum)
      return reply({ error: "Private source readback failed" }, 502);
    const source = existing
      ? { id: existing.id, displayName: existing.displayName, originalFilename: existing.originalFilename }
      : await prisma.rnDAsset.upsert({
        where: { storageKey }, update: {}, select: assetSelect,
        create: { kind: "SOURCE", storageKey, blobUrl: objectUrl, originalFilename: image.name.slice(0, 200),
          displayName: image.name.slice(0, 200), mimeType: image.type, fileSize: buffer.length, width, height, checksum, immutable: true },
      });
    return reply({ source });
  } catch { return reply({ error: "Private source upload failed" }, 502); }
}
