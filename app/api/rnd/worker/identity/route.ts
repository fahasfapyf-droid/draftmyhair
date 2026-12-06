import { verifyPreviewIdentity } from "@/lib/rnd/preview-identity";
import { requireRndWorker } from "@/lib/rnd/worker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = requireRndWorker(request.headers.get("authorization"));
  return denied ?? verifyPreviewIdentity();
}
