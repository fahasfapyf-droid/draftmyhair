export interface QuotaBlockedAttemptSnapshot {
  verdict: string | null;
  promptRevision: string | null;
  generationStartedAt: Date | null;
  submittedAt: Date | null;
  generationCompletedAt: Date | null;
  artifactId: string | null;
  errorCode: string | null;
}

/**
 * A reservation can be reset only when the current Gemini assistant turn
 * explicitly rejected generation for quota and no generated artifact exists.
 * The caller must additionally fence the active R&D job lease.
 */
export function isQuotaBlockedAttemptSafe(attempt: QuotaBlockedAttemptSnapshot): boolean {
  return attempt.verdict === "REFINE" &&
    attempt.promptRevision === "reserved-v2" &&
    attempt.generationStartedAt !== null &&
    attempt.generationCompletedAt === null &&
    attempt.artifactId === null &&
    ((attempt.errorCode === "RND_SUBMISSION_UNCERTAIN" && attempt.submittedAt === null) ||
      (attempt.errorCode === "RND_SUBMITTED" && attempt.submittedAt !== null));
}
