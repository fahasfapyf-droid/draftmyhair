import type { Prisma, PrismaClient } from "@prisma/client";
import catalog from "./data/dmh-promptversion-export.json";
import { buildRndPromptFromExport } from "./prompt-catalog";
import { createHash } from "node:crypto";
import { pilotScopeExact, pilotJobId, pilotCampaignId, pilotTargetId, pilotCanonicalStyleId, pilotLocalStyleId, pilotSourceId, pilotSourceChecksum, pilotSourceSize } from "./pilot-contract.local";

type LocalStyle = {id:string; name:string; promptKey:string; serviceType:string; gender:string; category:string|null; isActive:boolean; slug:string};
type CatalogStyle = typeof catalog.styles[number];
const sameStyle = (row: LocalStyle, pinned: CatalogStyle) =>
  row.name === pinned.name && row.promptKey === pinned.promptKey && row.serviceType === pinned.serviceType &&
  row.gender === pinned.gender && row.category === pinned.category && row.isActive === pinned.isActive;

export function catalogReconciliation(existing: LocalStyle[]) {
  const seen = new Set<string>(), keys = new Set<string>();
  const missing: CatalogStyle[] = [];
  const mappings: Array<{canonicalId:string; localId:string; promptKey:string}> = [];
  const conflicts: string[] = [];
  for (const row of existing) {
    if (seen.has(row.id) || keys.has(row.promptKey)) conflicts.push(row.id);
    seen.add(row.id); keys.add(row.promptKey);
    const pinned = catalog.styles.find(s => s.promptKey === row.promptKey);
    const allowedAlias = pinned?.id === pilotCanonicalStyleId && row.id === pilotLocalStyleId;
    if (!pinned || !sameStyle(row, pinned) || (row.id !== pinned.id && !allowedAlias)) {
      conflicts.push(row.id);
    } else {
      mappings.push({canonicalId:pinned.id,localId:row.id,promptKey:pinned.promptKey});
    }
  }
  for (const style of catalog.styles) {
    if (!mappings.some(s => s.canonicalId === style.id)) {
      if (seen.has(style.id) || keys.has(style.promptKey)) conflicts.push(style.id);
      missing.push(style);
    }
  }
  return {present: existing.length, missing, mappings, conflicts, catalogTotal: catalog.styles.length};
}

// No schema modifications, deletes, updates or upserts to existing catalog rows.
// No live caller: this is a reviewed candidate for a later separately authorized staging operation.
// Supplied metadata must be from a verified exact catalog snapshot; never infer slugs.
export async function reconcileCatalog(tx: Prisma.TransactionClient, rows: LocalStyle[]) {
  if (!pilotScopeExact() || process.env.RND_PILOT_STAGE_ENABLED !== "1" ||
      process.env.RND_PILOT_GENERATION_ENABLED === "1") throw Error("RND_PILOT_CATALOG_SCOPE");
  if (rows.length !== catalog.styles.length || new Set(rows.map(s=>s.id)).size !== rows.length ||
      new Set(rows.map(s=>s.promptKey)).size !== rows.length || new Set(rows.map(s=>s.slug)).size !== rows.length) throw Error("RND_PILOT_CATALOG_SNAPSHOT");
  for (const r of rows) {
    const p = catalog.styles.find(s=>s.id===r.id);
    if (!p || !sameStyle(r,p) || !r.slug) throw Error("RND_PILOT_CATALOG_SNAPSHOT");
  }
  const existing = await tx.hairstyle.findMany();
  const plan = catalogReconciliation(existing);
  if (plan.conflicts.length) throw Error("RND_PILOT_CATALOG_CONFLICT");
  const toAdd = rows.filter(r=>plan.missing.some(p=>p.id===r.id));
  if (toAdd.some(r=>existing.some(e=>e.slug===r.slug || e.id===r.id || e.promptKey===r.promptKey))) throw Error("RND_PILOT_CATALOG_COLLISION");
  if (toAdd.length) await tx.hairstyle.createMany({data:toAdd as Prisma.HairstyleCreateManyInput[]});
  return {existing:plan.present,added:toAdd.length,aliasMappings:plan.mappings.filter(m=>m.canonicalId!==m.localId)};
}

