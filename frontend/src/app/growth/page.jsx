"use client";
/**
 * Module 2 — Existing Business Growth & Optimization.
 * Everything on this page comes from the Quantora engine output stored for
 * the selected business (mlResults.engine). Predictions and estimates are
 * labelled; nothing is filled with placeholder numbers.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer, ComposedChart, Area, Line, BarChart, Bar as RBar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, PieChart, Pie, Cell, ScatterChart, Scatter, ZAxis, ReferenceLine,
} from "recharts";
import {
  TrendingUp, Activity, AlertTriangle, ShoppingBag, Package, Megaphone, Receipt, Landmark, LineChart as LineIcon,
  GitCompare, ListChecks, Bot, RefreshCw, Upload, CheckCircle2, XCircle, Target, Stethoscope,
} from "lucide-react";
import CheckUp from "@/components/q/CheckUp";
import {
  PageHeader, Card, Grid, Stat, Tabs, Level, KindTag, ScoreRing, Bar, Empty, Note, DataTable, NoAnalysis,
  UploadDataset, useEngine, useMoney, fmtPct, fmtSigned, fmtNum, CHART,
} from "@/components/q/ui";
import API from "@/config/api";
import { Delta, BreakdownTable, ForecastChart, tip } from "@/components/q/blocks";

const TABS = [
  { key: "overview", label: "Health", icon: Activity },
  { key: "checkup", label: "Business check-up", icon: Stethoscope },
  { key: "actions", label: "Action plan", icon: ListChecks },
  { key: "risks", label: "Risks", icon: AlertTriangle },
  { key: "sales", label: "Sales", icon: TrendingUp },
  { key: "products", label: "Products", icon: ShoppingBag },
  { key: "inventory", label: "Inventory", icon: Package },
  { key: "marketing", label: "Marketing & customers", icon: Megaphone },
  { key: "expenses", label: "Expenses", icon: Receipt },
  { key: "financials", label: "ROI & financials", icon: Landmark },
  { key: "forecast", label: "Forecast", icon: LineIcon },
  { key: "compare", label: "Compare", icon: GitCompare },
];


export default function GrowthPage() {
  const router = useRouter();
  const { engine: e, mlAnalytics, loading, selected, refresh } = useEngine();
  const { money, sym } = useMoney();
  const [tab, setTab] = useState("overview");
  const [showUpload, setShowUpload] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);

  const reprocess = async () => {
    if (!selected?.id) return;
    setReprocessing(true);
    try { await API.post(`/businesses/${selected.id}/ml-reprocess`); refresh?.(); } catch { /* surfaced by empty state */ } finally { setReprocessing(false); }
  };

  if (!selected) {
    return <div className="q-page-shell"><PageHeader icon={TrendingUp} eyebrow="Module 2" title="Growth & Optimization" /><NoAnalysis title="Add your business" desc="Create a business profile and upload its sales data to get a health score, risks and an action plan." /></div>;
  }
  if (loading && !e) {
    return <div className="q-page-shell"><div style={{ display: "flex", justifyContent: "center", padding: 80 }}><div className="q-spinner" style={{ width: 32, height: 32 }} /></div></div>;
  }
  if (!e) {
    return (
      <div className="q-page-shell">
        <PageHeader icon={TrendingUp} eyebrow="Module 2" title="Growth & Optimization" subtitle={selected.businessName} />
        <NoAnalysis title="Upload your business data to begin" desc="Quantora will score your business health, flag risks, analyse products, inventory and costs, forecast sales and build a prioritised action plan." />
      </div>
    );
  }

  const s = e.summary || {};
  const counts = e.risks?.counts || {};
  return (
    <div className="q-page-shell">
      <PageHeader
        icon={TrendingUp} eyebrow="Module 2" title="Growth & Optimization"
        subtitle={`${selected.businessName} · ${s.period_start} → ${s.period_end} · ${fmtNum(e.data_profile?.rows_analyzed)} records · analysed ${mlAnalytics?.processedAt ? new Date(mlAnalytics.processedAt).toLocaleString() : ""}`}
        actions={<>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={() => setShowUpload((v) => !v)}><Upload size={14} /> Add data</button>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={reprocess} disabled={reprocessing}><RefreshCw size={14} className={reprocessing ? "q-spin" : ""} /> {reprocessing ? "Re-analysing…" : "Re-analyse"}</button>
          <button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/ai-doctor")}><Bot size={14} /> Ask the AI analyst</button>
        </>}
      />
      {showUpload && <Card style={{ marginBottom: 20 }} title="Add or update data" sub="Upload a newer export — it is merged with existing records."><UploadDataset compact onDone={() => setShowUpload(false)} /></Card>}

      <Grid cols={4} style={{ marginBottom: 20 }}>
        <Stat label="Revenue" value={money(s.total_revenue)} sub={s.revenue_growth_3m_pct != null ? `${fmtSigned(s.revenue_growth_3m_pct)} last 3 months vs prior 3` : `${s.period_start} → ${s.period_end}`} tone={s.revenue_growth_3m_pct > 0 ? "good" : s.revenue_growth_3m_pct < -5 ? "bad" : undefined} />
        <Stat label={s.operating_expenses != null ? "Net profit" : "Gross profit"} value={money(s.operating_expenses != null ? s.net_profit : s.gross_profit)} sub={s.operating_expenses != null ? `${fmtPct(s.net_margin_pct)} net margin` : s.gross_margin_pct != null ? `${fmtPct(s.gross_margin_pct)} gross margin` : "needs cost data"} tone={(s.operating_expenses != null ? s.net_profit : s.gross_profit) < 0 ? "bad" : "good"} />
        <Stat label="Orders · AOV" value={fmtNum(s.orders)} sub={`Avg order ${money(s.avg_order_value, false)} (${s.order_basis})`} />
        <Stat label="Open risks" value={`${counts.high || 0} high · ${counts.medium || 0} med`} sub={`Risk level: ${e.risks?.risk_level || "—"}`} tone={(counts.high || 0) > 0 ? "bad" : "good"} />
      </Grid>

      <Tabs tabs={TABS.map((t) => (t.key === "risks" ? { ...t, count: e.risks?.items?.length } : t.key === "actions" ? { ...t, count: e.actions?.length } : t))} active={tab} onChange={setTab} />

      {tab === "overview" && <Overview e={e} money={money} setTab={setTab} />}
      {tab === "checkup" && <CheckUp e={e} money={money} />}
      {tab === "actions" && <Actions e={e} />}
      {tab === "risks" && <Risks e={e} />}
      {tab === "sales" && <Sales e={e} money={money} />}
      {tab === "products" && <Products e={e} money={money} />}
      {tab === "inventory" && <Inventory e={e} money={money} />}
      {tab === "marketing" && <Marketing e={e} money={money} />}
      {tab === "expenses" && <Expenses e={e} money={money} />}
      {tab === "financials" && <Financials e={e} money={money} sym={sym} />}
      {tab === "forecast" && <Forecast e={e} money={money} />}
      {tab === "compare" && <Compare e={e} money={money} />}
    </div>
  );
}

