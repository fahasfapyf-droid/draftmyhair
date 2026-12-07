import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  return NextResponse.json(
    { error: "Hindsight memory is local-only and is accessed directly by the Windows R&D worker." },
    { status: 410, headers: { "cache-control": "no-store" } },
  );
}