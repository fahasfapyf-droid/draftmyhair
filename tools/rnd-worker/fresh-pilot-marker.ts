import {lstat,mkdir,open} from "node:fs/promises";
import path from "node:path";
const old="rnd-italian-bob-pilot-20261206-001",job="rnd-italian-bob-pilot-20261207-002";
export async function reserveFreshDispatch(localAppData:string|undefined,output:string){
 if(!localAppData)throw Error("RND_FRESH_OUTPUT_SCOPE");
 const base=path.join(localAppData,"DraftMyHair");
 const root=path.join(base,"FreshPilotPrivate"),dest=path.join(root,job);
 if(path.resolve(output)!==path.resolve(dest))throw Error("RND_FRESH_OUTPUT_SCOPE");
 for(const [directory,id] of [["RND",old],["RecoveryPrivate",old+"-recovery-1"]]){
  for(const p of [path.join(base,directory),path.join(base,directory,id)]){
   const st=await lstat(p);if(!st.isDirectory()||st.isSymbolicLink())throw Error("RND_FRESH_PRIOR_MARKER");
  }
  const st=await lstat(path.join(base,directory,id,"dispatch-once.marker"));
  if(!st.isFile()||st.isSymbolicLink()||st.size!==0)throw Error("RND_FRESH_PRIOR_MARKER");
 }
 for(const p of [base,root]){const st=await lstat(p);if(!st.isDirectory()||st.isSymbolicLink())throw Error("RND_FRESH_OUTPUT_SCOPE");}
 await mkdir(dest); // exclusive, no recursive adoption
 await (await open(path.join(dest,"dispatch-once.marker"),"wx")).close();
}
