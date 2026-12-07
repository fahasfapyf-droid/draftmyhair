import { createHash, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { pilotCampaignId, pilotJobId, pilotLocalStyleId, pilotSourceId, pilotTargetId, recoveryJobId } from "./pilot-contract.local";
import { recoveryArtifactPrefixesEmpty } from "./pilot-storage.local";
import { buildRndPromptFromExport } from "./prompt-catalog";

export const incidentAttemptId = "cmxcwls440002mu02yvob80c5";
const incidentStart = Date.parse("2026-12-07T06:43:05.147Z");
const digestFormat = /^[a-f0-9]{64}$/;

export function validRecoveryToken(grant: Prisma.JsonValue | null, token: string | null) {
  if (!grant || typeof grant !== "object" || Array.isArray(grant) || grant.incident !== incidentAttemptId ||
      typeof grant.authorizedBy !== "string" || !grant.authorizedBy ||
      typeof grant.digest !== "string" || !digestFormat.test(grant.digest) || !token || !digestFormat.test(token)) return false;
  return timingSafeEqual(createHash("sha256").update(token).digest(), Buffer.from(grant.digest, "hex"));
}

// This is also taken by claim and submission-begin. No generation proof is inferred from attemptCount alone.
export async function readUnsubmittedIncident(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT id FROM "RnDJob" WHERE id = ${pilotJobId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "RnDAttempt" WHERE "jobId" = ${pilotJobId} FOR UPDATE`;
  const job = await tx.rnDJob.findUnique({where:{id:pilotJobId}, include:{attempts:true,target:{include:{campaign:true}}}});
  const a = job?.attempts[0];
  if (!job || job.attempts.length !== 1 || job.targetId !== pilotTargetId || job.target.campaignId !== pilotCampaignId ||
      job.target.campaign.autoAdvanceEnabled || job.target.sourceAssetId !== pilotSourceId || job.target.hairstyleId !== pilotLocalStyleId ||
      job.status !== "QUEUED" || job.attemptCount !== 0 || job.maxGenerationAttempts !== 1 || job.infrastructureRetryCount !== 1 ||
      job.leaseOwner !== null || job.leaseExpiresAt !== null || job.startedAt?.getTime() !== incidentStart ||
      job.currentPrompt !== buildRndPromptFromExport("italian-bob").prompt || !a || a.id !== incidentAttemptId ||
      a.attemptNumber !== 1 || a.prompt !== job.currentPrompt || a.promptRevision !== "reserved-v2" || a.verdict !== "REFINE" ||
      a.submittedAt !== null || a.generationStartedAt !== null || a.generationCompletedAt !== null ||
      a.errorMessage !== null || a.artifactId !== null || a.qaJson !== null || a.errorCode !== null || a.overallScore !== null ||
      a.aiGatePassed !== null || a.publicationTierPassed !== null) return null;
  const artifact = await tx.rnDAsset.findFirst({where:{OR:[pilotJobId,recoveryJobId].map(id=>({storageKey:{startsWith:"rnd/attempts/"+id+"/"}}))},select:{id:true}});
  return !artifact && await recoveryArtifactPrefixesEmpty() ? job : null;
}

// The successor primary key is the incident's permanent uniqueness constraint. Never upsert it.
export async function issueRecovery(tx: Prisma.TransactionClient, adminId: string, digest: string) {
  if (!adminId || !digestFormat.test(digest)) throw Error("RND_RECOVERY_REQUEST");
  const original = await readUnsubmittedIncident(tx);
  if (!original || original.target.status !== "QUEUED" || original.target.currentJobId !== pilotJobId) throw Error("RND_RECOVERY_INCIDENT");
  return tx.rnDJob.create({data:{id:recoveryJobId,targetId:pilotTargetId,status:"QUEUED",maxGenerationAttempts:1,
    currentPrompt:original.currentPrompt,promptVersionNumber:original.promptVersionNumber,
    planningDiagnostics:{incident:incidentAttemptId,authorizedBy:adminId,digest}}, select:{id:true}});
}

export async function checkRecoveryClaim(tx: Prisma.TransactionClient, token: string | null) {
  const original = await readUnsubmittedIncident(tx);
  if (!original || original.target.currentJobId !== pilotJobId || original.target.status !== "QUEUED") return false;
  const job = await tx.rnDJob.findUnique({where:{id:recoveryJobId},include:{attempts:{select:{id:true}}}});
  return !!job && validRecoveryToken(job.planningDiagnostics,token) && job.targetId === pilotTargetId &&
    job.currentPrompt === original.currentPrompt && job.maxGenerationAttempts === 1 && job.attemptCount === 0 &&
    job.status === "QUEUED" && job.leaseOwner === null && job.leaseExpiresAt === null &&
    job.startedAt === null && job.attempts.length === 0;
}