// ── Overview / Health ─────────────────────────────────────────────────────────
function Overview({ e, money, setTab }) {
  const h = e.health || {};
  const pl = e.pipelines?.existing_business_analysis || {};
  return (
    <>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Business health score" sub="Weighted from the components on the right" right={h.grade && <span className={`q-badge ${h.score >= 65 ? "q-badge-success" : h.score >= 50 ? "q-badge-warning" : "q-badge-danger"}`}>{h.grade}</span>}>
          {h.available === false ? <Empty title="Not enough data" desc={h.reason} /> : (
            <div style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
              <ScoreRing score={h.score} />
              <div style={{ flex: 1, minWidth: 200, fontSize: "0.85rem", lineHeight: 1.6 }}>
                {h.strengths?.length > 0 && <div style={{ marginBottom: 8 }}><b style={{ color: "var(--q-success)" }}>Strengths</b>{h.strengths.map((x) => <div key={x} style={{ display: "flex", gap: 6 }}><CheckCircle2 size={14} color="var(--q-success)" style={{ flexShrink: 0, marginTop: 3 }} />{x}</div>)}</div>}
                {h.weaknesses?.length > 0 && <div><b style={{ color: "var(--q-danger)" }}>Needs improvement</b>{h.weaknesses.map((x) => <div key={x} style={{ display: "flex", gap: 6 }}><XCircle size={14} color="var(--q-danger)" style={{ flexShrink: 0, marginTop: 3 }} />{x}</div>)}</div>}
              </div>
            </div>
          )}
          <p style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 14 }}>{h.method}</p>
        </Card>
        <Card title="Score breakdown" sub="Each component is a 0–100 score from one measured metric">
          {(h.components || []).map((c) => (
            <div key={c.key} style={{ marginBottom: 11 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: 3, gap: 8 }}>
                <span style={{ fontWeight: 600 }}>{c.label} <span style={{ color: "var(--q-text-4)", fontWeight: 400 }}>· weight {c.weight_pct}%</span></span>
                <span style={{ fontWeight: 700, color: c.score >= 70 ? "var(--q-success)" : c.score >= 45 ? "var(--q-warning)" : "var(--q-danger)" }}>{c.score}</span>
              </div>
              <Bar value={c.score} color={c.score >= 70 ? "var(--q-success)" : c.score >= 45 ? "var(--q-warning)" : "var(--q-danger)"} />
              <div style={{ fontSize: "0.75rem", color: "var(--q-text-3)", marginTop: 3 }}>{c.detail}</div>
            </div>
          ))}
        </Card>
      </Grid>
      <Grid cols={2}>
        <Card title="Top priorities" sub="From your action plan" right={<button className="q-btn q-btn-ghost q-btn-sm" onClick={() => setTab("actions")}>View all</button>}>
          {(e.actions || []).slice(0, 4).map((a) => (
            <div key={a.rank} style={{ padding: "10px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><Level level={a.priority} /><b style={{ fontSize: "0.88rem" }}>{a.title}</b></div>
              <div style={{ fontSize: "0.8rem", color: "var(--q-text-3)", marginTop: 3 }}>{a.impact}</div>
            </div>
          ))}
          {!e.actions?.length && <Empty title="No actions needed" desc="No issues were detected in the data." />}
        </Card>
        <Card title="Automated insights" sub="Answers computed from your data">
          {(e.insights || []).filter((x) => x.question).slice(0, 6).map((x) => (
            <div key={x.question} style={{ padding: "8px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: "0.82rem" }}>{x.question}</b><KindTag kind={x.kind} /></div>
              <div style={{ fontSize: "0.82rem", color: "var(--q-text-2)", marginTop: 2 }}>{x.answer}</div>
            </div>
          ))}
          {pl.verdict && <Note>Rule-engine verdict (existing-business pipeline): <b>{pl.verdict}</b>{pl.profit_margin_health ? ` Gross-margin view: ${pl.profit_margin_health}` : ""}</Note>}
        </Card>
      </Grid>
    </>
  );
}

// ── Action plan ───────────────────────────────────────────────────────────────
function Actions({ e }) {
  const acts = e.actions || [];
  if (!acts.length) return <Empty icon={ListChecks} title="No actions generated" desc="Your data didn't trigger any improvement rules. Add cost, customer and product columns for deeper recommendations." />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Note>Ranked by estimated impact and urgency. Impact figures are <b>estimates</b> from your historical numbers under the stated assumption — validate with a small test before rolling out.</Note>
      {acts.map((a) => (
        <Card key={a.rank} pad={18}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ width: 26, height: 26, borderRadius: 7, background: "var(--q-surface-2)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "0.8rem" }}>{a.rank}</span>
              <h3 style={{ fontSize: "0.98rem", fontWeight: 700 }}>{a.title}</h3>
              <Level level={a.priority} suffix=" priority" />
              <span className="q-badge q-badge-neutral">{a.area}</span>
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)" }}>Effort: <b>{a.effort}</b> · Confidence: <b>{a.confidence}</b></div>
          </div>
          <Grid cols={2} gap={18} style={{ marginTop: 12 }}>
            <div style={{ fontSize: "0.85rem", lineHeight: 1.6 }}>
              <div><b>What:</b> {a.what}</div>
              <div style={{ marginTop: 4 }}><b>Why:</b> {a.why}</div>
              <div style={{ marginTop: 4, color: "var(--q-success)" }}><b>Expected impact:</b> {a.impact}</div>
            </div>
            <div style={{ fontSize: "0.85rem" }}>
              <b>How to do it</b>
              <ol style={{ margin: "4px 0 0 18px", lineHeight: 1.6 }}>{a.how.map((h) => <li key={h}>{h}</li>)}</ol>
              {a.metrics?.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>{a.metrics.map((m) => <span key={m.label} className="q-badge q-badge-info">{m.label}: {m.value}</span>)}</div>}
            </div>
          </Grid>
        </Card>
      ))}
    </div>
  );
}

