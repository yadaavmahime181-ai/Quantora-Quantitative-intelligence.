"use client";
/**
 * Quantora shared UI kit — small, consistent building blocks used by the
 * three modules (New Business, Growth & Optimization, Data Analytics) so the
 * whole product shares one visual language (tokens from globals.css).
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  UploadCloud, FileSpreadsheet, X, CheckCircle2, AlertCircle, Lightbulb, TrendingUp,
  BarChart3, ArrowRight, Info, Sparkles,
} from "lucide-react";
import API from "@/config/api";
import { useBusiness } from "@/context/BusinessContext";
import { resolveCurrency } from "@/lib/currency";

// ── Number formatting ─────────────────────────────────────────────────────────
export function formatMoney(v, sym = "₹", compact = true) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (compact && sym === "₹") {
    if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
    if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`;
  } else if (compact) {
    if (a >= 1e9) return `${s}${sym}${(a / 1e9).toFixed(2)}B`;
    if (a >= 1e6) return `${s}${sym}${(a / 1e6).toFixed(2)}M`;
    if (a >= 1e4) return `${s}${sym}${(a / 1e3).toFixed(1)}K`;
  }
  return `${s}${sym}${a.toLocaleString("en-IN", { maximumFractionDigits: a < 100 ? 2 : 0 })}`;
}
export const fmtPct = (v, d = 1) => (v === null || v === undefined || Number.isNaN(Number(v)) ? "—" : `${Number(v).toFixed(d)}%`);
export const fmtSigned = (v, d = 1) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${Number(v).toFixed(d)}%`);
export const fmtNum = (v, d = 0) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d }));

/** Hook: currency symbol + formatter for the selected business. */
export function useMoney() {
  const { metrics, selected } = useBusiness();
  const sym = resolveCurrency(metrics, selected);
  return { sym, money: (v, compact = true) => formatMoney(v, sym, compact) };
}

/** Hook: the Quantora engine output for the selected business (or null). */
export function useEngine() {
  const { mlAnalytics, hasMLData, mlLoading, selected, refreshMetrics } = useBusiness();
  const engine = hasMLData ? mlAnalytics?.mlResults?.engine || null : null;
  return { engine, mlAnalytics, loading: mlLoading, selected, refresh: refreshMetrics, legacy: hasMLData ? mlAnalytics?.mlResults : null };
}

