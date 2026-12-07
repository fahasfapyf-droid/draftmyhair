import { adminTransport, transportScope } from "@/lib/rnd/transport-api";
import { verifyPreviewIdentity } from "@/lib/rnd/preview-identity";
import { previewDashboardStyles } from "@/lib/rnd/preview-dashboard";
import { isTransportDeployment, transportPurpose } from "@/lib/rnd/transport-contract";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { generateAutonomousPrompt } from "@/lib/rnd/autonomous-prompt";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const transportRequest = new URL(request.url).searchParams.get("purpose") === transportPurpose;
  if (isTransportDeployment()) {
    if (transportRequest) return adminTransport();
    if (!transportScope()) return NextResponse.json({ styles: [], transportEnabled: true }, { headers: { "Cache-Control": "no-store" } });
    const identity = await verifyPreviewIdentity();
    if (!identity.ok) return identity;
    const styles = await previewDashboardStyles();
    return NextResponse.json({ styles, transportEnabled: true }, { headers: { "Cache-Control": "no-store" } });
  }
  if (transportRequest) return adminTransport();
  const styles = await prisma.hairstyle.findMany({
    where: { isActive: true },
    orderBy: [{ serviceType: "asc" }, { displayOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, serviceType: true, gender: true, category: true },
  });
  return NextResponse.json({ styles }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if ((process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot" || process.env.VERCEL_GIT_COMMIT_REF === "rnd/isolated-italian-bob-pilot-002")) return Response.json({code:"RND_PILOT_ROUTE_LOCKED"},{status:409});
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (isTransportDeployment()) {
    if (!body || typeof body !== "object" || Array.isArray(body) || body.purpose !== transportPurpose)
      return NextResponse.json({ error: "This Preview branch accepts connection tests only." }, { status: 409 });
    if (Object.keys(body).length !== 1)
      return NextResponse.json({ error: "Connection tests accept only purpose." }, { status: 400 });
    return adminTransport(session.user.id);
  }
  if (body?.purpose === transportPurpose) {
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1)
      return NextResponse.json({ error: "Connection tests accept only purpose." }, { status: 400 });
    return adminTransport(session.user.id);
  }
  type Assignment = { styleId: string; sourceAssetId: string };
  const rawAssignments: unknown[] = Array.isArray(body?.assignments) ? body.assignments : [];
  const assignments: Assignment[] = [];
  for (const value of rawAssignments) {
    if (
      value &&
      typeof value === "object" &&
      typeof (value as { styleId?: unknown }).styleId === "string" &&
      typeof (value as { sourceAssetId?: unknown }).sourceAssetId === "string"
    ) {
      assignments.push({
        styleId: (value as { styleId: string }).styleId,
        sourceAssetId: (value as { sourceAssetId: string }).sourceAssetId,
      });
    }
  }
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  const uniqueAssignments = Array.from(new Map(assignments.map((x) => [x.styleId + ":" + x.sourceAssetId, x])).values());
  if (!uniqueAssignments.length) return NextResponse.json({ error: "Assign a source photo to at least one R&D target." }, { status: 400 });
  if (uniqueAssignments.length > 100) return NextResponse.json({ error: "This run is limited to 100 target/photo combinations." }, { status: 400 });
  const styleIds = Array.from(new Set(uniqueAssignments.map((x) => x.styleId)));
  const sourceAssetIds = Array.from(new Set(uniqueAssignments.map((x) => x.sourceAssetId)));
  const [styles, sources] = await Promise.all([
    prisma.hairstyle.findMany({ where: { id: { in: styleIds }, isActive: true }, select: { id: true, name: true, slug: true, promptKey: true, serviceType: true } }),
    prisma.rnDAsset.findMany({ where: { id: { in: sourceAssetIds }, kind: "SOURCE" }, select: { id: true } }),
  ]);
  if (styles.length !== styleIds.length || sources.length !== sourceAssetIds.length) return NextResponse.json({ error: "One or more selected targets or source photos no longer exist." }, { status: 400 });
  const prepared: Array<{
    style: (typeof styles)[number];
    source: (typeof sources)[number];
    instruction: string;
    built: Awaited<ReturnType<typeof generateAutonomousPrompt>>;
  }> = [];
  try {
    for (const assignment of uniqueAssignments) {
      const style = styles.find((x) => x.id === assignment.styleId)!;
      const source = sources.find((x) => x.id === assignment.sourceAssetId)!;
      if (!style.promptKey) throw new Error("RND_PROMPT_KEY_MISSING");
      const instruction = "Develop a production-quality " + style.name + " " + style.serviceType.toLowerCase().replaceAll("_", " ") + " transformation. This is an R&D validation run; transform only the requested service while preserving the subject identity and original photograph.";
      const built = await generateAutonomousPrompt(instruction, { targetKey: style.promptKey });
      prepared.push({ style, source, instruction, built });
    }
  } catch {
    return NextResponse.json({
      error: "One or more selected hairstyles do not have a unique, valid prompt in the authoritative prompt export.",
      code: "RND_PROMPT_SOURCE_UNAVAILABLE",
    }, { status: 422 });
  }

  const campaignName = name || "R&D Run " + new Date().toISOString().slice(0, 16).replace("T", " ");
  const campaign = await prisma.rnDCampaign.create({ data: { name: campaignName, status: "RUNNING", autoAdvanceEnabled: true, createdByUserId: session.user.id } });
  let created = 0;
  for (const item of prepared) {
    const { style, source, instruction, built } = item;
    const target = await prisma.rnDTarget.create({
      data: { campaignId: campaign.id, targetType: "SINGLE", targetKey: "rnd-" + style.slug + "-" + source.id.slice(-8) + "-" + Date.now() + "-" + created, hairstyleId: style.id, hardCoreInstruction: instruction, sourceAssetId: source.id, status: "QUEUED" },
    });
    await prisma.rnDJob.create({ data: { targetId: target.id, status: "QUEUED", promptVersionNumber: 1, currentPrompt: built.prompt, queuedAt: new Date(), planningDiagnostics: built.diagnostics } });
    created++;
  }
  return NextResponse.json({ ok: true, campaignId: campaign.id, created, message: created + " R&D jobs queued." });
}