// ── Risks ─────────────────────────────────────────────────────────────────────
function Risks({ e }) {
  const r = e.risks || {};
  return (
    <>
      <Grid cols={4} style={{ marginBottom: 16 }}>
        <Stat label="Risk score" value={`${r.risk_score ?? 0}/100`} sub={`${r.risk_level} overall risk`} tone={r.risk_score >= 55 ? "bad" : r.risk_score >= 25 ? "warn" : "good"} />
        <Stat label="High" value={r.counts?.high ?? 0} tone={r.counts?.high ? "bad" : undefined} />
        <Stat label="Medium" value={r.counts?.medium ?? 0} tone={r.counts?.medium ? "warn" : undefined} />
        <Stat label="Low" value={r.counts?.low ?? 0} />
      </Grid>
      {!r.items?.length ? <Empty icon={CheckCircle2} title="No risks flagged" desc="None of the risk rules were triggered by your current data." /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {r.items.map((x) => (
            <div key={x.id} className={`q-alert q-alert-${x.level === "high" ? "danger" : x.level === "medium" ? "warning" : "info"}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <b>{x.title}</b><span style={{ display: "flex", gap: 6 }}><span className="q-badge q-badge-neutral">{x.area}</span><Level level={x.level} suffix=" risk" /></span>
              </div>
              <div style={{ fontSize: "0.85rem", marginTop: 4 }}>{x.explanation}</div>
              <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)", marginTop: 4 }}>Evidence: {x.evidence}</div>
              <div style={{ fontSize: "0.85rem", marginTop: 6 }}><b>Recommendation:</b> {x.recommendation}</div>
            </div>
          ))}
        </div>
      )}
      <p style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 12 }}>{r.method}</p>
    </>
  );
}

// ── Sales ─────────────────────────────────────────────────────────────────────
function Sales({ e, money }) {
  const sl = e.sales || {};
  const monthly = (sl.monthly || []).map((m) => ({ ...m, revenue: m.revenue, profit: m.profit }));
  const pie = (sl.by_category || []).map((c) => ({ name: c.name, value: c.revenue }));
  const [dim, setDim] = useState(sl.by_region?.length ? "by_region" : "by_category");
  const dims = [["by_category", "Category"], ["by_region", "Region"], ["by_sub_category", "Sub-category"], ["by_channel", "Channel"], ["by_order_type", "Order type"], ["by_payment", "Payment"]].filter(([k]) => sl[k]?.length);
  return (
    <>
      <Note icon={TrendingUp}>{sl.trend_text} {sl.best_month && <>Best month: <b>{sl.best_month.label}</b> ({money(sl.best_month.revenue)}); weakest: <b>{sl.worst_month?.label}</b> ({money(sl.worst_month?.revenue)}).</>}</Note>
      <Card title="Monthly sales & profit" sub="Partial months (incomplete data) are shown faded and excluded from growth rates" style={{ margin: "16px 0" }}>
        <div style={{ height: 300 }}>
          <ResponsiveContainer>
            <ComposedChart data={monthly} margin={{ left: 8, right: 8 }}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" tick={CHART.axis} interval="preserveStartEnd" minTickGap={20} />
              <YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} />
              <Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[3, 3, 0, 0]}>
                {monthly.map((m) => <Cell key={m.period} fillOpacity={m.partial ? 0.35 : 1} />)}
              </RBar>
              {monthly.some((m) => m.profit != null) && <Line dataKey="profit" name="Profit" stroke={CHART.green} strokeWidth={2} dot={false} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Breakdown" right={<select className="q-input" style={{ width: "auto", padding: "4px 8px", fontSize: "0.8rem" }} value={dim} onChange={(ev) => setDim(ev.target.value)} aria-label="Breakdown dimension">{dims.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}>
          <BreakdownTable rows={sl[dim] || []} money={money} />
        </Card>
        <Card title="Revenue share by category">
          {pie.length ? (
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={pie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                    {pie.map((_, i) => <Cell key={i} fill={CHART.series[i % CHART.series.length]} />)}
                  </Pie>
                  <Tooltip {...tip} formatter={(v) => money(v, false)} /><Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No category column" />}
        </Card>
      </Grid>
      <Grid cols={2}>
        <Card title="Quarterly performance">
          <DataTable rows={sl.quarterly} columns={[
            { key: "label", label: "Quarter" }, { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
            { key: "profit", label: "Profit", align: "right", render: (r) => money(r.profit) },
            { key: "qoq", label: "QoQ", align: "right", render: (r) => r.complete ? <Delta v={r.qoq_growth_pct} /> : <span className="q-badge q-badge-neutral">partial</span> },
          ]} />
        </Card>
        <Card title="Top customers" sub="Walk-in / anonymous sales excluded">
          <DataTable rows={sl.top_customers?.slice(0, 10)} empty="No customer column in your data." columns={[
            { key: "name", label: "Customer" }, { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
            { key: "share_pct", label: "Share", align: "right", render: (r) => fmtPct(r.share_pct) }, { key: "last_purchase", label: "Last purchase" },
          ]} />
        </Card>
      </Grid>
    </>
  );
}

// ── Products ──────────────────────────────────────────────────────────────────
const SEG_COLORS = { Star: CHART.green, "Volume driver": CHART.primary, "Hidden gem": CHART.secondary, Underperformer: CHART.amber, "Loss-maker": "#DC2626", Core: CHART.primary, "Long tail": CHART.grey };

function Products({ e, money }) {
  const p = e.products || {};
  if (!p.available) return <Empty icon={ShoppingBag} title="No product column" desc={p.reason} />;
  const scatter = (p.table || []).filter((r) => r.margin_pct != null).map((r) => ({ x: r.share_pct, y: r.margin_pct, z: r.revenue, name: r.name, segment: r.segment }));
  return (
    <>
      <Grid cols={4} style={{ marginBottom: 16 }}>
        <Stat label="Products" value={p.table?.length} sub={`Top item = ${fmtPct(p.concentration_top1_pct)} of revenue`} />
        <Stat label="Best seller" value={p.best_sellers?.[0]?.name || "—"} sub={money(p.best_sellers?.[0]?.revenue)} />
        <Stat label="Most profitable" value={p.most_profitable?.[0]?.name || "—"} sub={p.most_profitable?.[0] ? `${money(p.most_profitable[0].profit)} · ${fmtPct(p.most_profitable[0].margin_pct)}` : "needs cost data"} />
        <Stat label="Loss-making" value={p.loss_making?.length ?? 0} tone={p.loss_making?.length ? "bad" : "good"} sub={p.has_margin ? `median margin ${fmtPct(p.median_margin_pct)}` : "needs cost data"} />
      </Grid>
      {scatter.length > 0 && (
        <Card title="Product portfolio map" sub="Revenue share vs margin — top-right are your stars; bottom-left need attention" style={{ marginBottom: 16 }}>
          <div style={{ height: 320 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ left: 8, right: 16, top: 8 }}>
                <CartesianGrid stroke={CHART.grid} />
                <XAxis type="number" dataKey="x" name="Revenue share" unit="%" tick={CHART.axis} />
                <YAxis type="number" dataKey="y" name="Margin" unit="%" tick={CHART.axis} />
                <ZAxis type="number" dataKey="z" range={[60, 500]} />
                {p.median_margin_pct != null && <ReferenceLine y={p.median_margin_pct} stroke={CHART.grey} strokeDasharray="4 4" />}
                <Tooltip {...tip} cursor={{ strokeDasharray: "3 3" }} content={({ payload }) => payload?.[0] ? (
                  <div className="q-card" style={{ padding: 10, fontSize: 12 }}><b>{payload[0].payload.name}</b><div>{payload[0].payload.segment}</div><div>Share {fmtPct(payload[0].payload.x)} · Margin {fmtPct(payload[0].payload.y)}</div></div>) : null} />
                {Object.keys(SEG_COLORS).map((seg) => {
                  const d = scatter.filter((r) => r.segment === seg);
                  return d.length ? <Scatter key={seg} name={seg} data={d} fill={SEG_COLORS[seg]} /> : null;
                })}
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      <Card title="All products" sub="Segment and recommended action for each product">
        <DataTable rows={p.table} maxHeight={520} columns={[
          { key: "name", label: "Product" }, { key: "category", label: "Category" },
          { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
          { key: "profit", label: "Profit", align: "right", render: (r) => money(r.profit) },
          { key: "margin_pct", label: "Margin", align: "right", render: (r) => fmtPct(r.margin_pct) },
          { key: "growth_pct", label: "Trend", align: "right", render: (r) => <Delta v={r.growth_pct} /> },
          { key: "segment", label: "Segment", render: (r) => <span className="q-badge" style={{ background: (SEG_COLORS[r.segment] || CHART.grey) + "18", color: SEG_COLORS[r.segment] || CHART.grey, border: "none" }}>{r.segment}</span> },
          { key: "action", label: "Action", wrap: true, render: (r) => <span title={r.reason}>{r.action}</span> },
        ]} />
      </Card>
    </>
  );
}

// ── Inventory ─────────────────────────────────────────────────────────────────
function Inventory({ e, money }) {
  const inv = e.inventory || {};
  if (!inv.available) return <Empty icon={Package} title="Inventory analysis unavailable" desc={inv.reason} />;
  const mv = Object.fromEntries((inv.movement_summary || []).map((m) => [m.movement, m.products]));
  return (
    <>
      <Note>{inv.mode_note} Demand estimates assume a {inv.lead_time_days}-day reorder lead time and 95% service level.</Note>
      <Grid cols={4} style={{ margin: "16px 0" }}>
        <Stat label="Fast-moving" value={mv.fast || 0} tone="good" />
        <Stat label="Slow-moving" value={mv.slow || 0} tone={mv.slow ? "warn" : undefined} />
        <Stat label="No sales in 60+ days" value={mv.dead || 0} tone={mv.dead ? "bad" : undefined} />
        <Stat label={inv.inventory_turnover != null ? "Inventory turnover" : "ABC classes"} value={inv.inventory_turnover != null ? `${inv.inventory_turnover}x/yr` : (inv.abc_summary || []).map((a) => `${a.class}:${a.products}`).join(" · ")} sub={inv.inventory_turnover == null ? "A = top 80% of revenue" : undefined} />
      </Grid>
      {(inv.clearance_candidates?.length > 0 || inv.stockout_risk?.length > 0 || inv.overstock?.length > 0) && (
        <Grid cols={3} style={{ marginBottom: 16 }}>
          <Card title="Reorder now">{inv.stockout_risk?.length ? inv.stockout_risk.map((x) => <div key={x.product} style={{ fontSize: "0.85rem" }}>• {x.product} — {x.days_of_cover} days left</div>) : <span style={{ fontSize: "0.85rem", color: "var(--q-text-4)" }}>{inv.mode === "stock" ? "No stock-out risks." : "Needs stock levels."}</span>}</Card>
          <Card title="Overstocked">{inv.overstock?.length ? inv.overstock.map((x) => <div key={x.product} style={{ fontSize: "0.85rem" }}>• {x.product}</div>) : <span style={{ fontSize: "0.85rem", color: "var(--q-text-4)" }}>{inv.mode === "stock" ? "None." : "Needs stock levels."}</span>}</Card>
          <Card title="Clearance candidates">{inv.clearance_candidates?.length ? inv.clearance_candidates.map((x) => <div key={x.product} style={{ fontSize: "0.85rem" }}>• {x.product}</div>) : <span style={{ fontSize: "0.85rem", color: "var(--q-text-4)" }}>None.</span>}</Card>
        </Grid>
      )}
      <Card title="Stock plan by product" sub="Estimated 30-day demand from recent sales velocity">
        <DataTable rows={inv.items} maxHeight={520} columns={[
          { key: "product", label: "Product" }, { key: "abc_class", label: "ABC" },
          { key: "status", label: "Status", render: (r) => <span className={`q-badge ${r.movement === "fast" ? "q-badge-success" : r.movement === "dead" ? "q-badge-danger" : r.movement === "slow" ? "q-badge-warning" : "q-badge-neutral"}`}>{r.status}</span> },
          { key: "daily_velocity", label: `Per day (${inv.items?.[0]?.unit_basis || "units"})`, align: "right" },
          { key: "velocity_change_pct", label: "Velocity Δ", align: "right", render: (r) => <Delta v={r.velocity_change_pct} /> },
          { key: "days_since_last_sale", label: "Days since sale", align: "right" },
          ...(inv.mode === "stock" ? [{ key: "stock_on_hand", label: "On hand", align: "right" }, { key: "days_of_cover", label: "Days cover", align: "right" }] : []),
          { key: "next_30d_demand", label: "30-day demand", align: "right", render: (r) => <span title="Estimate">{fmtNum(r.next_30d_demand)}</span> },
          { key: "recommended_stock", label: "Keep in stock", align: "right" },
          { key: "recommendation", label: "Recommendation", wrap: true },
        ]} />
      </Card>
    </>
  );
}

// ── Marketing & customers ─────────────────────────────────────────────────────
function Marketing({ e, money }) {
  const mk = e.marketing || {};
  const c = e.customers || {};
  return (
    <>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Marketing channels" sub={mk.roi_basis ? `ROI basis: ${mk.roi_basis}` : "Revenue by channel"}>
          {mk.available_channels ? (
            <>
              <div style={{ height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={mk.channels} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid stroke={CHART.grid} horizontal={false} />
                    <XAxis type="number" tick={CHART.axis} tickFormatter={(v) => money(v)} />
                    <YAxis type="category" dataKey="channel" tick={CHART.axis} width={110} />
                    <Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} />
                    <RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[0, 3, 3, 0]} />
                    {mk.has_spend && <RBar dataKey="spend" name="Spend" fill={CHART.amber} radius={[0, 3, 3, 0]} />}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <DataTable rows={mk.channels} columns={[
                { key: "channel", label: "Channel" }, { key: "spend", label: "Spend", align: "right", render: (r) => money(r.spend) },
                { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
                { key: "roas", label: "ROAS", align: "right", render: (r) => (r.roas != null ? `${Number(r.roas).toFixed(1)}x` : "—") },
                { key: "cac", label: "Cost / order", align: "right", render: (r) => money(r.cac, false) },
              ]} />
            </>
          ) : <Empty icon={Megaphone} title="No marketing data" desc="Add 'Marketing Channel' and 'Marketing Spend' columns (or a Marketing sheet in Excel) to measure channel ROI." />}
        </Card>
        <Card title="Seasonality" sub={mk.seasonality?.length ? "Average month vs overall average (100 = typical)" : "Needs 12+ complete months"}>
          {mk.seasonality?.length ? (
            <>
              <div style={{ height: 220 }}>
                <ResponsiveContainer>
                  <BarChart data={mk.seasonality}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="month" tick={CHART.axis} /><YAxis tick={CHART.axis} domain={[0, "auto"]} /><ReferenceLine y={100} stroke={CHART.grey} strokeDasharray="4 4" /><Tooltip {...tip} /><RBar dataKey="index" name="Seasonal index" fill={CHART.secondary} radius={[3, 3, 0, 0]} /></BarChart>
                </ResponsiveContainer>
              </div>
              <div style={{ fontSize: "0.85rem" }}>Peak months: <b>{mk.peak_months?.join(", ")}</b> · Quietest: <b>{mk.low_months?.join(", ")}</b> — plan stock and campaigns 4–6 weeks before peaks.</div>
            </>
          ) : <Empty title="Not enough history" desc="Seasonal patterns need at least 12 complete months." />}
        </Card>
      </Grid>
      <Grid cols={2}>
        <Card title="Frequently bought together" sub={mk.cross_sell?.basis ? `Market-basket analysis across ${fmtNum(mk.cross_sell.baskets)} ${mk.cross_sell.basis}` : "Needs order IDs or customer IDs"}>
          <DataTable rows={mk.cross_sell?.pairs} empty="Not enough multi-item orders to find patterns." columns={[
            { key: "pair", label: "Pair", wrap: true, render: (r) => <span><b>{r.a}</b> + <b>{r.b}</b></span> },
            { key: "together", label: "Together", align: "right" }, { key: "confidence_pct", label: "Confidence", align: "right", render: (r) => fmtPct(r.confidence_pct) },
            { key: "lift", label: "Lift", align: "right", render: (r) => `${r.lift}x` },
          ]} />
          <p style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 8 }}>Lift above 1 means the pair is bought together more often than chance — good bundle / cross-sell candidates.</p>
        </Card>
        <Card title="Customer segments (RFM)" sub={c.available ? `${fmtNum(c.total_customers)} customers · ${fmtPct(c.repeat_rate_pct)} repeat rate · top customer ${fmtPct(c.top_customer_share_pct)} of revenue` : ""}>
          {c.available ? (
            <DataTable rows={c.segments} columns={[
              { key: "segment", label: "Segment", render: (r) => <b title={r.description}>{r.segment}</b> },
              { key: "customers", label: "Customers", align: "right" }, { key: "revenue_share_pct", label: "Revenue", align: "right", render: (r) => fmtPct(r.revenue_share_pct) },
              { key: "action", label: "What to do", wrap: true },
            ]} />
          ) : <Empty title="No customer IDs" desc={c.reason} />}
          {c.method && <p style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 8 }}>{c.method}</p>}
        </Card>
      </Grid>
    </>
  );
}

// ── Expenses ──────────────────────────────────────────────────────────────────
function Expenses({ e, money }) {
  const x = e.expenses || {};
  if (!x.available) return <Empty icon={Receipt} title="No cost data" desc={x.reason} />;
  const ox = x.operating_expenses;
  return (
    <>
      <Grid cols={4} style={{ marginBottom: 16 }}>
        <Stat label="Product / direct costs" value={money(x.total_cost)} sub={`${fmtPct(x.cost_ratio_pct)} of revenue`} />
        <Stat label="Operating expenses" value={ox ? money(ox.total) : "—"} sub={ox ? `${fmtPct(ox.ratio_to_revenue_pct)} of revenue` : "add an Expenses sheet"} />
        <Stat label="Marketing" value={money(x.marketing_spend)} sub={x.marketing_ratio_pct != null ? `${fmtPct(x.marketing_ratio_pct)} of revenue` : "not in data"} />
        <Stat label="Biggest cost factor" value={x.biggest_cost_factor?.name || "—"} sub={x.biggest_cost_factor ? money(x.biggest_cost_factor.cost) : ""} />
      </Grid>
      <Note icon={Receipt}>{x.trend_text}</Note>
      <Grid cols={2} style={{ margin: "16px 0" }}>
        <Card title="Cost ratio over time" sub="Direct cost as % of revenue each month">
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <ComposedChart data={x.monthly}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.axis} minTickGap={20} /><YAxis yAxisId="l" tick={CHART.axis} tickFormatter={(v) => money(v)} width={72} /><YAxis yAxisId="r" orientation="right" tick={CHART.axis} unit="%" /><Tooltip {...tip} formatter={(v, n) => [n === "Cost ratio" ? fmtPct(v) : money(v, false), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <Area yAxisId="l" dataKey="cost" name="Cost" fill={CHART.ink} fillOpacity={0.12} stroke={CHART.ink} /><Line yAxisId="r" dataKey="cost_ratio_pct" name="Cost ratio" stroke={CHART.amber} dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={ox ? "Operating expenses by category" : "Cost by category"}>
          {ox ? <DataTable rows={ox.by_category} columns={[
            { key: "name", label: "Expense" }, { key: "amount", label: "Total", align: "right", render: (r) => money(r.amount) },
            { key: "share_pct", label: "Share", align: "right", render: (r) => fmtPct(r.share_pct) }, { key: "monthly_avg", label: "Per month", align: "right", render: (r) => money(r.monthly_avg) },
            { key: "growth_pct", label: "3-mo trend", align: "right", render: (r) => <Delta v={r.growth_pct} /> },
          ]} /> : <DataTable rows={x.by_category} empty="No category column." columns={[
            { key: "name", label: "Category" }, { key: "cost", label: "Cost", align: "right", render: (r) => money(r.cost) },
            { key: "cost_ratio_pct", label: "Cost/revenue", align: "right", render: (r) => fmtPct(r.cost_ratio_pct) },
            { key: "flag", label: "Flag", render: (r) => r.flag ? <span className="q-badge q-badge-warning">{r.flag}</span> : "" },
          ]} />}
        </Card>
      </Grid>
      <Card title="Cost-saving opportunities" sub="Estimates based on your own averages — not guaranteed savings">
        {x.opportunities?.length ? x.opportunities.map((o) => (
          <div key={o.title} style={{ padding: "10px 0", borderBottom: "1px solid var(--q-border-subtle)", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 240 }}><b style={{ fontSize: "0.88rem" }}>{o.title}</b><div style={{ fontSize: "0.82rem", color: "var(--q-text-3)" }}>{o.detail}</div></div>
            <div style={{ textAlign: "right" }}><div style={{ fontWeight: 700, color: "var(--q-success)" }}>≈ {money(o.estimated_saving)}</div><div style={{ fontSize: "0.72rem", color: "var(--q-text-4)", maxWidth: 260 }}>{o.basis}</div></div>
          </div>
        )) : <Empty title="No obvious savings" desc="Cost ratios are in line across categories." />}
      </Card>
    </>
  );
}

// ── ROI & financials (with break-even calculator) ────────────────────────────
function Financials({ e, money, sym }) {
  const f = e.financials || {};
  const be = f.break_even;
  const [fixed, setFixed] = useState(be?.monthly_fixed_costs ? String(Math.round(be.monthly_fixed_costs)) : "");
  const cmr = f.contribution_margin_ratio;
  const fixedNum = Number(fixed);
  const beRev = cmr > 0 && fixedNum > 0 ? fixedNum / cmr : null;
  const avg = f.avg_monthly_revenue;
  const rows = [
    ["Revenue", money(f.revenue), f.explanations?.revenue],
    ["Cost of goods", money(f.cogs), "Direct cost of the products/services sold."],
    ["Gross profit", money(f.gross_profit), f.explanations?.gross_profit],
    ["Gross margin", fmtPct(f.gross_margin_pct), f.explanations?.gross_margin_pct],
    ["Marketing spend", money(f.marketing_spend), "Marketing recorded in your data."],
    ["Operating expenses", money(f.operating_expenses), "Rent, salaries and other overheads (from an Expenses sheet)."],
    ["Net profit", money(f.net_profit), f.explanations?.net_profit],
    ["Net margin", fmtPct(f.net_margin_pct), "Share of revenue left after all costs in the file."],
    ["ROI", fmtPct(f.roi_pct), f.explanations?.roi_pct],
    ["Expense ratio", fmtPct(f.expense_ratio_pct), f.explanations?.expense_ratio_pct],
    ["Compound monthly growth", fmtPct(f.cmgr_pct, 2), f.explanations?.cmgr_pct],
    ["Annual revenue run-rate", money(f.annualised_revenue_run_rate), "Last 3 complete months × 4."],
  ];
  return (
    <Grid cols={2}>
      <Card title="Financial summary" sub="In plain language">
        {rows.map(([k, v, why]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
            <div style={{ minWidth: 0 }}><div style={{ fontSize: "0.86rem", fontWeight: 600 }}>{k}</div><div style={{ fontSize: "0.75rem", color: "var(--q-text-3)" }}>{why}</div></div>
            <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{v}</div>
          </div>
        ))}
      </Card>
      <Card title="Break-even calculator" sub="Revenue needed each month to cover fixed costs">
        {cmr > 0 ? (
          <>
            <label className="q-label" htmlFor="fixed">Monthly fixed costs (rent, salaries, utilities…) in {sym.trim()}</label>
            <input id="fixed" className="q-input" inputMode="decimal" value={fixed} onChange={(ev) => setFixed(ev.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 150000" />
            {be && <div style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 4 }}>Pre-filled from your Expenses/Marketing data: {be.assumption}</div>}
            <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
              <Stat label="Contribution margin" value={fmtPct(cmr * 100)} sub="Of each sale left to pay fixed costs" />
              <Stat label="Break-even revenue / month" value={beRev ? money(beRev) : "—"} sub={beRev && avg ? `You average ${money(avg)} / month` : "Enter fixed costs"} tone={beRev && avg ? (avg >= beRev ? "good" : "bad") : undefined} />
              {beRev && avg ? <Note tone={avg >= beRev ? "success" : "danger"} icon={Target}>{avg >= beRev ? `You are ${fmtPct((avg - beRev) / avg * 100, 0)} above break-even (margin of safety).` : `You need ${money(beRev - avg)} more revenue per month — or ${money((beRev - avg) * cmr)} lower fixed costs — to break even.`}</Note> : null}
            </div>
          </>
        ) : <Empty title="Needs cost or profit data" desc="Break-even needs a contribution margin, which comes from cost or profit columns." />}
      </Card>
    </Grid>
  );
}

// ── Forecast ──────────────────────────────────────────────────────────────────
function Forecast({ e, money }) {
  const F = e.forecast || {};
  const [metric, setMetric] = useState("revenue");
  const fc = F[metric] || {};
  const opts = [["revenue", "Revenue"], ["profit", "Profit"], ["units", "Units"]].filter(([k]) => F[k]);
  const fmtV = metric === "units" ? (v) => fmtNum(v) : money;
  return (
    <>
      <Card title="Forecast" sub="Prediction — not actual data" right={<div style={{ display: "flex", gap: 6 }}>{opts.map(([k, l]) => <button key={k} className={`q-btn q-btn-sm ${metric === k ? "q-btn-blue" : "q-btn-outline"}`} onClick={() => setMetric(k)}>{l}</button>)}</div>} style={{ marginBottom: 16 }}>
        {fc.available ? (
          <>
            <ForecastChart fc={fc} money={fmtV} label={metric} />
            <Grid cols={4} style={{ marginTop: 12 }}>
              <Stat label="Model" value={<span style={{ fontSize: "0.95rem" }}>{fc.model_label}</span>} sub={`picked from ${Object.keys(fc.models_compared || {}).length} candidates`} />
              <Stat label="Backtest error (MAPE)" value={fmtPct(fc.backtest_mape)} sub={`${fc.accuracy || "—"} accuracy · last ${fc.backtest_months} months held out`} />
              <Stat label="Next month" value={fmtV(fc.forecast?.[0]?.value)} sub={`${fc.forecast?.[0]?.label}: ${fmtV(fc.forecast?.[0]?.lower)} – ${fmtV(fc.forecast?.[0]?.upper)}`} />
              <Stat label="Next 3 vs last 3 months" value={fmtSigned(fc.trend_pct)} tone={fc.trend_pct > 0 ? "good" : fc.trend_pct < 0 ? "bad" : undefined} />
            </Grid>
            <Grid cols={2} style={{ marginTop: 14 }}>
              <div style={{ fontSize: "0.8rem" }}><b>Assumptions</b><ul style={{ margin: "4px 0 0 18px", lineHeight: 1.6 }}>{fc.assumptions?.map((a) => <li key={a}>{a}</li>)}</ul></div>
              <div style={{ fontSize: "0.8rem" }}><b>Limitations</b><ul style={{ margin: "4px 0 0 18px", lineHeight: 1.6 }}>{fc.limitations?.map((a) => <li key={a}>{a}</li>)}</ul></div>
            </Grid>
          </>
        ) : <Empty icon={LineIcon} title="Forecast not available" desc={fc.reason} />}
      </Card>
      <Card title="Product demand next month" sub="Estimate from the last 3 complete months and recent trend">
        <DataTable rows={F.products} empty="Needs a product column and 3+ months of data." columns={[
          { key: "product", label: "Product" }, { key: "last_3m_avg", label: "Avg / month (last 3)", align: "right", render: (r) => fmtNum(r.last_3m_avg) },
          { key: "next_month_estimate", label: "Next month (est.)", align: "right", render: (r) => <b>{fmtNum(r.next_month_estimate)} {r.metric === "units" ? "units" : ""}</b> },
          { key: "trend", label: "Trend", render: (r) => r.trend ? <span className={`q-badge ${r.trend === "rising" ? "q-badge-success" : r.trend === "falling" ? "q-badge-danger" : "q-badge-neutral"}`}>{r.trend}</span> : "—" },
        ]} />
      </Card>
    </>
  );
}

// ── Compare ───────────────────────────────────────────────────────────────────
function Compare({ e, money }) {
  const c = e.comparison || {};
  const dims = Object.keys(c.dimensions || {});
  const [dim, setDim] = useState(dims[0]);
  const LBL = { category: "Categories", region: "Regions", marketing_channel: "Channels", product: "Products (top 15)" };
  return (
    <>
      <Card title="Period comparison" sub="Complete months only" style={{ marginBottom: 16 }}>
        <DataTable rows={c.periods} empty="Needs at least 2 complete months." columns={[
          { key: "label", label: "Comparison", render: (r) => <div><b>{r.label}</b><div style={{ fontSize: "0.72rem", color: "var(--q-text-4)" }}>{r.current_label} vs {r.previous_label}</div></div> },
          { key: "revenue", label: "Revenue", align: "right", render: (r) => <div>{money(r.revenue)}<div style={{ fontSize: "0.72rem", color: "var(--q-text-4)" }}>was {money(r.previous_revenue)}</div></div> },
          { key: "revenue_change_pct", label: "Δ revenue", align: "right", render: (r) => <Delta v={r.revenue_change_pct} /> },
          { key: "profit_change_pct", label: "Δ profit", align: "right", render: (r) => <Delta v={r.profit_change_pct} /> },
          { key: "orders_change_pct", label: "Δ orders", align: "right", render: (r) => <Delta v={r.orders_change_pct} /> },
          { key: "margin_pct", label: "Margin", align: "right", render: (r) => r.margin_pct != null ? `${fmtPct(r.margin_pct)} (was ${fmtPct(r.previous_margin_pct)})` : "—" },
        ]} />
      </Card>
      {c.insights?.length > 0 && <Note>{c.insights.map((t) => <div key={t}>• {t}</div>)}</Note>}
      {dims.length > 0 && (
        <Card title="Compare segments" style={{ marginTop: 16 }} right={<select className="q-input" style={{ width: "auto", padding: "4px 8px", fontSize: "0.8rem" }} value={dim} onChange={(ev) => setDim(ev.target.value)} aria-label="Dimension">{dims.map((d) => <option key={d} value={d}>{LBL[d] || d}</option>)}</select>}>
          <div style={{ height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={c.dimensions[dim]}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="name" tick={CHART.axis} interval={0} angle={-20} textAnchor="end" height={60} /><YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} /><Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
                <RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[3, 3, 0, 0]} />{c.dimensions[dim]?.[0]?.profit != null && <RBar dataKey="profit" name="Profit" fill={CHART.green} radius={[3, 3, 0, 0]} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <BreakdownTable rows={c.dimensions[dim]} money={money} />
        </Card>
      )}
    </>
  );
}