// ── Layout primitives ─────────────────────────────────────────────────────────
export function PageHeader({ icon: Icon, title, subtitle, actions, eyebrow }) {
  return (
    <div className="q-page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", minWidth: 0 }}>
        {Icon && (
          <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--q-accent-subtle)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Icon size={20} color="var(--q-accent)" />
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          {eyebrow && <div style={{ fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--q-accent)", marginBottom: 2 }}>{eyebrow}</div>}
          <h1 className="q-page-title">{title}</h1>
          {subtitle && <p className="q-page-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>}
    </div>
  );
}

export function Card({ title, sub, right, children, pad = 20, style, id }) {
  return (
    <section className="q-card" style={{ padding: pad, minWidth: 0, ...style }} id={id}>
      {(title || right) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
          <div style={{ minWidth: 0 }}>
            {title && <h3 style={{ fontWeight: 700, fontSize: "0.98rem" }}>{title}</h3>}
            {sub && <div style={{ fontSize: "0.8rem", color: "var(--q-text-3)", marginTop: 2 }}>{sub}</div>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Grid({ cols = 2, gap = 16, children, style }) {
  return <div className={`q-grid q-grid-${cols}`} style={{ gap, ...style }}>{children}</div>;
}

export function Stat({ label, value, sub, tone, icon: Icon, hint }) {
  const color = tone === "good" ? "var(--q-success)" : tone === "bad" ? "var(--q-danger)" : tone === "warn" ? "var(--q-warning)" : "var(--q-text-1)";
  return (
    <div className="q-kpi-card" style={{ padding: "16px 18px" }} title={hint}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span className="q-kpi-label" style={{ marginBottom: 0 }}>{label}</span>
        {Icon && <Icon size={15} color="var(--q-text-4)" />}
      </div>
      <div style={{ fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color, lineHeight: 1.2, wordBreak: "break-word" }}>{value}</div>
      {sub && <div className="q-kpi-sub">{sub}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="q-tabs" role="tablist" style={{ overflowX: "auto", marginBottom: 20 }}>
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={active === t.key} className={`q-tab${active === t.key ? " active" : ""}`} onClick={() => onChange(t.key)} style={{ whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: "none", borderBottom: active === t.key ? "2px solid var(--q-blue)" : "2px solid transparent", fontFamily: "inherit" }}>
          {t.icon && <t.icon size={14} />}{t.label}
          {t.count != null && <span className="q-badge q-badge-neutral" style={{ padding: "0 6px", fontSize: "0.68rem" }}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

const LEVEL = {
  high: { cls: "q-badge-danger", label: "High" },
  medium: { cls: "q-badge-warning", label: "Medium" },
  low: { cls: "q-badge-success", label: "Low" },
  High: { cls: "q-badge-danger", label: "High" },
  Medium: { cls: "q-badge-warning", label: "Medium" },
  Low: { cls: "q-badge-info", label: "Low" },
};
export function Level({ level, suffix = "" }) {
  const l = LEVEL[level] || { cls: "q-badge-neutral", label: level };
  return <span className={`q-badge ${l.cls}`}>{l.label}{suffix}</span>;
}

/** Distinguishes measured data from predictions and assumption-based estimates. */
export function KindTag({ kind }) {
  const map = {
    actual: { label: "From your data", cls: "q-badge-success" },
    prediction: { label: "Prediction", cls: "q-badge-info" },
    assumption: { label: "Estimate", cls: "q-badge-warning" },
    info: { label: "Info", cls: "q-badge-neutral" },
  };
  const m = map[kind] || map.info;
  return <span className={`q-badge ${m.cls}`} style={{ fontSize: "0.68rem" }}>{m.label}</span>;
}

export function ScoreRing({ score, size = 132, label = "/ 100" }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, score || 0)) / 100 * c;
  const color = score >= 65 ? "var(--q-success)" : score >= 50 ? "var(--q-warning)" : "var(--q-danger)";
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }} role="img" aria-label={`Score ${score} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--q-surface-3)" strokeWidth={10} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={10} strokeLinecap="round"
          strokeDasharray={`${p} ${c - p}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size > 100 ? "2rem" : "1.3rem", fontWeight: 800, lineHeight: 1 }}>{score ?? "—"}</span>
        <span style={{ fontSize: "0.72rem", color: "var(--q-text-4)" }}>{label}</span>
      </div>
    </div>
  );
}

export function Bar({ value, max = 100, color = "var(--q-blue)", height = 6 }) {
  const w = Math.max(0, Math.min(100, (Number(value) || 0) / (max || 1) * 100));
  return (
    <div className="q-progress-track" style={{ height }}>
      <div style={{ height: "100%", width: `${w}%`, background: color, borderRadius: 3 }} />
    </div>
  );
}

export function Empty({ icon: Icon = Info, title, desc, action }) {
  return (
    <div className="q-empty" style={{ padding: "36px 16px" }}>
      <Icon size={30} style={{ opacity: 0.35, marginBottom: 12 }} />
      <div className="q-empty-title">{title}</div>
      {desc && <div className="q-empty-desc">{desc}</div>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

export function Note({ children, tone = "info", icon: Icon = Info }) {
  return (
    <div className={`q-alert q-alert-${tone}`} style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: "0.84rem", lineHeight: 1.55 }}>
      <Icon size={16} style={{ flexShrink: 0, marginTop: 2 }} />
      <div>{children}</div>
    </div>
  );
}

export function DataTable({ columns, rows, empty = "No data", maxHeight }) {
  if (!rows?.length) return <div style={{ color: "var(--q-text-4)", fontSize: "0.85rem", padding: 12 }}>{empty}</div>;
  return (
    <div style={{ overflowX: "auto", maxHeight, overflowY: maxHeight ? "auto" : undefined }}>
      <table className="q-table" style={{ fontSize: "0.83rem" }}>
        <thead><tr>{columns.map((c) => <th key={c.key} style={{ textAlign: c.align || "left", whiteSpace: "nowrap" }}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.id ?? r.name ?? r.product ?? ""}-${i}`}>
              {columns.map((c) => <td key={c.key} style={{ textAlign: c.align || "left", whiteSpace: c.wrap ? "normal" : "nowrap" }}>{c.render ? c.render(r) : r[c.key] ?? "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const CHART = {
  // One theme: maroon is the primary series, dark slate the contrasting one;
  // green/amber stay reserved for profit/good and warning.
  primary: "#8B1A1A", secondary: "#C0392B", ink: "#475569", green: "#059669", amber: "#D97706", grey: "#9CA3AF",
  series: ["#8B1A1A", "#D97706", "#475569", "#059669", "#E07A5F", "#5C1010", "#94A3B8", "#F0B27A"],
  axis: { fontSize: 11, fill: "#6B7280" },
  grid: "#F3F4F6",
};

// ── Upload dataset (shared by Growth, Analytics, Dashboard) ──────────────────
export function UploadDataset({ compact = false, onDone }) {
  const { selected, refreshMetrics } = useBusiness();
  const router = useRouter();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [drag, setDrag] = useState(false);
  const ACCEPT = ".csv,.xlsx,.xls,.json,.zip,.tsv,.txt";

  const pick = (f) => {
    setMsg(null);
    if (!f) return;
    const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase();
    if (!ACCEPT.split(",").includes(ext)) return setMsg({ tone: "danger", text: "Please choose a CSV, Excel (.xlsx/.xls), JSON or ZIP file." });
    if (f.size > 25 * 1024 * 1024) return setMsg({ tone: "danger", text: "File is larger than 25 MB." });
    setFile(f);
  };

  const submit = async () => {
    if (!file || !selected?.id) return;
    setBusy(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await API.post(`/businesses/${selected.id}/ml-upload`, fd, { timeout: 300000 });
      const imp = res.data?.import;
      const notes = (res.data?.fileNotes || []).join(" ");
      if (imp && imp.mapped === false) {
        // The engine analysed the file, but rows couldn't be stored in history
        setMsg({ tone: "warning", text: `Analysed the file, but its rows couldn't be added to your history${imp.error ? ` (${imp.error})` : ""} — pages built on stored records (Customers, Products, Predictions) may stay empty. Check that it has a date and a sales/amount column. ${notes}` });
      } else {
        setMsg({ tone: "success", text: `Analysed ${res.data?.summary?.cleaned_records?.toLocaleString?.() ?? ""} records${imp?.newRows != null ? ` · ${imp.newRows} new, ${imp.updatedRows} updated` : ""}.${notes ? ` ${notes}` : ""}` });
      }
      setFile(null);
      refreshMetrics?.();
      onDone?.(res.data);
    } catch (err) {
      setMsg({ tone: "danger", text: err.response?.data?.message || err.message || "Upload failed." });
    } finally {
      setBusy(false);
    }
  };

  if (!selected) {
    return <Empty icon={FileSpreadsheet} title="Add a business first" desc="Create a business profile, then upload its sales data." action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/businesses/new")}>Add business</button>} />;
  }
  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
        onClick={() => input.current?.click()}
        role="button" tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        style={{ border: `2px dashed ${drag ? "var(--q-blue)" : "var(--q-border-strong)"}`, background: drag ? "var(--q-blue-subtle)" : "var(--q-surface-2)", borderRadius: 12, padding: compact ? 18 : 28, textAlign: "center", cursor: "pointer", transition: "all 150ms" }}>
        <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => pick(e.target.files?.[0])} />
        {file ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
            <FileSpreadsheet size={20} color="var(--q-success)" />
            <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{file.name}</span>
            <span style={{ color: "var(--q-text-4)", fontSize: "0.8rem" }}>{(file.size / 1024).toFixed(0)} KB</span>
            <button type="button" className="q-btn q-btn-ghost q-btn-icon q-btn-sm" aria-label="Remove file" onClick={(e) => { e.stopPropagation(); setFile(null); }}><X size={14} /></button>
          </div>
        ) : (
          <>
            <UploadCloud size={compact ? 22 : 30} color="var(--q-text-4)" style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>Drop your sales file here, or click to browse</div>
            <div style={{ fontSize: "0.78rem", color: "var(--q-text-4)", marginTop: 4 }}>CSV, Excel (multi-sheet supported), JSON or a ZIP of these · up to 25 MB · columns are detected automatically</div>
          </>
        )}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
        <button className="q-btn q-btn-primary" disabled={!file || busy} onClick={submit}>
          {busy ? <><span className="q-spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Analysing…</> : <><Sparkles size={15} /> Analyse data</>}
        </button>
        <span style={{ fontSize: "0.78rem", color: "var(--q-text-4)" }}>New uploads are merged with earlier data; duplicates are skipped.</span>
      </div>
      {msg && (
        <div className={`q-alert q-alert-${msg.tone}`} style={{ marginTop: 12, display: "flex", gap: 8, fontSize: "0.85rem" }}>
          {msg.tone === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}<span>{msg.text}</span>
        </div>
      )}
    </div>
  );
}

/** Shown on Growth / Analytics when there is no analysis yet. */
export function NoAnalysis({ title, desc }) {
  return (
    <div className="q-card" style={{ padding: 28, maxWidth: 760, margin: "12px auto" }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <BarChart3 size={34} style={{ opacity: 0.3, marginBottom: 10 }} />
        <h2 style={{ fontSize: "1.2rem", fontWeight: 700 }}>{title}</h2>
        <p style={{ color: "var(--q-text-3)", fontSize: "0.92rem", marginTop: 6 }}>{desc}</p>
      </div>
      <UploadDataset />
      <div style={{ marginTop: 18, fontSize: "0.8rem", color: "var(--q-text-3)", lineHeight: 1.6 }}>
        <b>Works best with:</b> Date, Sales/Revenue, Product, Category, Quantity, Cost or Profit, Customer ID, Region, Marketing Channel & Spend, Stock.
        Only Date and Sales are required — every extra column unlocks more analysis.
      </div>
    </div>
  );
}

// ── The three Quantora modules ───────────────────────────────────────────────
export const MODULES = [
  { key: "new", title: "New Business Analysis", desc: "Test an idea before you invest: market, location, competitors, pricing, break-even, ROI and a feasibility score.", path: "/idea-flow", icon: Lightbulb, color: "#8B1A1A", bg: "#FDF2F2" },
  { key: "growth", title: "Existing Business Growth", desc: "Health score, risks, products, inventory, costs, forecasts and a prioritised action plan from your data.", path: "/growth", icon: TrendingUp, color: "#059669", bg: "#ECFDF5" },
  { key: "analytics", title: "Data Analytics & Visualization", desc: "Upload any sales file: data quality checks, automatic KPIs, interactive charts, margins and forecasts.", path: "/analytics/ml", icon: BarChart3, color: "#8B1A1A", bg: "#FDF2F2" },
];

export function ModuleLauncher() {
  const router = useRouter();
  return (
    <div className="q-grid q-grid-3" style={{ gap: 14, marginBottom: 24 }}>
      {MODULES.map((m) => (
        <button key={m.key} onClick={() => router.push(m.path)} className="q-card q-card-hover"
          style={{ textAlign: "left", padding: 18, cursor: "pointer", fontFamily: "inherit", display: "flex", flexDirection: "column", gap: 10, border: "1px solid var(--q-border)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 9, background: m.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <m.icon size={18} color={m.color} />
            </div>
            <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--q-text-1)" }}>{m.title}</span>
          </div>
          <span style={{ fontSize: "0.82rem", color: "var(--q-text-3)", lineHeight: 1.55 }}>{m.desc}</span>
          <span style={{ fontSize: "0.8rem", fontWeight: 600, color: m.color, display: "inline-flex", alignItems: "center", gap: 4 }}>Open <ArrowRight size={13} /></span>
        </button>
      ))}
    </div>
  );
}
