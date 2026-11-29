import { createHash } from "node:crypto";
import sharp from "sharp";

const PANEL_WIDTH = 512;
const PANEL_HEIGHT = 768;
const HEADER_HEIGHT = 32;
const SHEET_WIDTH = PANEL_WIDTH * 2;
const SHEET_HEIGHT = PANEL_HEIGHT + HEADER_HEIGHT;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export type RndQaComparisonSheet = {
  buffer: Buffer;
  sha256: string;
  sourceSha256: string;
  generatedSha256: string;
  width: number;
  height: number;
};

export async function createRndQaComparisonSheet(
  sourceBuffer: Buffer,
  generatedBuffer: Buffer,
): Promise<RndQaComparisonSheet> {
  if (!Buffer.isBuffer(sourceBuffer) || !Buffer.isBuffer(generatedBuffer) ||
      sourceBuffer.length <= 0 || generatedBuffer.length <= 0 ||
      sourceBuffer.length > MAX_INPUT_BYTES || generatedBuffer.length > MAX_INPUT_BYTES) {
    throw new Error("RND_QA_IMAGE_INPUT_INVALID");
  }

  const [sourceMeta, generatedMeta] = await Promise.all([
    sharp(sourceBuffer, { failOn: "error" }).metadata(),
    sharp(generatedBuffer, { failOn: "error" }).metadata(),
  ]);
  if (!sourceMeta.width || !sourceMeta.height || !generatedMeta.width || !generatedMeta.height) {
    throw new Error("RND_QA_IMAGE_DIMENSIONS_INVALID");
  }

  const panelOptions = {
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
    fit: "contain" as const,
    background: { r: 24, g: 24, b: 24, alpha: 1 },
  };
  const [sourcePanel, generatedPanel] = await Promise.all([
    sharp(sourceBuffer, { failOn: "error" }).rotate().resize(panelOptions).png().toBuffer(),
    sharp(generatedBuffer, { failOn: "error" }).rotate().resize(panelOptions).png().toBuffer(),
  ]);

  const labels = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="32">' +
    '<rect width="1024" height="32" fill="#181818"/>' +
    '<text x="256" y="22" text-anchor="middle" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#ffffff">SOURCE</text>' +
    '<text x="768" y="22" text-anchor="middle" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#ffffff">GENERATED</text>' +
    '</svg>',
  );
  const divider = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="768"><rect width="4" height="768" fill="#777777"/></svg>',
  );
  const buffer = await sharp({
    create: {
      width: SHEET_WIDTH,
      height: SHEET_HEIGHT,
      channels: 3,
      background: { r: 24, g: 24, b: 24 },
    },
  }).composite([
    { input: labels, left: 0, top: 0 },
    { input: sourcePanel, left: 0, top: HEADER_HEIGHT },
    { input: generatedPanel, left: PANEL_WIDTH, top: HEADER_HEIGHT },
    { input: divider, left: PANEL_WIDTH - 2, top: HEADER_HEIGHT },
  ]).jpeg({ quality: 90, mozjpeg: true }).toBuffer();

  return {
    buffer,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    sourceSha256: createHash("sha256").update(sourceBuffer).digest("hex"),
    generatedSha256: createHash("sha256").update(generatedBuffer).digest("hex"),
    width: SHEET_WIDTH,
    height: SHEET_HEIGHT,
  };
}