export async function verifyPilotDatabase(db: Pick<PrismaClient,"$queryRaw">) {
  if (!pilotScopeExact()) throw Error("RND_PILOT_SCOPE");
  const expected = {
    RND_DATABASE_EXPECTED_PROJECT_ID:"flat-block-22639366",
    RND_DATABASE_EXPECTED_BRANCH_ID:"br-summer-forest-b8qqkw44",
    RND_DATABASE_EXPECTED_ENDPOINT_HOST:"ep-hidden-hill-b8mvozbe-pooler.c-14.us-east-1.aws.neon.tech",
    RND_DATABASE_EXPECTED_PORT:"5432",
    RND_DATABASE_EXPECTED_DATABASE:"dmh_rnd",
    RND_DATABASE_EXPECTED_ROLE:"dmh_rnd_app"
  };
  if (!/^draftmyhair-[a-z0-9-]+-draftmyhair\.vercel\.app$/i.test(process.env.VERCEL_URL??"") ||
      Object.entries(expected).some(([k,v])=>process.env[k]!==v)) throw Error("RND_PILOT_DATABASE_SCOPE");
  const url = new URL(process.env.DATABASE_URL??"");
  if (!["postgres:","postgresql:"].includes(url.protocol) || url.hostname!==expected.RND_DATABASE_EXPECTED_ENDPOINT_HOST ||
      (url.port||"5432")!=="5432" || decodeURIComponent(url.pathname)!=="/dmh_rnd" || decodeURIComponent(url.username)!=="dmh_rnd_app") throw Error("RND_PILOT_DATABASE_CONFIGURATION");
  const rows=await db.$queryRaw<Array<{database_name:string;role_name:string}>>`SELECT current_database() AS database_name, current_user AS role_name`;
  if (rows.length!==1 || rows[0].database_name!=="dmh_rnd" || rows[0].role_name!=="dmh_rnd_app") throw Error("RND_PILOT_DATABASE_IDENTITY");
}

// Return a supported boolean instead of a PostgreSQL void result to Prisma.
export async function acquirePilotStageLock(tx: Pick<Prisma.TransactionClient,"$queryRaw">) {
  const result=await tx.$queryRaw<Array<{locked:boolean}>>`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext('draftmyhair-rnd-italian-bob-pilot'))`;
  if(result.length!==1 || result[0].locked!==true) throw Error("RND_PILOT_STAGE_LOCK");
}

// Caller must explicitly stage, independently of generation authorization.
export async function stagePilot(db: PrismaClient, adminId: string, sourceBytes: Buffer, snapshot: LocalStyle[]) {
  if (process.env.RND_PILOT_STAGE_ENABLED !== "1" || process.env.RND_PILOT_GENERATION_ENABLED === "1") throw Error("RND_PILOT_STAGE_LOCKED");
  await verifyPilotDatabase(db);
  if (!adminId || sourceBytes.length!==pilotSourceSize || createHash("sha256").update(sourceBytes).digest("hex") !== pilotSourceChecksum) throw Error("RND_PILOT_SOURCE_INTEGRITY");
  const built = buildRndPromptFromExport("italian-bob");
  return db.$transaction(async tx=>{
    // Exact staging is serialized; rollback leaves no partial campaign, catalog or job.
    await acquirePilotStageLock(tx);
    const admin=await tx.user.findFirst({where:{id:adminId,role:"ADMIN",isActive:true,isDeleted:false,emailVerified:{not:null}},select:{id:true}});
    if (!admin) throw Error("RND_PILOT_ADMIN");
    const catalogPlan=await reconcileCatalog(tx,snapshot);
    const style = await tx.hairstyle.findUnique({where:{promptKey:"italian-bob"}});
    const pinned=catalog.styles.find(s=>s.id===pilotCanonicalStyleId);
    if (!style || !pinned || !sameStyle(style,pinned) || style.id!==pilotLocalStyleId) throw Error("RND_PILOT_STYLE");
    const source=await tx.rnDAsset.findUnique({where:{id:pilotSourceId}});
    if (!source || source.kind!=="SOURCE" || !source.immutable || source.checksum!==pilotSourceChecksum ||
        source.fileSize!==pilotSourceSize || source.storageKey!=="rnd/sources/preview-dashboard/"+pilotSourceChecksum+".jpg") throw Error("RND_PILOT_SOURCE");
    const existing=await tx.rnDJob.findUnique({where:{id:pilotJobId},include:{target:true,attempts:true}});
    if (existing) {
      if (existing.status!=="QUEUED" || existing.attemptCount!==0 || existing.attempts.length || existing.maxGenerationAttempts!==1 ||
          existing.leaseOwner || existing.startedAt || existing.target.id!==pilotTargetId || existing.target.campaignId!==pilotCampaignId ||
          existing.target.sourceAssetId!==pilotSourceId || existing.target.hairstyleId!==pilotLocalStyleId || existing.currentPrompt!==built.prompt) throw Error("RND_PILOT_REPLAY_CONFLICT");
      return {jobId:existing.id,created:false,catalogPlan};
    }
    await tx.rnDCampaign.create({data:{id:pilotCampaignId,name:"Italian Bob — isolated one-attempt pilot",status:"DRAFT",autoAdvanceEnabled:false,createdByUserId:adminId}});
    await tx.rnDTarget.create({data:{id:pilotTargetId,campaignId:pilotCampaignId,targetType:"SINGLE",targetKey:"italian-bob",hairstyleId:pilotLocalStyleId,sourceAssetId:pilotSourceId,status:"QUEUED",currentJobId:pilotJobId}});
    const job=await tx.rnDJob.create({data:{id:pilotJobId,targetId:pilotTargetId,status:"QUEUED",maxGenerationAttempts:1,promptVersionNumber:built.diagnostics.promptVersion,currentPrompt:built.prompt,planningDiagnostics:built.diagnostics}});
    return {jobId:job.id,created:true,catalogPlan};
  },{timeout:30000});
}
