import { prisma } from "@/lib/prisma";
import catalog from "./data/dmh-promptversion-export.json";
import { verifiedHumanApproval, type ApprovalEvidence } from "./promotion-provenance";

export type PreviewStyle = {
  id: string; name: string; serviceType: string; gender: string; category: string | null;
  isActive: boolean; lastApprovedRating: { score: number; approvedAt: string } | null;
};
type ApprovedAttempt = ApprovalEvidence & {
  verdict: string;
  job: { status: string; target: { status: string; hairstyleId: string | null } };
};
export function latestApprovedRatings(attempts: ApprovedAttempt[]) {
  const ratings = new Map<string, { score: number; approvedAt: string }>();
  for (const attempt of attempts) {
    const target = attempt.job.target;
    if (attempt.verdict !== "APPROVED" || attempt.job.status !== "COMPLETED" ||
        target.status !== "APPROVED" || !target.hairstyleId || !verifiedHumanApproval(attempt)) continue;
    const approvedAt = (attempt.qaJson as { humanApproval: { approvedAt: string } }).humanApproval.approvedAt;
    const current = ratings.get(target.hairstyleId);
    if (!current || Date.parse(approvedAt) > Date.parse(current.approvedAt)) {
      ratings.set(target.hairstyleId, { score: Number(attempt.overallScore), approvedAt });
    }
  }
  return ratings;
}

export async function previewDashboardStyles(): Promise<PreviewStyle[]> {
  const attempts = await prisma.rnDAttempt.findMany({
    where: { verdict: "APPROVED", job: { status: "COMPLETED", target: { status: "APPROVED", hairstyleId: { in: catalog.styles.map(s => s.id) } } } },
    select: {
      id: true, jobId: true, attemptNumber: true, prompt: true, artifactId: true, overallScore: true,
      aiGatePassed: true, publicationTierPassed: true, qaJson: true, verdict: true,
      artifact: { select: { id: true, kind: true, checksum: true, storageKey: true } },
      job: { select: { status: true, target: { select: { status: true, hairstyleId: true } } } },
    },
    orderBy: { id: "asc" },
  });
  const ratings = latestApprovedRatings(attempts);
  return catalog.styles.map(s => ({
    id: s.id, name: s.name, serviceType: s.serviceType, gender: s.gender, category: s.category,
    isActive: s.isActive, lastApprovedRating: ratings.get(s.id) ?? null,
  })).sort((a,b) => a.serviceType.localeCompare(b.serviceType) || a.name.localeCompare(b.name));
}
