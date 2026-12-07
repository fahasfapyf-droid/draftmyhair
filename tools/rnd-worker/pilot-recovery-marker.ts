import { lstat, mkdir, open } from "node:fs/promises";
import path from "node:path";
import { pilotJobId, recoveryJobId } from "../../lib/rnd/pilot-contract.local";

export async function reserveRecoveryDispatch(localAppData: string | undefined, output: string) {
  if (!localAppData) throw Error("RND_RECOVERY_OUTPUT_SCOPE");
  const root = path.join(localAppData,"DraftMyHair","RND");
  const dest = path.join(localAppData,"DraftMyHair","RecoveryPrivate",recoveryJobId);
  if (path.resolve(output) !== path.resolve(dest)) throw Error("RND_RECOVERY_OUTPUT_SCOPE");
  const original = await lstat(path.join(root,pilotJobId,"dispatch-once.marker"));
  if (!original.isFile() || original.size !== 0) throw Error("RND_RECOVERY_INCIDENT_MARKER");
  // A pre-existing directory can contain evidence from an interrupted launch. Never adopt it.
  await mkdir(dest);
  await (await open(path.join(dest,"dispatch-once.marker"),"wx")).close();
}
