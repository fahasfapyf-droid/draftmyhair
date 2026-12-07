import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pilotJobId, recoveryJobId } from "../../lib/rnd/pilot-contract.local";
import { reserveRecoveryDispatch } from "./pilot-recovery-marker";

test("only a separate successor directory can be reserved, once; original evidence is unchanged",async()=>{
  const local=await mkdtemp(path.join(os.tmpdir(),"dmh-marker-fixture-"));
  try {
    const root=path.join(local,"DraftMyHair","RND");
    const original=path.join(root,pilotJobId);
    const privateRoot=path.join(local,"DraftMyHair","RecoveryPrivate");
    await mkdir(privateRoot,{recursive:true});
    const successor=path.join(privateRoot,recoveryJobId);
    await mkdir(original,{recursive:true});
    await assert.rejects(reserveRecoveryDispatch(local,successor));
    const marker=path.join(original,"dispatch-once.marker");
    await writeFile(marker,"");
    const before=await stat(marker);
    await assert.rejects(reserveRecoveryDispatch(local,original),/OUTPUT_SCOPE/);
    const results=await Promise.allSettled([reserveRecoveryDispatch(local,successor),reserveRecoveryDispatch(local,successor)]);
    assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
    await assert.rejects(reserveRecoveryDispatch(local,successor));
    assert.equal((await stat(marker)).mtimeMs,before.mtimeMs);
    assert.equal((await readFile(marker)).length,0);
    assert.ok((await stat(path.join(successor,"dispatch-once.marker"))).isFile());
  } finally { await rm(local,{recursive:true,force:true}); }
});
