"use client";
import { useEffect, useMemo, useState } from "react";
import type { PreviewStyle } from "@/lib/rnd/preview-dashboard";

type Source = { id: string; displayName: string | null; originalFilename: string | null };
const labels: Record<string, string> = { HAIRSTYLE: "Hairstyles", HAIR_COLOR: "Hair color", BEARD: "Beard",
  BEARD_REMOVAL: "Clean shave", BALD: "Bald", BUZZ_CUT: "Buzz cut" };
const nameOf = (source: Source) => source.displayName || source.originalFilename || "Source photo";

export function RndPreviewTargets({ styles }: { styles: PreviewStyle[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [assigned, setAssigned] = useState<Record<string,string>>({});
  const [files, setFiles] = useState<Record<string,File | undefined>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [inputVersion, setInputVersion] = useState<Record<string,number>>({});
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/rnd/dashboard/preview-source", { cache: "no-store" }).then(async res => {
      if (!res.ok) throw new Error("Source library unavailable");
      const data = await res.json();
      if (live) { setSources(data.sources); setReady(true); }
    }).catch(() => { if (live) setNotice("Private Preview source library unavailable."); });
    return () => { live = false; };
  }, []);
  const filtered = useMemo(() => styles.filter(s =>
    (!category || s.serviceType === category) &&
    (!query.trim() || (s.name + " " + s.gender).toLowerCase().includes(query.trim().toLowerCase()))
  ), [styles, query, category]);
  async function upload(style: PreviewStyle) {
    const file = files[style.id];
    if (!file || uploading || !ready || !style.isActive) return;
    setUploading(style.id); setNotice("");
    try {
      const form = new FormData(); form.set("image", file);
      const res = await fetch("/api/rnd/dashboard/preview-source", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !data.source?.id) throw new Error(data.error || "Source upload failed");
      setSources(prev => [data.source, ...prev.filter(s => s.id !== data.source.id)]);
      setAssigned(prev => ({ ...prev, [style.id]: data.source.id }));
      setFiles(prev => ({ ...prev, [style.id]: undefined }));
      setInputVersion(prev => ({ ...prev, [style.id]: (prev[style.id] ?? 0) + 1 }));
      setNotice("Private source saved and selected for " + style.name + ".");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Source upload failed"); }
    finally { setUploading(null); }
  }
  return <section className="space-y-4 rounded-xl border border-border bg-card p-5">
    <div><h2 className="text-lg font-semibold">R&amp;D Targets</h2>
      <p className="text-sm text-muted-foreground">Pinned R&amp;D catalog: {styles.length} targets. Preview is transport-only: prepare photos, but generation and run creation remain locked.</p>
      <p className="text-xs text-muted-foreground">Rating = automated overall score of the latest verified human-approved attempt. Uploaded photos are saved privately; row selections are for this page session only. Use only approved source photos.</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Search R&D targets" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search haircuts..." className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm" />
      <select aria-label="Filter category" value={category} onChange={e => setCategory(e.target.value)} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
        <option value="">All categories</option>{Array.from(new Set(styles.map(s => s.serviceType))).map(k => <option key={k} value={k}>{labels[k] || k}</option>)}
      </select>
    </div>
    <p className="text-xs text-muted-foreground">{filtered.length} shown · {Object.values(assigned).filter(Boolean).length} source selections</p>
    <p role="status" aria-live="polite" className="text-sm">{notice}</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr className="border-b border-border"><th className="p-2">Haircut / target</th><th className="p-2">Last approved rating</th><th className="p-2">Source photo</th></tr></thead>
      <tbody>{filtered.map(style => <tr key={style.id} className="border-b border-border align-top">
        <td className="p-2"><div className="font-medium">{style.name}</div><div className="text-xs text-muted-foreground">{labels[style.serviceType] || style.serviceType} · {style.gender}{!style.isActive ? " · Inactive" : ""}</div></td>
        <td className="p-2">{style.lastApprovedRating ? <><span className="font-semibold">{style.lastApprovedRating.score.toFixed(2)}/10</span><div className="text-xs text-muted-foreground">Approved {style.lastApprovedRating.approvedAt.slice(0,10)}</div></> : <span className="text-muted-foreground">Not rated</span>}</td>
        <td className="space-y-2 p-2"><select aria-label={"Source for " + style.name} value={assigned[style.id] || ""} disabled={!ready || !style.isActive || !!uploading} onChange={e => setAssigned(prev => ({ ...prev, [style.id]: e.target.value }))} className="w-full rounded-md border border-border bg-background p-2 text-xs"><option value="">Select saved photo</option>{sources.map(s => <option key={s.id} value={s.id}>{nameOf(s)}</option>)}</select>
          <div className="flex flex-wrap items-center gap-2"><input key={inputVersion[style.id] ?? 0} type="file" accept="image/jpeg,image/png,image/webp" aria-label={"Upload source for " + style.name} disabled={!ready || !style.isActive || !!uploading} onChange={e => setFiles(prev => ({ ...prev, [style.id]: e.target.files?.[0] }))} className="max-w-52 text-xs" />
            <button type="button" disabled={!files[style.id] || !ready || !style.isActive || !!uploading} onClick={() => void upload(style)} className="rounded-md border border-border px-2 py-1 text-xs disabled:opacity-50">{uploading === style.id ? "Uploading..." : "Upload photo"}</button></div>
          {files[style.id] ? <div className="text-xs text-muted-foreground">{files[style.id]?.name}</div> : null}
        </td>
      </tr>)}</tbody>
    </table></div>
    {!filtered.length ? <p className="text-sm text-muted-foreground">No matching targets.</p> : null}
    <button type="button" disabled className="rounded-md border border-border px-4 py-2 text-sm opacity-50">Start R&amp;D run — locked</button>
  </section>;
}
