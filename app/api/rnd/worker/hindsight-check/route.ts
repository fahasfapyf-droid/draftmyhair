import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { error: "Hindsight memory is local-only and is accessed directly by the Windows R&D worker." },
    { status: 410, headers: { "cache-control": "no-store" } },
  );
}