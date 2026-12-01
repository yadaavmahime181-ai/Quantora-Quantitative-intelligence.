"use client";
/**
 * Reports — generated on demand from the selected business's latest analysis
 * (Module 2/3) and from saved idea evaluations (Module 1). Nothing here is
 * placeholder content: a report only appears when its data exists.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ChevronRight, Lightbulb, Upload } from "lucide-react";
import API from "@/config/api";
import { useEngine, PageHeader, Card, Empty, Level } from "@/components/q/ui";
import { REPORTS } from "@/lib/reports";

export default function ReportsPage() {
  const router = useRouter();
  const { engine: e, loading, selected } = useEngine();
  const [ideas, setIdeas] = useState(null);

  useEffect(() => { API.get("/ideas").then((r) => setIdeas(r.data.projects || [])).catch(() => setIdeas([])); }, []);

  const s = e?.summary;
  return (
    <div className="q-page-shell">
      <PageHeader icon={FileText} title="Reports" subtitle={selected ? `${selected.businessName}${s ? ` · data ${s.period_start} → ${s.period_end}` : ""} · generated from your latest analysis` : "Reports are generated from your analysed data"} />

      <h3 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: 12 }}>Business reports</h3>
      {loading && !e ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><div className="q-spinner" style={{ width: 26, height: 26 }} /></div>
      ) : !e ? (
        <Empty icon={Upload} title="No analysis yet" desc="Upload your sales data and Quantora will build these reports from it." action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/analytics/ml")}>Upload data</button>} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))", gap: 14, marginBottom: 28 }}>
          {REPORTS.map((r) => (
            <button key={r.key} className="q-card q-card-hover" onClick={() => router.push(`/reports/${r.key}`)}
              style={{ padding: 20, textAlign: "left", cursor: "pointer", fontFamily: "inherit", display: "flex", flexDirection: "column", gap: 8 }}>
              <span style={{ width: 34, height: 34, borderRadius: 9, background: "var(--q-accent-subtle)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><FileText size={17} color="var(--q-accent)" /></span>
              <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--q-text-1)" }}>{r.title}</span>
              <span style={{ fontSize: "0.8rem", color: "var(--q-text-3)", lineHeight: 1.5 }}>{r.desc}</span>
              <span style={{ marginTop: "auto", fontSize: "0.8rem", fontWeight: 600, color: "var(--q-accent)", display: "inline-flex", alignItems: "center", gap: 4 }}>Open report <ChevronRight size={14} /></span>
            </button>
          ))}
        </div>
      )}

      <h3 style={{ fontSize: "0.95rem", fontWeight: 700, margin: "8px 0 12px" }}>New business feasibility reports</h3>
      <Card pad={0}>
        {ideas === null ? (
          <div style={{ padding: 20, color: "var(--q-text-3)", fontSize: "0.85rem" }}>Loading…</div>
        ) : ideas.length === 0 ? (
          <div style={{ padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.87rem", color: "var(--q-text-3)" }}>No idea evaluations yet. Test a new business idea to get a full feasibility report.</span>
            <button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/idea-flow")}><Lightbulb size={14} /> Evaluate an idea</button>
          </div>
        ) : ideas.map((p, i) => (
          <button key={p.id} onClick={() => router.push(`/ideas/${p.id}`)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "14px 20px", background: "none", border: "none", borderTop: i ? "1px solid var(--q-border-subtle)" : "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
            <Lightbulb size={18} color="var(--q-accent)" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 600, color: "var(--q-text-1)" }}>{p.title}</span>
              <span style={{ fontSize: "0.78rem", color: "var(--q-text-4)" }}>{[p.businessType, p.location, new Date(p.updatedAt).toLocaleDateString()].filter(Boolean).join(" · ")}</span>
            </span>
            {p.score != null && <span style={{ fontWeight: 700 }}>{p.score}/100</span>}
            {p.verdict && <Level level={p.verdict} />}
            <ChevronRight size={16} color="var(--q-text-4)" />
          </button>
        ))}
      </Card>
    </div>
  );
}
