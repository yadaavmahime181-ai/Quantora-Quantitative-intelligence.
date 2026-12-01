"use client";
/**
 * Printable business report built from the selected business's latest
 * analysis (engine output). "Save as PDF" uses the browser's print dialog;
 * "Download data" exports the exact numbers behind the report as JSON.
 */
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Printer, Download, FileText } from "lucide-react";
import {
  ResponsiveContainer, ComposedChart, Area, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import { useEngine, useMoney, Level, NoAnalysis, CHART, fmtPct, fmtNum } from "@/components/q/ui";
import CheckUp from "@/components/q/CheckUp";
import { REPORTS } from "@/lib/reports";

const H = ({ children }) => <h2 className="q-report-h2">{children}</h2>;
const Row = ({ k, v }) => <tr><td style={{ color: "var(--q-text-3)", padding: "5px 12px 5px 0", whiteSpace: "nowrap" }}>{k}</td><td style={{ padding: "5px 0", fontWeight: 600 }}>{v}</td></tr>;
const T = ({ head, rows }) => (
  <table className="q-report-table">
    <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
  </table>
);

function Overview({ e, money }) {
  const s = e.summary || {};
  return (
    <section>
      <H>Summary</H>
      <table><tbody>
        <Row k="Period" v={`${s.period_start} → ${s.period_end}`} />
        <Row k="Revenue" v={money(s.total_revenue, false)} />
        <Row k="Gross profit" v={`${money(s.gross_profit, false)} (${fmtPct(s.gross_margin_pct)} margin)`} />
        <Row k="Net profit" v={`${money(s.net_profit, false)} (${fmtPct(s.net_margin_pct)})${s.net_profit_basis ? ` — ${s.net_profit_basis}` : ""}`} />
        <Row k="Orders · average order" v={`${fmtNum(s.orders)} · ${money(s.avg_order_value, false)}`} />
        <Row k="Customers · products" v={`${fmtNum(s.customers)} · ${fmtNum(s.products)}`} />
        <Row k="Growth (last 3 months vs prior 3)" v={fmtPct(s.revenue_growth_3m_pct)} />
        <Row k="Year-on-year growth" v={fmtPct(s.yoy_growth_pct)} />
      </tbody></table>
    </section>
  );
}

function Health({ e }) {
  const h = e.health || {};
  if (!h.available) return null;
  return (
    <section>
      <H>Business health score: {h.score}/100 ({h.grade})</H>
      <T head={["Component", "Score", "Weight", "What it measures"]} rows={(h.components || []).map((c) => [c.label, c.score, `${c.weight_pct}%`, c.detail])} />
      <div className="q-report-cols">
        <div><b>Strengths</b><ul>{(h.strengths || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div><b>Needs improvement</b><ul>{(h.weaknesses || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      </div>
      <p className="q-report-note">{h.method}</p>
    </section>
  );
}

function Sales({ e, money }) {
  const fc = e.forecast?.revenue || {};
  const data = [
    ...(fc.history || []).map((p) => ({ label: p.label, actual: p.actual ?? p.value })),
    ...(fc.forecast || []).map((p) => ({ label: p.label, forecast: p.value, band: [p.lower, p.upper] })),
  ];
  const sl = e.sales || {};
  return (
    <section>
      <H>Sales performance</H>
      {sl.trend_text && <p>{sl.trend_text}</p>}
      {data.length > 0 && (
        <div style={{ height: 260, margin: "10px 0" }}>
          <ResponsiveContainer>
            <ComposedChart data={data}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" tick={CHART.axis} minTickGap={24} />
              <YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={74} />
              <Tooltip formatter={(v) => (Array.isArray(v) ? `${money(v[0], false)} – ${money(v[1], false)}` : money(v, false))} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="actual" name="Monthly revenue" fill={CHART.primary} isAnimationActive={false} />
              <Area dataKey="band" name="Forecast range (80%)" fill={CHART.primary} fillOpacity={0.12} stroke="none" isAnimationActive={false} />
              <Line dataKey="forecast" name="Forecast" stroke={CHART.ink} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {(sl.by_category || []).length > 0 && <T head={["Category", "Revenue", "Share", "Margin"]} rows={sl.by_category.slice(0, 10).map((c) => [c.name, money(c.revenue, false), fmtPct(c.share_pct), c.margin_pct != null ? fmtPct(c.margin_pct) : "—"])} />}
    </section>
  );
}

function Products({ e, money }) {
  const p = e.products || {};
  if (!p.available) return null;
  return (
    <section>
      <H>Products</H>
      <T head={["Best sellers", "Revenue", "Profit", "Recommended action"]} rows={(p.best_sellers || []).slice(0, 8).map((x) => [x.name, money(x.revenue, false), x.profit != null ? money(x.profit, false) : "—", x.action])} />
      {(p.loss_making || []).length > 0 && (<>
        <p style={{ marginTop: 12 }}><b>{p.loss_making.length} product(s) sell at a loss</b> — the largest:</p>
        <T head={["Product", "Revenue", "Loss", "Why"]} rows={p.loss_making.slice(0, 6).map((x) => [x.name, money(x.revenue, false), money(x.profit, false), x.reason])} />
      </>)}
    </section>
  );
}

function Customers({ e, money }) {
  const c = e.customers || {};
  if (!c.available) return null;
  return (
    <section>
      <H>Customers</H>
      <p>{fmtNum(c.total_customers)} identified customers · {fmtPct(c.repeat_rate_pct)} bought more than once · {fmtNum(c.inactive_customers)} inactive for over {c.inactive_window_days} days · top 10% of customers bring {fmtPct(c.top10pct_share_pct)} of revenue.</p>
      <T head={["Segment", "Customers", "Revenue share", "What to do"]} rows={(c.segments || []).map((s) => [s.segment, fmtNum(s.customers), fmtPct(s.revenue_share_pct), s.action])} />
      <p className="q-report-note">{c.method}</p>
    </section>
  );
}

function Risks({ e }) {
  const r = e.risks || {};
  return (
    <section>
      <H>Risks — overall level: {r.risk_level || "—"}</H>
      {(r.items || []).map((x, i) => (
        <div key={`${x.id}-${i}`} className="q-report-item">
          <div><Level level={x.level} /> <b>{x.title}</b> <span style={{ color: "var(--q-text-4)" }}>· {x.area}</span></div>
          <div>{x.explanation}</div>
          {x.evidence && <div style={{ color: "var(--q-text-3)" }}>Evidence: {x.evidence}</div>}
          {x.recommendation && <div><b>Do:</b> {x.recommendation}</div>}
        </div>
      ))}
      {r.method && <p className="q-report-note">{r.method}</p>}
    </section>
  );
}

function Actions({ e }) {
  const a = Array.isArray(e.actions) ? e.actions : [];
  if (!a.length) return null;
  return (
    <section>
      <H>Prioritised action plan</H>
      {a.slice(0, 10).map((x, i) => (
        <div key={i} className="q-report-item">
          <div><b>{x.rank}. {x.title}</b> <span style={{ color: "var(--q-text-4)" }}>· {x.area} · priority {x.priority || "—"} · effort {x.effort || "—"}</span></div>
          <div>{x.what}</div>
          {x.why && <div><b>Why:</b> {x.why}</div>}
          {(x.how || []).length > 0 && <div><b>How:</b> {x.how.join(" ")}</div>}
          {x.impact && <div><b>Expected impact (estimate):</b> {x.impact}</div>}
        </div>
      ))}
    </section>
  );
}

function Insights({ e }) {
  const ins = Array.isArray(e.insights) ? e.insights : [];
  if (!ins.length) return null;
  return (
    <section>
      <H>Key questions answered from your data</H>
      {ins.map((i, n) => <div key={n} className="q-report-item"><b>{i.question}</b><div>{i.answer}</div></div>)}
    </section>
  );
}

function Forecast({ e, money }) {
  const fc = e.forecast?.revenue || {};
  if (!fc.available) return null;
  return (
    <section>
      <H>Revenue forecast (prediction)</H>
      <p>Model: {fc.model_label} · backtest error (MAPE) {fmtPct(fc.backtest_mape)} · next {fc.horizon_months} months.</p>
      <T head={["Month", "Forecast", "Likely range (80%)"]} rows={(fc.forecast || []).map((p) => [p.label, money(p.value, false), `${money(p.lower, false)} – ${money(p.upper, false)}`])} />
      <div className="q-report-cols">
        <div><b>Assumptions</b><ul>{(fc.assumptions || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div><b>Limitations</b><ul>{(fc.limitations || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      </div>
    </section>
  );
}

function DataNotes({ e }) {
  const d = e.data_profile || {};
  return (
    <section>
      <H>Data quality: {d.quality_grade} ({d.quality_score}/100)</H>
      <p>{fmtNum(d.rows_received)} rows received, {fmtNum(d.rows_analyzed)} analysed, {fmtNum(d.duplicates_removed)} duplicates removed.</p>
      <ul>{(d.issues || []).map((it, i) => <li key={i}>{it.message}</li>)}</ul>
    </section>
  );
}

const SECTIONS = { Overview, Health, Sales, Products, Customers, Risks, Actions, Insights, Forecast, DataNotes };

export default function ReportView() {
  const { type } = useParams();
  const router = useRouter();
  const { engine: e, loading, selected } = useEngine();
  const { money } = useMoney();
  const def = REPORTS.find((r) => r.key === type);

  if (!def) return <div className="q-page-shell"><NoAnalysis title="Unknown report" desc="Choose a report from the Reports page." /></div>;
  if (loading && !e) return <div className="q-page-shell"><div style={{ display: "flex", justifyContent: "center", padding: 80 }}><div className="q-spinner" style={{ width: 32, height: 32 }} /></div></div>;
  if (!e) return <div className="q-page-shell"><NoAnalysis title="No analysis yet" desc="Upload your sales data first — reports are built from your analysed data." /></div>;

  const download = () => {
    const blob = new Blob([JSON.stringify({ report: def.title, business: selected?.businessName, generatedAt: new Date().toISOString(), data: e }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(selected?.businessName || "business").replace(/[^a-z0-9]+/gi, "-")}-${def.key}-report.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="q-page-shell" style={{ maxWidth: 980 }}>
      <div className="q-no-print" style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <button className="q-btn q-btn-ghost q-btn-sm" onClick={() => router.push("/reports")}><ArrowLeft size={14} /> All reports</button>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={download}><Download size={14} /> Download data</button>
          <button className="q-btn q-btn-primary q-btn-sm" onClick={() => window.print()}><Printer size={14} /> Print / Save as PDF</button>
        </div>
      </div>
      <article className="q-card q-report">
        <header style={{ display: "flex", justifyContent: "space-between", gap: 12, borderBottom: "2px solid var(--q-accent)", paddingBottom: 14, marginBottom: 8 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--q-accent)", fontWeight: 700, fontSize: "0.8rem", letterSpacing: "0.06em", textTransform: "uppercase" }}><FileText size={14} /> Quantora report</div>
            <h1 style={{ fontSize: "1.6rem", marginTop: 4 }}>{def.title}</h1>
            <div style={{ color: "var(--q-text-3)", fontSize: "0.9rem" }}>{selected?.businessName} · data {e.summary?.period_start} → {e.summary?.period_end}</div>
          </div>
          <div style={{ textAlign: "right", fontSize: "0.8rem", color: "var(--q-text-3)" }}>Generated<br />{new Date().toLocaleString()}</div>
        </header>
        {def.sections.map((s) => {
          if (s === "CheckUp") return <section key={s}><CheckUp e={e} money={money} /></section>;
          const C = SECTIONS[s];
          return C ? <C key={s} e={e} money={money} /> : null;
        })}
        <footer className="q-report-note" style={{ marginTop: 24, borderTop: "1px solid var(--q-border)", paddingTop: 10 }}>
          Figures are computed from the data you uploaded. Forecasts are statistical predictions and impact figures are estimates — both are labelled with their assumptions.
        </footer>
      </article>
    </div>
  );
}
