export const transportId = "rnd-no-generation-20261206-001";
export const transportPurpose = "CONNECTION_TEST" as const;
export const transportPreviewBranch = "rnd/fresh-batch-preview-deploy";
export const transportBlobStoreId = "store_ErwFOk17AEWS4n1e";

export function isTransportDeployment(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === transportPreviewBranch;
}
export const transportHeader = "x-rnd-transport";
export const transportCapability = "json-receipt-v1";
export const transportBytes = JSON.stringify({ purpose: transportPurpose, fixture: transportId, protocol: "2" });
