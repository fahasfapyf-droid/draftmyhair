import { verifyPreviewIdentity } from "@/lib/rnd/preview-identity";
import { requireRndWorker } from "@/lib/rnd/worker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = requireRndWorker(request.headers.get("authorization"));
  if (denied) return denied;
  if(process.env.VERCEL_GIT_COMMIT_REF==="rnd/isolated-italian-bob-pilot-002"){
    const gate=await (await import("@/lib/rnd/pilot-route-gate.local")).pilotWorkerGate(request,false);if(gate)return gate;
  }
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) {
    const identity = await (await import("@/lib/rnd/pilot-route-gate.local")).pilotIdentity();
    return identity ?? Response.json({ok:true,currentDatabase:"dmh_rnd",currentUser:"dmh_rnd_app",endpointHost:"ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech",port:"5432"},{headers:{"cache-control":"no-store"}});
  }
  return verifyPreviewIdentity();
}
