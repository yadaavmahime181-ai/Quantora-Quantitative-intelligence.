"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lightbulb, Plus, Trash2, MapPin } from "lucide-react";
import API from "@/config/api";
import { PageHeader, Card, Empty, Grid } from "@/components/q/ui";
import { typeLabel } from "@/lib/businessTypes";

export default function IdeasPage() {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  const load = () => API.get("/ideas").then((r) => setItems(r.data.projects)).catch(() => { setErr("Could not load projects."); setItems([]); });
  useEffect(() => { load(); }, []);
  const remove = async (id) => {
    if (!window.confirm("Delete this project? This cannot be undone.")) return;
    await API.delete(`/ideas/${id}`).catch(() => setErr("Delete failed."));
    load();
  };
  return (
    <div className="q-page-shell">
      <PageHeader icon={Lightbulb} eyebrow="Module 1" title="Saved business ideas" subtitle="Your feasibility reports"
        actions={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/idea-flow")}><Plus size={14} /> New analysis</button>} />
      {err && <div className="q-alert q-alert-danger" style={{ marginBottom: 12 }}>{err}</div>}
      {items === null ? <div className="q-spinner" style={{ margin: 40 }} /> : items.length === 0 ? (
        <Card><Empty icon={Lightbulb} title="No ideas analysed yet" desc="Describe a business idea and get a feasibility score, financial scenarios, risks and recommendations." action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/idea-flow")}>Analyse an idea</button>} /></Card>
      ) : (
        <Grid cols={3}>
          {items.map((p) => (
            <div key={p.id} className="q-card q-card-hover" style={{ padding: 18, cursor: "pointer" }} onClick={() => router.push(`/ideas/${p.id}`)} role="link" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && router.push(`/ideas/${p.id}`)}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{p.title}</div>
                  <div style={{ fontSize: "0.8rem", color: "var(--q-text-3)" }}>{typeLabel(p.businessType)}</div>
                  {p.location && <div style={{ fontSize: "0.78rem", color: "var(--q-text-4)", display: "flex", alignItems: "center", gap: 4, marginTop: 4 }}><MapPin size={12} />{p.location}</div>}
                </div>
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: "1.6rem", fontWeight: 800, color: p.score >= 65 ? "var(--q-success)" : p.score >= 50 ? "var(--q-warning)" : "var(--q-danger)" }}>{p.score ?? "—"}</div>
                  <div style={{ fontSize: "0.68rem", color: "var(--q-text-4)" }}>/ 100</div>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
                <span className="q-badge q-badge-neutral">{p.verdict}</span>
                <button className="q-btn q-btn-ghost q-btn-icon q-btn-sm" aria-label={`Delete ${p.title}`} onClick={(e) => { e.stopPropagation(); remove(p.id); }}><Trash2 size={14} /></button>
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--q-text-4)", marginTop: 6 }}>Updated {new Date(p.updatedAt).toLocaleDateString()}</div>
            </div>
          ))}
        </Grid>
      )}
    </div>
  );
}
