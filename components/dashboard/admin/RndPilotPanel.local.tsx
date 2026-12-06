"use client";
import { useEffect,useState } from "react";
type Status={job:{id:string,status:string,attemptCount:number,maxGenerationAttempts:number}|null,catalog:{total:number,existing:number,missing:number,conflicts:number},stageEnabled:boolean,generationEnabled:boolean};
export function RndPilotPanel(){
 const [status,setStatus]=useState<Status|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 async function refresh(){const r=await fetch("/api/rnd/pilot",{cache:"no-store"});if(!r.ok)throw Error("Pilot scope unavailable ("+r.status+")");setStatus(await r.json())}
 useEffect(()=>{void refresh().catch(e=>setNotice(e.message))},[]);
 async function stage(){setBusy(true);setNotice("");try{const r=await fetch("/api/rnd/pilot",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({purpose:"STAGE_ITALIAN_BOB_PILOT"})});if(!r.ok){const detail=await r.json().catch(()=>null);const code=typeof detail?.code==="string"&&/^RND_PILOT_[A-Z_]+$/.test(detail.code)?detail.code:"UNKNOWN";throw Error("Staging refused ("+r.status+"): "+code);}setNotice("Pilot staged. No worker or generation started.");await refresh()}catch(e){setNotice(e instanceof Error?e.message:"Staging failed")}finally{setBusy(false)}}
 return <section className="space-y-4 rounded-xl border border-border p-5"><h2 className="text-lg font-semibold">Isolated Italian Bob pilot</h2><p>One job, one maximum generation attempt. Historical jobs are excluded. Staging does not start the worker.</p>
 {status&&<><p>Catalog: {status.catalog.existing} / {status.catalog.total}; missing {status.catalog.missing}; conflicts {status.catalog.conflicts}.</p><p>{status.job?status.job.id+" | "+status.job.status+" | attempts "+status.job.attemptCount+"/"+status.job.maxGenerationAttempts:"No pilot job staged."}</p><p>Generation: {status.generationEnabled?"separately enabled":"locked"}</p></>}
 <button type="button" className="rounded-md border border-border px-3 py-2 disabled:opacity-50" disabled={busy||!status?.stageEnabled||!!status.job||!!status.catalog.conflicts} onClick={()=>void stage()}>Stage one Italian Bob job (no generation)</button><p role="status">{notice}</p></section>
}
