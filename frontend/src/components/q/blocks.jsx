"use client";
/** Chart/table blocks shared by the Growth and Data Analytics modules. */
import {
  ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import { DataTable, fmtPct, fmtSigned, CHART } from "@/components/q/ui";

export const tip = { contentStyle: { borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12 } };

export function Delta({ v }) {
  if (v == null) return <span style={{ color: "var(--q-text-4)" }}>—</span>;
  return <span className={v > 0 ? "q-delta-up" : v < 0 ? "q-delta-down" : "q-delta-flat"}>{fmtSigned(v)}</span>;
}

export function BreakdownTable({ rows, money }) {
  return <DataTable rows={rows} maxHeight={300} columns={[
    { key: "name", label: "Name" },
    { key: "revenue", label: "Revenue", align: "right", render: (r) => money(r.revenue) },
    { key: "share_pct", label: "Share", align: "right", render: (r) => fmtPct(r.share_pct) },
    { key: "margin_pct", label: "Margin", align: "right", render: (r) => fmtPct(r.margin_pct) },
    { key: "growth_pct", label: "3-mo trend", align: "right", render: (r) => <Delta v={r.growth_pct} /> },
  ]} />;
}

export function ForecastChart({ fc, money, label }) {
  const data = [...(fc.history || []).slice(-18).map((h) => ({ label: h.label, actual: h.actual })),
    ...(fc.forecast || []).map((p) => ({ label: p.label, forecast: p.value, band: [p.lower, p.upper] }))];
  const last = fc.history?.[fc.history.length - 1];
  if (last) { const i = data.findIndex((d) => d.label === last.label); if (i >= 0) data[i] = { ...data[i], forecast: last.actual, band: [last.actual, last.actual] }; }
  return (
    <div style={{ height: 300 }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ left: 8, right: 8 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="label" tick={CHART.axis} minTickGap={20} />
          <YAxis tick={CHART.axis} tickFormatter={(v) => money(v)} width={78} />
          <Tooltip {...tip} formatter={(v, n) => [Array.isArray(v) ? `${money(v[0], false)} – ${money(v[1], false)}` : money(v, false), n]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area dataKey="band" name="Likely range (80%)" fill={CHART.primary} fillOpacity={0.12} stroke="none" />
          <Line dataKey="actual" name={`Actual ${label}`} stroke={CHART.ink} strokeWidth={2} dot={false} />
          <Line dataKey="forecast" name="Forecast" stroke={CHART.primary} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 2 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
