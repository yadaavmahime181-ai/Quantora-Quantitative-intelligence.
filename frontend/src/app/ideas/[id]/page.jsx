"use client";
/** Module 1 — Feasibility report for a saved business idea. */
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine,
} from "recharts";
import { Lightbulb, Pencil, Printer, MapPin, Globe2, Users, AlertTriangle, CheckCircle2, ArrowLeft, ExternalLink } from "lucide-react";
import API from "@/config/api";
import { PageHeader, Card, Grid, Stat, ScoreRing, Bar, Level, Empty, Note, DataTable, KindTag, formatMoney, fmtPct, fmtNum, CHART } from "@/components/q/ui";
import { tip } from "@/components/q/blocks";
import { typeLabel } from "@/lib/businessTypes";

const SYM = { India: "₹" };

export default function IdeaReport() {
  const { id } = useParams();
  const router = useRouter();
  const [p, setP] = useState(null);
  const [err, setErr] = useState("");
  const [scenario, setScenario] = useState("moderate");

  useEffect(() => {
    API.get(`/ideas/${id}`).then((r) => setP(r.data.project)).catch((e) => setErr(e.response?.status === 404 ? "This project doesn't exist or isn't yours." : "Could not load the report."));
  }, [id]);

  if (err) return <div className="q-page-shell"><Empty icon={Lightbulb} title={err} action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/ideas")}>Back to projects</button>} /></div>;
  if (!p) return <div className="q-page-shell"><div style={{ display: "flex", justifyContent: "center", padding: 80 }}><div className="q-spinner" style={{ width: 32, height: 32 }} /></div></div>;

  const r = p.result || {};
  const sym = SYM[p.inputs?.country] ?? (p.inputs?.country?.toLowerCase() === "india" ? "₹" : "");
  const money = (v) => formatMoney(v, sym || "₹");
  const fz = r.feasibility || {};
  const fin = r.financials || {};
  const sc = fin.scenarios || {};
  const chart = (sc.moderate?.monthly || []).map((m, i) => ({
    month: `M${m.month}`, conservative: sc.conservative?.monthly[i]?.cash, moderate: m.cash, optimistic: sc.optimistic?.monthly[i]?.cash,
  }));
  const cur = sc[scenario] || {};
  const wb = r.market?.world_bank || {};
  const loc = r.location || {};

  return (
    <div className="q-page-shell">
      <button className="q-btn q-btn-ghost q-btn-sm" onClick={() => router.push("/ideas")} style={{ marginBottom: 8 }}><ArrowLeft size={14} /> All projects</button>
      <PageHeader icon={Lightbulb} eyebrow="Feasibility report" title={p.title}
        subtitle={`${typeLabel(p.businessType)}${p.location ? ` · ${p.location}` : ""} · analysed ${new Date(p.updatedAt).toLocaleString()}`}
        actions={<>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={() => router.push(`/idea-flow?edit=${p.id}`)}><Pencil size={14} /> Edit inputs</button>
          <button className="q-btn q-btn-outline q-btn-sm" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
        </>} />

      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Feasibility score" right={<span className={`q-badge ${fz.score >= 65 ? "q-badge-success" : fz.score >= 50 ? "q-badge-warning" : "q-badge-danger"}`}>{fz.verdict}</span>}>
          <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
            <ScoreRing score={fz.score} />
            <div style={{ flex: 1, minWidth: 220, fontSize: "0.84rem", lineHeight: 1.6 }}>
              {fz.strengths?.slice(0, 3).map((s) => <div key={s} style={{ display: "flex", gap: 6 }}><CheckCircle2 size={14} color="var(--q-success)" style={{ flexShrink: 0, marginTop: 3 }} />{s}</div>)}
              {fz.improve?.slice(0, 3).map((s) => <div key={s} style={{ display: "flex", gap: 6 }}><AlertTriangle size={14} color="var(--q-warning)" style={{ flexShrink: 0, marginTop: 3 }} />{s}</div>)}
            </div>
          </div>
          <p style={{ fontSize: "0.74rem", color: "var(--q-text-4)", marginTop: 12 }}>{fz.method}</p>
        </Card>
        <Card title="How the score was calculated">
          {(fz.components || []).map((c) => (
            <div key={c.key} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem" }}><b>{c.label} <span style={{ fontWeight: 400, color: "var(--q-text-4)" }}>· weight {c.weight}</span></b><b>{c.score}</b></div>
              <Bar value={c.score} color={c.score >= 70 ? "var(--q-success)" : c.score >= 45 ? "var(--q-warning)" : "var(--q-danger)"} />
              <div style={{ fontSize: "0.74rem", color: "var(--q-text-3)", marginTop: 2 }}>{c.why} <i style={{ color: "var(--q-text-4)" }}>({c.source})</i></div>
            </div>
          ))}
        </Card>
      </Grid>

      <Card title="Financial plan" sub="Estimates from your inputs and the stated assumptions" right={<KindTag kind="assumption" />} style={{ marginBottom: 16 }}>
        <Grid cols={4} style={{ marginBottom: 14 }}>
          <Stat label="Gross margin" value={fmtPct(fin.gross_margin_pct)} sub={`price ${money(fin.avg_price)} · cost ${money(fin.avg_unit_cost)}`} />
          <Stat label="Monthly fixed costs" value={money(fin.monthly_fixed_costs)} />
          <Stat label="Break-even" value={`${fmtNum(fin.break_even_units_per_month)} units/mo`} sub={`≈ ${money(fin.break_even_revenue_per_month)} revenue / month (you expect ${fmtNum(fin.expected_monthly_units)})`} tone={fin.break_even_units_per_month > fin.expected_monthly_units ? "bad" : "good"} />
          <Stat label="Cash needed" value={money(fin.cash_needed_incl_6m_buffer)} sub={`setup + 6 months of costs · budget ${money(fin.investment_budget)}`} tone={fin.cash_needed_incl_6m_buffer > fin.investment_budget ? "warn" : "good"} />
        </Grid>
        <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
          {["conservative", "moderate", "optimistic"].map((k) => <button key={k} className={`q-btn q-btn-sm ${scenario === k ? "q-btn-blue" : "q-btn-outline"}`} onClick={() => setScenario(k)} style={{ textTransform: "capitalize" }}>{k}</button>)}
        </div>
        <Grid cols={4} style={{ marginBottom: 14 }}>
          <Stat label="Year-1 revenue" value={money(cur.year1_revenue)} />
          <Stat label="Year-1 profit" value={money(cur.year1_profit)} sub={fmtPct(cur.year1_margin_pct) + " margin"} tone={cur.year1_profit >= 0 ? "good" : "bad"} />
          <Stat label="First profitable month" value={cur.break_even_month ? `Month ${cur.break_even_month}` : "Not within 3 years"} />
          <Stat label="Payback · 3-year ROI" value={cur.payback_month ? `Month ${cur.payback_month}` : "> 36 months"} sub={`ROI over 3 years ${fmtPct(cur.roi_3y_pct)}`} tone={cur.runs_out_of_cash ? "bad" : undefined} />
        </Grid>
        <div style={{ height: 280 }}>
          <ResponsiveContainer>
            <LineChart data={chart}><CartesianGrid stroke={CHART.grid} vertical={false} /><XAxis dataKey="month" tick={CHART.axis} interval={2} /><YAxis tick={CHART.axis} tickFormatter={money} width={80} /><Tooltip {...tip} formatter={(v, n) => [money(v), n]} /><Legend wrapperStyle={{ fontSize: 12 }} /><ReferenceLine y={0} stroke="#DC2626" strokeDasharray="4 4" />
              <Line dataKey="conservative" name="Cash — conservative" stroke={CHART.amber} dot={false} /><Line dataKey="moderate" name="Cash — moderate" stroke={CHART.primary} strokeWidth={2} dot={false} /><Line dataKey="optimistic" name="Cash — optimistic" stroke={CHART.green} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)", marginTop: 8 }}>
          <b>Assumptions:</b> {fin.assumptions?.join(" ")} Unit cost: {fin.unit_cost_source}. Volume: {fin.units_source}. Setup cost: {fin.setup_cost_source}.
        </div>
      </Card>

      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Market research" sub={wb.available ? wb.source : "Live country data unavailable"} right={<Globe2 size={16} color="var(--q-text-4)" />}>
          {wb.available ? (
            <DataTable rows={wb.indicators} columns={[
              { key: "indicator", label: "Indicator" },
              { key: "value", label: "Value", align: "right", render: (x) => x.code === "SP.POP.TOTL" ? fmtNum(x.value) : `${Number(x.value).toFixed(1)}${x.unit === "%" || x.unit.startsWith("%") ? "%" : ""}${x.unit === "US$" ? " US$" : ""}` },
              { key: "year", label: "Year", align: "right" },
            ]} />
          ) : <Note>{wb.reason}</Note>}
          <div style={{ fontSize: "0.82rem", marginTop: 10, lineHeight: 1.6 }}>
            Industry: <b>{r.industry?.label}</b> · competition <b>{r.industry?.competition}</b> · typical growth ≈<b>{r.industry?.growth}%/yr</b> · typical gross margin ≈<b>{r.industry?.gross_margin}%</b>
            <div style={{ fontSize: "0.74rem", color: "var(--q-text-4)" }}>{r.industry?.source}</div>
            {r.market?.target_customers && <div>Target customers: <b>{r.market.target_customers}</b></div>}
            <div style={{ fontSize: "0.74rem", color: "var(--q-text-4)", marginTop: 4 }}>{r.market?.trends_note} <a href="https://trends.google.com/" target="_blank" rel="noopener noreferrer">Google Trends <ExternalLink size={10} /></a></div>
          </div>
        </Card>
        <Card title="Location analysis" sub={loc.note} right={<MapPin size={16} color="var(--q-text-4)" />}>
          {loc.available ? (
            <>
              {(loc.locations || []).map((l) => (
                <div key={l.location} style={{ padding: "8px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: "0.88rem" }}>{l.location}{loc.recommended === l.location && <span className="q-badge q-badge-success" style={{ marginLeft: 6 }}>Recommended</span>}</b><span className="q-badge q-badge-neutral">{l.density_label || "—"}</span></div>
                  {l.competitors?.available ? <div style={{ fontSize: "0.8rem", color: "var(--q-text-3)" }}>{l.competitors.count} similar businesses within {l.competitors.radius_km} km ({l.competitors.within_1km} within 1 km){l.lat && <> · <a href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lon}#map=15/${l.lat}/${l.lon}`} target="_blank" rel="noopener noreferrer">map</a></>}</div>
                    : <div style={{ fontSize: "0.8rem", color: "var(--q-text-4)" }}>{l.reason || l.competitors?.reason || "No data"}</div>}
                </div>
              ))}
              <div style={{ fontSize: "0.72rem", color: "var(--q-text-4)", marginTop: 6 }}>{loc.locations?.find((l) => l.competitors?.source)?.competitors.source}</div>
            </>
          ) : <Note>{loc.reason || "Location data unavailable."}</Note>}
        </Card>
      </Grid>

      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Competitor analysis" right={<Users size={16} color="var(--q-text-4)" />}>
          {r.competitors?.named?.length > 0 && <div style={{ fontSize: "0.84rem", marginBottom: 8 }}>You named: <b>{r.competitors.named.join(", ")}</b></div>}
          {(r.competitors?.nearby || []).flatMap((n) => n.nearest || []).slice(0, 10).length ? (
            <DataTable rows={(r.competitors.nearby || []).flatMap((n) => n.nearest || []).slice(0, 10)} columns={[
              { key: "name", label: "Nearby business" }, { key: "type", label: "Type" }, { key: "distance_km", label: "Distance", align: "right", render: (x) => `${x.distance_km} km` },
            ]} />
          ) : <div style={{ fontSize: "0.84rem", color: "var(--q-text-4)" }}>No nearby businesses found in public map data.</div>}
          <div style={{ fontSize: "0.84rem", marginTop: 10 }}><b>Your differentiation:</b> {r.competitors?.differentiation || <span style={{ color: "var(--q-danger)" }}>not defined yet</span>}</div>
        </Card>
        <Card title="Product & pricing intelligence" sub={r.pricing?.strategy}>
          <DataTable rows={r.products} empty="Analysis used average price and cost." columns={[
            { key: "name", label: "Product" }, { key: "price", label: "Price", align: "right", render: (x) => money(x.price) },
            { key: "margin_pct", label: "Margin", align: "right", render: (x) => <span title={x.unit_cost_source}>{fmtPct(x.margin_pct)}</span> },
            { key: "monthly_gross_profit", label: "Gross profit / mo", align: "right", render: (x) => money(x.monthly_gross_profit) },
            { key: "focus", label: "Focus", render: (x) => <span className={`q-badge ${x.focus === "Lead product" ? "q-badge-success" : x.focus === "Review pricing" ? "q-badge-warning" : "q-badge-neutral"}`}>{x.focus}</span> },
          ]} />
          <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)", marginTop: 8 }}>At your average unit cost, a {r.pricing?.benchmark_gross_margin_pct}% benchmark margin implies a price of {money(r.pricing?.price_at_benchmark_margin)}.</div>
        </Card>
      </Grid>

      <Grid cols={2} style={{ marginBottom: 16 }}>
        <Card title="Risk assessment" sub={`Risk score ${r.risks?.risk_score}/100 · ${r.risks?.level}`}>
          {r.risks?.items?.length ? r.risks.items.map((x) => (
            <div key={x.title} style={{ padding: "8px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><Level level={x.level} /><span className="q-badge q-badge-neutral">{x.area}</span><b style={{ fontSize: "0.86rem" }}>{x.title}</b></div>
              <div style={{ fontSize: "0.8rem", color: "var(--q-text-3)", marginTop: 3 }}>{x.detail}</div>
              <div style={{ fontSize: "0.8rem", marginTop: 2 }}><b>Mitigation:</b> {x.mitigation}</div>
            </div>
          )) : <Empty icon={CheckCircle2} title="No major risks flagged" />}
        </Card>
        <Card title="Recommendations" sub="What to do before and after launch">
          {(r.recommendations || []).map((x, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--q-border-subtle)", fontSize: "0.85rem" }}>
              <span className="q-badge q-badge-info" style={{ flexShrink: 0, height: "fit-content" }}>{x.area}</span><span>{x.text}</span>
            </div>
          ))}
        </Card>
      </Grid>

      <Card title="Data sources">
        {(r.data_sources || []).map((s) => <div key={s.name} style={{ fontSize: "0.82rem" }}>• <b>{s.name}</b> — {s.used_for}{s.url && <> · <a href={s.url} target="_blank" rel="noopener noreferrer">{s.url}</a></>}</div>)}
        <div style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 8 }}>Benchmarks and projections are estimates, not verified facts. Validate demand, rent and supplier prices locally before investing.</div>
      </Card>
    </div>
  );
}
