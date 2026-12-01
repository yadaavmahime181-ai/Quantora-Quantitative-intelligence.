"use client";
/**
 * Business check-up — the existing_business_analysis pipeline (Modules 3-9)
 * shown section by section, in the same order as the original app:
 * revenue & sales, customer growth & retention, marketing, products,
 * operational efficiency, financial health and the recommendation engine.
 * Every number comes from the pipeline output stored with the analysis.
 */
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, Cell,
} from "recharts";
import { TrendingUp, Users, Megaphone, ShoppingBag, Settings2, Landmark, Bot, Stethoscope } from "lucide-react";
import { Card, Grid, Stat, Note, DataTable, Level, CHART, fmtPct, fmtNum } from "@/components/q/ui";
import { tip } from "@/components/q/blocks";

function Section({ n, icon: Icon, title, children }) {
  return (
    <section style={{ marginBottom: 28 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <span style={{ width: 28, height: 28, borderRadius: 8, background: "var(--q-accent-subtle)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={15} color="var(--q-accent)" />
        </span>
        <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>
          <span style={{ color: "var(--q-text-4)", fontWeight: 600, marginRight: 6 }}>Module {n}</span>{title}
        </h3>
      </div>
      {children}
    </section>
  );
}

const Chart = ({ height = 260, children }) => <div style={{ height }}><ResponsiveContainer>{children}</ResponsiveContainer></div>;

export default function CheckUp({ e, money }) {
  const pl = e.pipelines?.existing_business_analysis || {};
  if (!pl || pl.status !== "ok") {
    return <Note tone="warning">The business check-up could not run on this dataset{pl?.reason ? `: ${pl.reason}` : "."}</Note>;
  }
  const rev = pl.revenue || {};
  const cust = pl.customers || {};
  const mk = pl.marketing;
  const prod = pl.products;
  const ops = pl.operations || {};
  const fin = pl.financial || {};
  const rcr = pl.returning_customer_rate || {};
  const bwm = rev.best_worst_months || {};
  const bww = pl.best_worst_weeks || {};
  const cash = pl.cash_flow || {};
  const recs = pl.recommendations || [];

  // Merge monthly revenue with month-on-month growth for one chart
  const growth = Object.fromEntries((rev.mom_growth || []).map((g) => [g.label, g.growth_pct]));
  const monthly = (rev.monthly_revenue || []).map((m) => ({ ...m, growth_pct: growth[m.label] ?? null }));
  const active = Object.fromEntries((cust.active_customers_by_month || []).map((a) => [a.label, a.active_customers]));
  const customers = (cust.new_customers_by_month || []).map((c) => ({ ...c, active_customers: active[c.label] ?? null }));
  const flagged = new Set((pl.high_cost_category_flags || []).map((f) => f.category));
  const channels = (mk?.roi_by_channel || []).map((r) => ({ ...r, label: r.channel }));

  return (
    <>
      <Note icon={Stethoscope} tone={recs.some((r) => r.severity === "high") ? "warning" : "info"}>
        <b>Verdict:</b> {pl.verdict} {pl.profit_margin_health && <> · {pl.profit_margin_health}</>}
        {pl.cleaning_report && <span style={{ color: "var(--q-text-3)" }}> · Data notes: {fmtNum(pl.cleaning_report.rows_remaining)} rows analysed, {pl.cleaning_report.duplicate_rows_removed} duplicates and {pl.cleaning_report.invalid_dates_removed} invalid dates removed.</span>}
      </Note>
      <div style={{ height: 20 }} />

      <Section n={3} icon={TrendingUp} title="Revenue & sales analysis">
        <Grid cols={4} style={{ marginBottom: 14 }}>
          <Stat label="Total revenue" value={money(rev.total_revenue)} />
          <Stat label="Best month" value={bwm.best_month?.period || "—"} sub={bwm.best_month ? money(bwm.best_month.revenue) : ""} />
          <Stat label="Weakest month" value={bwm.worst_month?.period || "—"} sub={bwm.worst_month ? money(bwm.worst_month.revenue) : ""} />
          <Stat label="Best week" value={bww.best_week ? money(bww.best_week.revenue) : "—"} sub={bww.best_week?.period?.replace("/", " → ") || ""} />
        </Grid>
        <Card title="Monthly revenue & growth" sub={pl.growth_trend_summary}>
          <Chart height={280}>
            <ComposedChart data={monthly}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="label" tick={CHART.axis} minTickGap={20} />
              <YAxis yAxisId="r" tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} />
              <YAxis yAxisId="g" orientation="right" tick={CHART.axis} tickFormatter={(v) => `${v}%`} width={50} />
              <Tooltip {...tip} formatter={(v, n) => (n === "Month-on-month growth" ? fmtPct(v) : money(v, false))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="r" dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[3, 3, 0, 0]} />
              <Line yAxisId="g" dataKey="growth_pct" name="Month-on-month growth" stroke={CHART.ink} dot={false} strokeWidth={2} connectNulls />
            </ComposedChart>
          </Chart>
          {bww.worst_week && <p style={{ fontSize: "0.8rem", color: "var(--q-text-3)", marginTop: 8 }}>Weakest week: {bww.worst_week.period.replace("/", " → ")} ({money(bww.worst_week.revenue)}).</p>}
        </Card>
      </Section>

      <Section n={4} icon={Users} title="Customer growth & retention">
        <Grid cols={4} style={{ marginBottom: 14 }}>
          <Stat label="Customers" value={fmtNum(rcr.total_customers)} />
          <Stat label="Returning customers" value={fmtPct(rcr.returning_customer_rate_pct)} sub={`${fmtNum(rcr.returning_customers)} came back`} />
          <Stat label="One-time customers" value={fmtNum(rcr.one_time_customers)} />
          <Stat label="Customer drop-off" value={pl.dropoff_alert?.alert ? "Alert" : "No alert"} tone={pl.dropoff_alert?.alert ? "bad" : "good"} sub={pl.dropoff_alert?.change_pct != null ? `${pl.dropoff_alert.change_pct > 0 ? "+" : ""}${pl.dropoff_alert.change_pct}% last month` : ""} />
        </Grid>
        {customers.length > 0 && (
          <Card title="New vs active customers by month" sub={pl.dropoff_alert?.message}>
            <Chart>
              <ComposedChart data={customers}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="label" tick={CHART.axis} minTickGap={20} />
                <YAxis tick={CHART.axis} width={40} />
                <Tooltip {...tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="new_customers" name="New customers" fill={CHART.primary} radius={[3, 3, 0, 0]} />
                <Line dataKey="active_customers" name="Active customers" stroke={CHART.ink} dot={false} strokeWidth={2} />
              </ComposedChart>
            </Chart>
          </Card>
        )}
      </Section>

      <Section n={5} icon={Megaphone} title="Marketing performance">
        {mk && channels.length ? (
          <Grid cols={2}>
            <Card title="Spend vs revenue by channel" sub={mk.best_worst_channel?.best_channel ? `Best return: ${mk.best_worst_channel.best_channel.channel} · weakest: ${mk.best_worst_channel.worst_channel?.channel}` : ""}>
              <Chart>
                <BarChart data={channels} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid stroke={CHART.grid} horizontal={false} />
                  <XAxis type="number" tick={CHART.axis} tickFormatter={(v) => money(v)} />
                  <YAxis type="category" dataKey="label" tick={CHART.axis} width={110} />
                  <Tooltip {...tip} formatter={(v) => money(v, false)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill={CHART.primary} />
                  <Bar dataKey="spend" name="Spend" fill={CHART.amber} />
                </BarChart>
              </Chart>
            </Card>
            <Card title="Return on marketing">
              <DataTable rows={channels} columns={[
                { key: "label", label: "Channel" },
                { key: "spend", label: "Spend", align: "right", render: (r) => money(r.spend) },
                { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
                { key: "roi_pct", label: "Return", align: "right", render: (r) => (r.spend > 0 ? fmtPct(r.roi_pct, 0) : "no spend") },
              ]} />
            </Card>
          </Grid>
        ) : (
          <Note>{(pl.skipped || []).find((s) => /marketing/i.test(s)) || "Marketing analysis needs marketing channel and spend columns in your data."}</Note>
        )}
      </Section>

      {prod && (
        <Section n={6} icon={ShoppingBag} title="Product performance">
          <Grid cols={2}>
            <Card title="Best-selling products" sub="By revenue">
              <Chart height={300}>
                <BarChart data={(prod.best_selling || []).slice(0, 10)} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid stroke={CHART.grid} horizontal={false} />
                  <XAxis type="number" tick={CHART.axis} tickFormatter={(v) => money(v)} />
                  <YAxis type="category" dataKey="label" tick={CHART.axis} width={150} tickFormatter={(v) => (String(v).length > 24 ? `${String(v).slice(0, 23)}…` : v)} />
                  <Tooltip {...tip} formatter={(v) => money(v, false)} />
                  <Bar dataKey="revenue" name="Revenue" fill={CHART.primary} radius={[0, 3, 3, 0]} />
                </BarChart>
              </Chart>
            </Card>
            <Card title="Slow-moving products" sub="Lowest revenue — candidates for promotion, bundling or clearance">
              <DataTable maxHeight={300} rows={(prod.slow_moving || []).slice(0, 15)} columns={[
                { key: "label", label: "Product", wrap: true },
                { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
              ]} />
            </Card>
          </Grid>
        </Section>
      )}

      <Section n={7} icon={Settings2} title="Operational efficiency">
        <Grid cols={3} style={{ marginBottom: 14 }}>
          <Stat label="Cost-to-revenue ratio" value={fmtPct(ops.cost_to_revenue_ratio_pct)} tone={ops.cost_to_revenue_ratio_pct > 85 ? "bad" : undefined} />
          <Stat label="Revenue per employee" value={pl.revenue_per_employee != null ? money(pl.revenue_per_employee) : "—"} sub={pl.revenue_per_employee == null ? "needs an employee count column" : ""} />
          <Stat label="Loss-making months" value={fmtNum((pl.negative_margin_months || []).length)} tone={(pl.negative_margin_months || []).length ? "bad" : "good"} />
        </Grid>
        <Grid cols={2}>
          <Card title="Cost ratio by category" sub="Flagged categories spend an unusually large share of their revenue">
            <DataTable rows={ops.cost_ratio_by_category || []} columns={[
              { key: "category", label: "Category" },
              { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
              { key: "cost", label: "Cost", align: "right", render: (r) => money(r.cost) },
              { key: "cost_to_revenue_pct", label: "Cost / revenue", align: "right", render: (r) => <span style={{ color: flagged.has(r.category) ? "var(--q-danger)" : undefined, fontWeight: flagged.has(r.category) ? 700 : 400 }}>{fmtPct(r.cost_to_revenue_pct)}{flagged.has(r.category) ? " ⚑" : ""}</span> },
            ]} />
          </Card>
          <Card title="Months that made a loss">
            {(pl.negative_margin_months || []).length ? (
              <DataTable rows={pl.negative_margin_months} columns={[
                { key: "period", label: "Month" },
                { key: "loss", label: "Loss", align: "right", render: (r) => <span style={{ color: "var(--q-danger)" }}>{money(r.loss)}</span> },
              ]} />
            ) : <Note tone="success">No month made an overall loss.</Note>}
          </Card>
        </Grid>
      </Section>

      <Section n={8} icon={Landmark} title="Financial health">
        <Grid cols={3} style={{ marginBottom: 14 }}>
          <Stat label="Overall profit margin" value={fmtPct(fin.overall_profit_margin_pct)} sub={pl.profit_margin_health || ""} />
          <Stat label="Months with positive cash flow" value={`${fmtNum(cash.positive_months)} of ${fmtNum(cash.total_months)}`} tone="good" />
          <Stat label="Months with negative cash flow" value={fmtNum(cash.negative_months)} tone={cash.negative_months ? "bad" : undefined} />
        </Grid>
        {(fin.monthly_profit || []).length > 0 && (
          <Card title="Monthly profit (cash flow check)" sub={cash.status}>
            <Chart>
              <BarChart data={fin.monthly_profit}>
                <CartesianGrid stroke={CHART.grid} vertical={false} />
                <XAxis dataKey="period" tick={CHART.axis} minTickGap={20} />
                <YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} />
                <Tooltip {...tip} formatter={(v) => money(v, false)} />
                <Bar dataKey="profit" name="Profit" radius={[3, 3, 0, 0]}>
                  {fin.monthly_profit.map((m) => <Cell key={m.period} fill={m.profit < 0 ? "var(--q-danger)" : CHART.green} />)}
                </Bar>
              </BarChart>
            </Chart>
          </Card>
        )}
      </Section>

      <Section n={9} icon={Bot} title="AI recommendation engine">
        <Card title="Problems spotted & plain-language advice" sub={pl.verdict}>
          {recs.length ? recs.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "10px 0", borderBottom: i < recs.length - 1 ? "1px solid var(--q-border-subtle)" : "none", alignItems: "flex-start" }}>
              <Level level={r.severity} />
              <div style={{ fontSize: "0.87rem", lineHeight: 1.55 }}><b>{r.area}:</b> {r.message}</div>
            </div>
          )) : <Note tone="success">No problems flagged.</Note>}
        </Card>
      </Section>
    </>
  );
}
