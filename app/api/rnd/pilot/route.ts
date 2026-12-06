import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { pilotScopeExact, pilotJobId, pilotSourceChecksum, pilotSourceSize } from "@/lib/rnd/pilot-contract.local";
import { pilotIdentity } from "@/lib/rnd/pilot-route-gate.local";
import { stagePilot, catalogReconciliation } from "@/lib/rnd/isolated-pilot.local";
import { pilotSourceKey, readPilotPrivateAsset } from "@/lib/rnd/pilot-storage.local";
import snapshot from "@/lib/rnd/data/pilot-catalog-snapshot.local.json";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
async function adminGate() {
  if (!pilotScopeExact()) return {denied:reply({code:"NOT_FOUND"},404)} as const;
  const identity=await pilotIdentity(); if(identity)return {denied:identity} as const;
  const session=await auth();
  if(!session?.user?.id||session.user.role!=="ADMIN")return {denied:reply({code:"UNAUTHORIZED"},401)} as const;
  return {adminId:session.user.id} as const;
}
export async function GET() {
  const gate=await adminGate();if(gate.denied)return gate.denied;
  const rows=await prisma.hairstyle.findMany();
  const plan=catalogReconciliation(rows);
  const job=await prisma.rnDJob.findUnique({where:{id:pilotJobId},select:{id:true,status:true,attemptCount:true,maxGenerationAttempts:true}});
  return reply({job, catalog:{total:plan.catalogTotal,existing:plan.present,missing:plan.missing.length,conflicts:plan.conflicts.length},
    stageEnabled:process.env.RND_PILOT_STAGE_ENABLED==="1"&&process.env.RND_PILOT_GENERATION_ENABLED==="0",
    generationEnabled:process.env.RND_PILOT_GENERATION_ENABLED==="1"});
}
export async function POST(request:Request) {
  const gate=await adminGate();if(gate.denied)return gate.denied;
  if(process.env.RND_PILOT_STAGE_ENABLED!=="1"||process.env.RND_PILOT_GENERATION_ENABLED!=="0")return reply({code:"RND_PILOT_STAGE_LOCKED"},409);
  const origin=request.headers.get("origin");
  if(!origin||origin!==new URL(request.url).origin)return reply({code:"RND_PILOT_ORIGIN"},403);
  const body=await request.json().catch(()=>null);
  if(!body||Object.keys(body).length!==1||body.purpose!=="STAGE_ITALIAN_BOB_PILOT")return reply({code:"RND_PILOT_REQUEST"},400);
  try {
    const bytes=await readPilotPrivateAsset(pilotSourceKey,pilotSourceChecksum,pilotSourceSize);
    return reply(await stagePilot(prisma,gate.adminId,bytes,snapshot));
  } catch { return reply({code:"RND_PILOT_STAGE_REJECTED"},409); }
}
