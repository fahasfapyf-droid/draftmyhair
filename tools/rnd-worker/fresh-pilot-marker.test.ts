import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { reserveFreshDispatch } from "./fresh-pilot-marker.js";
test("fresh output is exclusive, both historic markers are required and preserved",async()=>{
 const root=await mkdtemp(path.join(tmpdir(),"dmh-fresh-marker-fixture-"));
 const base=path.join(root,"DraftMyHair"),old="rnd-italian-bob-pilot-20261206-001";
 const a=path.join(base,"RND",old,"dispatch-once.marker");
 const b=path.join(base,"RecoveryPrivate",old+"-recovery-1","dispatch-once.marker");
 const output=path.join(base,"FreshPilotPrivate","rnd-italian-bob-pilot-20261207-002");
 try{
  await mkdir(path.dirname(a),{recursive:true});await writeFile(a,"");
  await mkdir(path.dirname(b),{recursive:true});await mkdir(path.dirname(output),{recursive:true});
  await assert.rejects(reserveFreshDispatch(root,output));
  await writeFile(b,"");await assert.rejects(reserveFreshDispatch(root,path.dirname(output)));
  const r=await Promise.allSettled([reserveFreshDispatch(root,output),reserveFreshDispatch(root,output),reserveFreshDispatch(root,output)]);
  assert.equal(r.filter(x=>x.status==="fulfilled").length,1);
  assert.equal((await stat(path.join(output,"dispatch-once.marker"))).size,0);
  await assert.rejects(reserveFreshDispatch(root,output));
  assert.equal((await readFile(a)).length,0);assert.equal((await readFile(b)).length,0);
 }finally{await rm(root,{recursive:true,force:true});}
});
