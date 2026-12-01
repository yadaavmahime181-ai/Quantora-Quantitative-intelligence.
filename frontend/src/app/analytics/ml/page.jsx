"use client";
/**
 * Module 3 — Data Analytics & Visualization.
 * Data quality, automatic KPIs (adapting to available columns), interactive
 * charts, profit & margin analysis, forecasting, cost analysis, automated
 * insights, trend decomposition and anomaly detection (quantora_dashboard
 * pipeline), plus filter-based drill-down.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer, ComposedChart, Area, Line, BarChart, Bar as RBar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  PieChart, Pie, Cell, LineChart, ReferenceLine,
} from "recharts";
import {
  BarChart3, ShieldCheck, Percent, LineChart as LineIcon, Receipt, Lightbulb, Filter, Radar, Upload, Bot,
  CheckCircle2, XCircle, AlertTriangle, Info,
} from "lucide-react";
import {
  PageHeader, Card, Grid, Stat, Tabs, KindTag, ScoreRing, Empty, Note, DataTable, NoAnalysis, UploadDataset,
  useEngine, useMoney, fmtPct, fmtSigned, fmtNum, CHART,
} from "@/components/q/ui";
import { Delta, BreakdownTable, ForecastChart, tip } from "@/components/q/blocks";
import API from "@/config/api";

const TABS = [
  { key: "overview", label: "Overview", icon: BarChart3 },
  { key: "quality", label: "Data quality", icon: ShieldCheck },
  { key: "profit", label: "Profit & margins", icon: Percent },
  { key: "forecast", label: "Forecast", icon: LineIcon },
  { key: "costs", label: "Costs", icon: Receipt },
  { key: "insights", label: "Insights", icon: Lightbulb },
  { key: "trend", label: "Trend & anomalies", icon: Radar },
  { key: "explore", label: "Explore", icon: Filter },
];

export default function DataAnalyticsPage() {
  const router = useRouter();
  const { engine: e, legacy, mlAnalytics, loading, selected } = useEngine();
  const { money } = useMoney();
  const [tab, setTab] = useState("overview");
  const [showUpload, setShowUpload] = useState(false);

  if (!selected || (!e && !loading)) {
    return (
      <div className="q-page-shell">
        <PageHeader icon={BarChart3} eyebrow="Module 3" title="Data Analytics & Visualization" subtitle={selected?.businessName} />
        <NoAnalysis title="Upload a dataset to analyse" desc="Quantora inspects your file, reports data quality, calculates the KPIs your columns support, and builds charts, margins, forecasts and insights automatically." />
      </div>
    );
  }
  if (!e) return <div className="q-page-shell"><div style={{ display: "flex", justifyContent: "center", padding: 80 }}><div className="q-spinner" style={{ width: 32, height: 32 }} /></div></div>;

  const dp = e.data_profile || {};
  return (
    <div className="q-page-shell">
      <PageHeader
        icon={BarChart3} eyebrow="Module 3" title="Data Analytics & Visualization"
        subtitle={`${selected.businessName} · ${mlAnalytics?.uploadInfo?.originalName || "accumulated data"} · ${fmtNum(dp.rows_analyzed)} of ${fmtNum(dp.rows_received)} rows analysed · ${dp.date_range?.start} → ${dp.date_range?.end}`}
        actions={<>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={() => setShowUpload((v) => !v)}><Upload size={14} /> Upload dataset</button>
          <button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/ai-doctor")}><Bot size={14} /> Ask about this data</button>
        </>}
      />
      {showUpload && <Card style={{ marginBottom: 20 }} title="Upload a dataset"><UploadDataset compact onDone={() => setShowUpload(false)} /></Card>}
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === "overview" && <Overview e={e} legacy={legacy} money={money} />}
      {tab === "quality" && <Quality dp={dp} />}
      {tab === "profit" && <Profit e={e} money={money} />}
      {tab === "forecast" && <ForecastTab e={e} money={money} />}
      {tab === "costs" && <Costs e={e} money={money} router={router} />}
      {tab === "insights" && <Insights e={e} />}
      {tab === "trend" && <TrendAnomalies e={e} money={money} />}
      {tab === "explore" && <Explore selected={selected} money={money} />}
    </div>
  );
}

// ── Overview: KPIs adapt to the columns present ──────────────────────────────
function Overview({ e, legacy, money }) {
  const s = e.summary || {};
  const sl = e.sales || {};
  const kpis = [
    ["Total sales / revenue", money(s.total_revenue), `${s.period_start} → ${s.period_end}`],
    s.gross_profit != null && ["Total profit", money(s.gross_profit), `${fmtPct(s.gross_margin_pct)} gross margin`],
    s.total_cost != null && ["Total costs", money(s.total_cost), "direct / product costs"],
    s.total_quantity != null && ["Quantity sold", fmtNum(s.total_quantity), "units"],
    ["Orders", fmtNum(s.orders), `counted by ${s.order_basis}`],
    ["Avg order value", money(s.avg_order_value, false), "revenue ÷ orders"],
    s.customers != null && ["Customers", fmtNum(s.customers), "unique, walk-ins excluded"],
    s.products != null && ["Products", fmtNum(s.products), s.categories != null ? `${s.categories} categories` : ""],
    s.regions != null && ["Regions / locations", fmtNum(s.regions), ""],
    s.marketing_spend != null && ["Marketing spend", money(s.marketing_spend), ""],
    ["Avg monthly revenue", money(s.avg_monthly_revenue), "complete months"],
    s.mom_growth_pct != null && ["Month-on-month", fmtSigned(s.mom_growth_pct), s.last_complete_month],
    s.yoy_growth_pct != null && ["Year-on-year", fmtSigned(s.yoy_growth_pct), s.last_complete_month],
  ].filter(Boolean);
  const peak = legacy?.insights?.peak_hours;
  return (
    <>
      <Grid cols={4} style={{ marginBottom: 16 }}>{kpis.map(([l, v, sub]) => <Stat key={l} label={l} value={v} sub={sub} />)}</Grid>
      <Card title="Revenue, cost & profit trend" sub="Monthly · faded bars are partial months" style={{ marginBottom: 16 }}>
        <div style={{ height: 300 }}>
          <ResponsiveContainer>
            <ComposedChart data={sl.monthly}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.axis} minTickGap={20} /><YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} /><Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[3, 3, 0, 0]}>{(sl.monthly || []).map((m) => <Cell key={m.period} fillOpacity={m.partial ? 0.35 : 1} />)}</RBar>
              {sl.monthly?.some((m) => m.cost != null) && <Line dataKey="cost" name="Cost" stroke={CHART.ink} dot={false} strokeWidth={2} />}
              {sl.monthly?.some((m) => m.profit != null) && <Line dataKey="profit" name="Profit" stroke={CHART.green} dot={false} strokeWidth={2} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <DimChart title="Category-wise sales" rows={sl.by_category} money={money} />
        <DimChart title="Region-wise sales" rows={sl.by_region} money={money} horizontal />
      </Grid>
      <Grid cols={2}>
        <Card title="Sales by weekday" sub="Average revenue per trading day">
          <div style={{ height: 220 }}><ResponsiveContainer><BarChart data={sl.weekday}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="day" tick={CHART.axis} /><YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={70} /><Tooltip {...tip} formatter={(v) => money(v, false)} /><RBar dataKey="avg_per_day" name="Avg per day" fill={CHART.secondary} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        {peak?.hourly?.length ? (
          <Card title="Peak business hours" sub={peak.peak_label ? `Busiest: ${peak.peak_label}` : ""}>
            <div style={{ height: 220 }}><ResponsiveContainer><BarChart data={peak.hourly}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey={peak.hourly[0].label ? "label" : "hour"} tick={CHART.axis} /><YAxis tick={CHART.axis} /><Tooltip {...tip} /><RBar dataKey="orders" name="Orders" fill={CHART.primary} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
          </Card>
        ) : (
          <Card title="Top products">
            <DataTable rows={(e.products?.best_sellers || [])} empty="No product column." columns={[{ key: "name", label: "Product" }, { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) }, { key: "share_pct", label: "Share", align: "right", render: (r) => fmtPct(r.share_pct) }]} />
          </Card>
        )}
      </Grid>
    </>
  );
}

function DimChart({ title, rows, money, horizontal }) {
  if (!rows?.length) return <Card title={title}><Empty title="Column not in your data" /></Card>;
  const data = rows.slice(0, 12);
  return (
    <Card title={title}>
      <div style={{ height: 260 }}>
        <ResponsiveContainer>
          {horizontal ? (
            <BarChart data={data} layout="vertical" margin={{ left: 10 }}><CartesianGrid stroke={CHART.grid} horizontal={false} /><XAxis type="number" tick={CHART.axis} tickFormatter={(v) => money(v)} /><YAxis type="category" dataKey="name" tick={CHART.axis} width={100} /><Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} /><RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[0, 3, 3, 0]} />{data[0].profit != null && <RBar dataKey="profit" name="Profit" fill={CHART.green} radius={[0, 3, 3, 0]} />}</BarChart>
          ) : (
            <BarChart data={data}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="name" tick={CHART.axis} interval={0} angle={-15} textAnchor="end" height={50} /><YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={72} /><Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} /><Legend wrapperStyle={{ fontSize: 12 }} /><RBar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[3, 3, 0, 0]} />{data[0].profit != null && <RBar dataKey="profit" name="Profit" fill={CHART.green} radius={[3, 3, 0, 0]} />}</BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ── Data quality ──────────────────────────────────────────────────────────────
function Quality({ dp }) {
  return (
    <>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Data quality score" right={<span className={`q-badge ${dp.quality_score >= 75 ? "q-badge-success" : dp.quality_score >= 60 ? "q-badge-warning" : "q-badge-danger"}`}>{dp.quality_grade}</span>}>
          <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
            <ScoreRing score={dp.quality_score} size={110} />
            <div style={{ fontSize: "0.85rem", lineHeight: 1.8 }}>
              <div>Rows received: <b>{fmtNum(dp.rows_received)}</b> · analysed: <b>{fmtNum(dp.rows_analyzed)}</b></div>
              <div>Duplicates removed: <b>{dp.duplicates_removed}</b> · bad dates: <b>{dp.invalid_dates}</b> · missing sales: <b>{dp.missing_sales}</b></div>
              <div>Unusual transactions flagged: <b>{dp.outlier_rows}</b> · refunds/negatives: <b>{dp.negative_sales_rows}</b></div>
              <div>Period: <b>{dp.date_range?.start} → {dp.date_range?.end}</b> ({dp.date_range?.complete_months} complete months{dp.date_range?.partial_months?.length ? `; partial: ${dp.date_range.partial_months.join(", ")}` : ""})</div>
              {dp.source_sheet && dp.source_sheet !== "data" && <div>Transactions sheet: <b>{dp.source_sheet}</b></div>}
            </div>
          </div>
        </Card>
        <Card title="What we found" sub="Plain-language data checks">
          {dp.issues?.length ? dp.issues.map((i) => (
            <div key={i.message} style={{ display: "flex", gap: 8, fontSize: "0.84rem", padding: "5px 0" }}>
              {i.level === "warning" ? <AlertTriangle size={15} color="var(--q-warning)" style={{ flexShrink: 0, marginTop: 2 }} /> : <Info size={15} color="var(--q-blue)" style={{ flexShrink: 0, marginTop: 2 }} />}{i.message}
            </div>
          )) : <div style={{ fontSize: "0.85rem", color: "var(--q-success)" }}>No data-quality issues found.</div>}
          {dp.supporting_sheets?.length > 0 && <Note>Also used: {dp.supporting_sheets.map((s) => `${s.sheet} (${s.used_as})`).join(", ")}.</Note>}
        </Card>
      </Grid>
      <Card title="Analysis unlocked by your columns" style={{ marginBottom: 16 }}>
        <Grid cols={3} gap={8}>
          {(dp.capabilities || []).map((c) => (
            <div key={c.feature} style={{ display: "flex", gap: 8, fontSize: "0.83rem", alignItems: "flex-start" }}>
              {c.available ? <CheckCircle2 size={15} color="var(--q-success)" style={{ flexShrink: 0, marginTop: 2 }} /> : <XCircle size={15} color="var(--q-text-4)" style={{ flexShrink: 0, marginTop: 2 }} />}
              <span style={{ color: c.available ? "var(--q-text-1)" : "var(--q-text-4)" }}>{c.feature}{!c.available && <span style={{ display: "block", fontSize: "0.72rem" }}>needs: {c.needs.join(", ")}</span>}</span>
            </div>
          ))}
        </Grid>
      </Card>
      <Card title="Column profile" sub="Detected type, mapping and completeness for every column">
        <DataTable rows={dp.columns} maxHeight={420} columns={[
          { key: "name", label: "Column" }, { key: "type", label: "Detected type", render: (r) => <span className="q-badge q-badge-neutral">{r.type}</span> },
          { key: "mapped_to", label: "Used as", render: (r) => r.mapped_to ? <span className="q-badge q-badge-info">{r.mapped_to}</span> : <span style={{ color: "var(--q-text-4)" }}>not used</span> },
          { key: "missing_pct", label: "Missing", align: "right", render: (r) => <span style={{ color: r.missing_pct > 5 ? "var(--q-warning)" : undefined }}>{fmtPct(r.missing_pct)}</span> },
          { key: "unique", label: "Unique", align: "right", render: (r) => fmtNum(r.unique) },
          { key: "sample", label: "Sample values", wrap: true, render: (r) => <span style={{ color: "var(--q-text-3)" }}>{r.sample?.join(" · ")}</span> },
        ]} />
      </Card>
    </>
  );
}

// ── Profit & margins ──────────────────────────────────────────────────────────
function Profit({ e, money }) {
  const p = e.products || {};
  const sl = e.sales || {};
  if (!p.has_margin && e.summary?.gross_profit == null) return <Empty icon={Percent} title="Profit analysis needs cost or profit data" desc="Add a Cost, Unit Cost or Profit column to see margins by product and category." />;
  const marginTrend = (sl.monthly || []).filter((m) => !m.partial);
  return (
    <>
      <Grid cols={4} style={{ marginBottom: 16 }}>
        <Stat label="Gross profit" value={money(e.summary?.gross_profit)} />
        <Stat label="Gross margin" value={fmtPct(e.summary?.gross_margin_pct)} />
        <Stat label="Highest-profit product" value={p.most_profitable?.[0]?.name || "—"} sub={money(p.most_profitable?.[0]?.profit)} />
        <Stat label="Loss-making products" value={p.loss_making?.length ?? 0} tone={p.loss_making?.length ? "bad" : "good"} />
      </Grid>
      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Margin trend" sub="Gross margin % by month">
          <div style={{ height: 240 }}><ResponsiveContainer><LineChart data={marginTrend}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="label" tick={CHART.axis} minTickGap={20} /><YAxis tick={CHART.axis} unit="%" domain={["auto", "auto"]} /><Tooltip {...tip} formatter={(v) => fmtPct(v)} /><Line dataKey="margin_pct" name="Margin" stroke={CHART.green} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        </Card>
        <Card title="Margin by category">
          <div style={{ height: 240 }}><ResponsiveContainer><BarChart data={sl.by_category}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="name" tick={CHART.axis} /><YAxis tick={CHART.axis} unit="%" /><Tooltip {...tip} formatter={(v) => fmtPct(v)} /><ReferenceLine y={e.summary?.gross_margin_pct} stroke={CHART.grey} strokeDasharray="4 4" /><RBar dataKey="margin_pct" name="Margin" radius={[3, 3, 0, 0]}>{(sl.by_category || []).map((c, i) => <Cell key={i} fill={(c.margin_pct ?? 0) < (e.summary?.gross_margin_pct ?? 0) ? CHART.amber : CHART.green} />)}</RBar></BarChart></ResponsiveContainer></div>
        </Card>
      </Grid>
      <Grid cols={3}>
        <Card title="Highest profit"><Mini rows={p.most_profitable} money={money} k="profit" /></Card>
        <Card title="Lowest margins"><Mini rows={p.low_margin} money={money} k="margin_pct" pct /></Card>
        <Card title="Loss-making">{p.loss_making?.length ? <Mini rows={p.loss_making} money={money} k="profit" /> : <div style={{ fontSize: "0.85rem", color: "var(--q-success)" }}>No product sells at a loss.</div>}</Card>
      </Grid>
    </>
  );
}

function Mini({ rows, money, k, pct }) {
  return (rows || []).slice(0, 5).map((r) => (
    <div key={r.name} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "5px 0", borderBottom: "1px solid var(--q-border-subtle)", gap: 8 }}>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span><b>{pct ? fmtPct(r[k]) : money(r[k])}</b>
    </div>
  ));
}

// ── Forecast ──────────────────────────────────────────────────────────────────
function ForecastTab({ e, money }) {
  const F = e.forecast || {};
  const items = [["revenue", "Sales / revenue forecast", money], ["profit", "Profit forecast", money], ["units", "Units forecast", (v) => fmtNum(v)]];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <Note>Forecasts are <b>predictions</b>. Each model is chosen by testing it on the most recent months it did not see; the error shown (MAPE) is how far off it was.</Note>
      {items.map(([k, title, f]) => {
        const fc = F[k] || {};
        return (
          <Card key={k} title={title} sub={fc.available ? `${fc.model_label} · backtest error ${fmtPct(fc.backtest_mape)} (${fc.accuracy}) · next ${fc.horizon_months} months` : ""} right={<KindTag kind="prediction" />}>
            {fc.available ? <ForecastChart fc={fc} money={f} label={k} /> : <Empty title="Not available" desc={fc.reason} />}
            {fc.available && <div style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 6 }}>{fc.limitations?.join(" ")}</div>}
          </Card>
        );
      })}
    </div>
  );
}

// ── Costs ─────────────────────────────────────────────────────────────────────
function Costs({ e, money, router }) {
  const x = e.expenses || {};
  if (!x.available) return <Empty icon={Receipt} title="No cost data" desc={x.reason} />;
  return (
    <>
      <Note icon={Receipt}>{x.trend_text}</Note>
      <Grid cols={2} style={{ marginTop: 16 }}>
        <Card title="Cost-heavy areas" sub="Cost as a share of each category's revenue">
          <DataTable rows={x.by_category} empty="No category column." columns={[
            { key: "name", label: "Category" }, { key: "cost", label: "Cost", align: "right", render: (r) => money(r.cost) },
            { key: "cost_ratio_pct", label: "Cost / revenue", align: "right", render: (r) => fmtPct(r.cost_ratio_pct) },
            { key: "cost_share_pct", label: "Share of cost", align: "right", render: (r) => fmtPct(r.cost_share_pct) },
            { key: "flag", label: "", render: (r) => r.flag ? <span className="q-badge q-badge-warning">{r.flag}</span> : "" },
          ]} />
        </Card>
        <Card title="Optimisation opportunities" right={<button className="q-btn q-btn-ghost q-btn-sm" onClick={() => router.push("/growth")}>Full analysis</button>}>
          {x.opportunities?.length ? x.opportunities.map((o) => <div key={o.title} style={{ padding: "8px 0", borderBottom: "1px solid var(--q-border-subtle)", fontSize: "0.84rem" }}><b>{o.title}</b> — ≈ {money(o.estimated_saving)}<div style={{ color: "var(--q-text-3)" }}>{o.detail}</div></div>) : <Empty title="No obvious savings" />}
        </Card>
      </Grid>
    </>
  );
}

// ── Insights ──────────────────────────────────────────────────────────────────
function Insights({ e }) {
  const alerts = e.pipelines?.quantora_dashboard?.alerts || [];
  return (
    <Grid cols={2}>
      <Card title="Automated insights" sub="Common business questions answered from your data">
        {(e.insights || []).map((x, i) => (
          <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
            {x.question && <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: "0.85rem" }}>{x.question}</b><KindTag kind={x.kind} /></div>}
            <div style={{ fontSize: "0.84rem", color: "var(--q-text-2)", marginTop: 2 }}>{x.answer}</div>
          </div>
        ))}
      </Card>
      <Card title="Monitoring alerts" sub="From the quantora_dashboard refresh & alerting module">
        {alerts.length ? alerts.map((a) => <div key={a.message} className={`q-alert q-alert-${a.severity === "success" ? "success" : "warning"}`} style={{ marginBottom: 8, fontSize: "0.84rem" }}>{a.message}</div>) : <Empty title="No alerts" />}
      </Card>
    </Grid>
  );
}

// ── Trend decomposition & anomalies (quantora_dashboard pipeline) ─────────────
function TrendAnomalies({ e, money }) {
  const d = e.pipelines?.quantora_dashboard || {};
  const a = d.anomaly_summary || {};
  return (
    <>
      <Card title="Trend & seasonality decomposition" sub={d.trend_available ? "STL: actual revenue split into long-term trend and repeating seasonal pattern" : "Needs 12+ complete months without gaps"} style={{ marginBottom: 16 }}>
        {d.trend_available ? (
          <div style={{ height: 300 }}><ResponsiveContainer><ComposedChart data={d.trend_decomposition}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="period" tick={CHART.axis} minTickGap={20} /><YAxis yAxisId="l" tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} /><YAxis yAxisId="r" orientation="right" tick={CHART.axis} tickFormatter={(v) => money(v)} width={70} /><Tooltip {...tip} formatter={(v, n) => [money(v, false), n]} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Area yAxisId="l" dataKey="actual" name="Actual" fill={CHART.primary} fillOpacity={0.1} stroke={CHART.primary} /><Line yAxisId="l" dataKey="trend" name="Trend" stroke={CHART.ink} strokeWidth={2} dot={false} /><Line yAxisId="r" dataKey="seasonal" name="Seasonal effect" stroke={CHART.amber} dot={false} />
          </ComposedChart></ResponsiveContainer></div>
        ) : <Empty title="Decomposition unavailable" desc="Upload at least 12 consecutive months of data." />}
      </Card>
      <Grid cols={4} style={{ marginBottom: 16 }}>
        <Stat label="Records checked" value={fmtNum(a.total_records)} />
        <Stat label="Unusual transactions" value={fmtNum(a.anomaly_count)} tone={a.anomaly_percentage > 8 ? "warn" : undefined} />
        <Stat label="Anomaly rate" value={fmtPct(a.anomaly_percentage)} />
        <Stat label="Method" value={<span style={{ fontSize: "0.85rem" }}>Isolation Forest</span>} sub="unsupervised ML" />
      </Grid>
      <Card title="Most unusual transactions" sub="Review for data-entry errors, bulk orders or fraud">
        <DataTable rows={d.anomalies} maxHeight={420} empty="No anomalies detected." columns={[
          { key: "date", label: "Date" }, { key: "order_id", label: "Order" }, { key: "product", label: "Product" }, { key: "customer", label: "Customer" },
          { key: "sales", label: "Sales", align: "right", render: (r) => money(r.sales, false) },
          { key: "profit", label: "Profit", align: "right", render: (r) => money(r.profit, false) },
          { key: "anomaly_score", label: "Score", align: "right", render: (r) => r.anomaly_score != null ? Number(r.anomaly_score).toFixed(3) : "—" },
        ]} />
        <p style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 8 }}>{d.method}</p>
      </Card>
    </>
  );
}

// ── Explore: filter & recompute (personalisation module) ─────────────────────
function Explore({ selected, money }) {
  const { legacy } = useEngine();
  const opts = legacy?.filter_options || {};
  const [f, setF] = useState({ region: "", category: "", start_date: opts.date_range?.start_date || "", end_date: opts.date_range?.end_date || "" });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setErr(""); setRes(null);
    try {
      const r = await API.post(`/businesses/${selected.id}/ml-filter`, f, { timeout: 120000 });
      setRes(r.data);
    } catch (ex) { setErr(ex.response?.data?.message || "Filter failed."); } finally { setBusy(false); }
  };
  return (
    <>
      <Card title="Filter & drill down" sub="Recalculate KPIs for a region, category or date range of your latest upload" style={{ marginBottom: 16 }}>
        <Grid cols={4} gap={10}>
          <div className="q-form-group"><label className="q-label" htmlFor="f-region">Region</label><select id="f-region" className="q-input" value={f.region} onChange={(ev) => setF({ ...f, region: ev.target.value })}><option value="">All</option>{(opts.region || []).map((r) => <option key={r}>{r}</option>)}</select></div>
          <div className="q-form-group"><label className="q-label" htmlFor="f-cat">Category</label><select id="f-cat" className="q-input" value={f.category} onChange={(ev) => setF({ ...f, category: ev.target.value })}><option value="">All</option>{(opts.category || []).map((r) => <option key={r}>{r}</option>)}</select></div>
          <div className="q-form-group"><label className="q-label" htmlFor="f-s">From</label><input id="f-s" type="date" className="q-input" value={f.start_date} onChange={(ev) => setF({ ...f, start_date: ev.target.value })} /></div>
          <div className="q-form-group"><label className="q-label" htmlFor="f-e">To</label><input id="f-e" type="date" className="q-input" value={f.end_date} onChange={(ev) => setF({ ...f, end_date: ev.target.value })} /></div>
        </Grid>
        <button className="q-btn q-btn-blue" style={{ marginTop: 12 }} onClick={run} disabled={busy}>{busy ? "Calculating…" : <><Filter size={14} /> Apply filters</>}</button>
        {err && <div className="q-alert q-alert-danger" style={{ marginTop: 12, fontSize: "0.85rem" }}>{err}</div>}
      </Card>
      {res && (
        <>
          <Grid cols={4} style={{ marginBottom: 16 }}>
            <Stat label="Records" value={fmtNum(res.record_count)} />
            <Stat label="Revenue" value={money(res.kpis?.total_revenue)} />
            <Stat label="Profit margin" value={fmtPct(res.kpis?.profit_margin)} />
            <Stat label="Avg order value" value={money(res.kpis?.average_order_value, false)} />
          </Grid>
          <Grid cols={2}>
            <Card title="Monthly revenue (filtered)"><div style={{ height: 240 }}><ResponsiveContainer><BarChart data={res.charts?.revenue}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="month" tick={CHART.axis} minTickGap={20} /><YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={72} /><Tooltip {...tip} formatter={(v) => money(v, false)} /><RBar dataKey="revenue" fill={CHART.primary} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
            <Card title="By category (filtered)"><div style={{ height: 240 }}><ResponsiveContainer><PieChart><Pie data={res.charts?.category} dataKey="sales" nameKey="category" outerRadius={90}>{(res.charts?.category || []).map((_, i) => <Cell key={i} fill={CHART.series[i % CHART.series.length]} />)}</Pie><Tooltip {...tip} formatter={(v) => money(v, false)} /><Legend wrapperStyle={{ fontSize: 12 }} /></PieChart></ResponsiveContainer></div></Card>
          </Grid>
        </>
      )}
    </>
  );
}
