"use client";
/**
 * Goals — the owner sets a target for one measurable metric; the current
 * value always comes from the latest analysis of their data. Revenue goals
 * are also checked against the revenue forecast (labelled as a prediction).
 */
import { useCallback, useEffect, useState } from "react";
import { Flag, Plus, Trash2, X, Target, CheckCircle2 } from "lucide-react";
import API from "@/config/api";
import { useEngine, useMoney, PageHeader, Card, Empty, NoAnalysis, KindTag, Bar, fmtPct, fmtNum } from "@/components/q/ui";

/** Metric definitions: how to read the current value from the engine output. */
const METRICS = {
  monthly_revenue: { label: "Monthly revenue", kind: "money", read: (e) => {
    const m = (e.sales?.monthly || []).filter((x) => !x.partial).slice(-3);
    return m.length ? m.reduce((a, x) => a + (x.revenue || 0), 0) / m.length : null;
  }, basis: "average of the last 3 complete months" },
  gross_margin_pct: { label: "Gross margin", kind: "pct", read: (e) => e.summary?.gross_margin_pct, basis: "over the full period" },
  customers: { label: "Identified customers", kind: "num", read: (e) => e.summary?.customers, basis: "unique customers in your data" },
  repeat_rate_pct: { label: "Repeat-customer rate", kind: "pct", read: (e) => e.customers?.repeat_rate_pct, basis: "customers who bought more than once" },
  avg_order_value: { label: "Average order value", kind: "money", read: (e) => e.summary?.avg_order_value, basis: "revenue ÷ orders" },
  health_score: { label: "Business health score", kind: "score", read: (e) => e.health?.score, basis: "Quantora health score (0–100)" },
};

function useGoals(businessId) {
  const [goals, setGoals] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    if (!businessId) return;
    API.get(`/businesses/${businessId}/goals`).then((r) => { setGoals(r.data.goals || []); setError(""); })
      .catch((err) => { setGoals([]); setError(err.response?.data?.message || "Could not load goals."); });
  }, [businessId]);
  useEffect(() => { load(); }, [load]);
  return { goals, error, reload: load };
}

function forecastCheck(e, goal) {
  if (goal.metric !== "monthly_revenue" || !goal.deadline) return null;
  const fc = e.forecast?.revenue;
  if (!fc?.available) return null;
  const month = goal.deadline.slice(0, 7);
  const pts = (fc.forecast || []).filter((p) => p.period <= month);
  const pt = pts[pts.length - 1];
  if (!pt) return { text: `The forecast covers ${fc.horizon_months} months, which ends before this deadline.`, ok: null };
  return pt.value >= goal.target
    ? { text: `Forecast for ${pt.label}: ${Math.round(pt.value).toLocaleString()} — on course to reach the target.`, ok: true }
    : { text: `Forecast for ${pt.label}: ${Math.round(pt.value).toLocaleString()} — below the target at the current trend.`, ok: false };
}

function GoalCard({ goal, e, fmt, onDelete }) {
  const m = METRICS[goal.metric];
  const current = m.read(e);
  const start = goal.baseline ?? 0;
  const progress = current == null ? 0 : goal.target === start ? 100 : Math.max(0, Math.min(100, ((current - start) / (goal.target - start)) * 100));
  const achieved = current != null && current >= goal.target;
  const overdue = !achieved && goal.deadline && new Date(goal.deadline) < new Date(new Date().toDateString());
  const status = achieved ? { label: "Achieved", cls: "q-badge-success" } : overdue ? { label: "Deadline passed", cls: "q-badge-danger" } : { label: "In progress", cls: "q-badge-neutral" };
  const fc = forecastCheck(e, goal);
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700 }}>{m.label}: {fmt(goal.metric, goal.target)}</div>
          <div style={{ fontSize: "0.78rem", color: "var(--q-text-4)" }}>{goal.deadline ? `by ${new Date(goal.deadline).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "no deadline"}{goal.note ? ` · ${goal.note}` : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
          <span className={`q-badge ${status.cls}`}>{status.label}</span>
          <button className="q-btn q-btn-ghost q-btn-sm" onClick={() => onDelete(goal)} aria-label="Delete goal" title="Delete goal"><Trash2 size={14} /></button>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: 6 }}>
        <span>Now: <b>{fmt(goal.metric, current)}</b> <span style={{ color: "var(--q-text-4)" }}>({m.basis})</span></span>
        <span style={{ fontWeight: 700 }}>{Math.round(progress)}%</span>
      </div>
      <Bar value={progress} color={achieved ? "var(--q-success)" : overdue ? "var(--q-danger)" : "var(--q-accent)"} height={8} />
      {goal.baseline != null && <div style={{ fontSize: "0.74rem", color: "var(--q-text-4)", marginTop: 6 }}>Started from {fmt(goal.metric, goal.baseline)}</div>}
      {fc && <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10, fontSize: "0.8rem", color: fc.ok === false ? "var(--q-warning)" : "var(--q-text-2)" }}><KindTag kind="prediction" />{fc.text}</div>}
    </Card>
  );
}

function AddGoal({ e, businessId, fmt, onDone, onClose }) {
  const [metric, setMetric] = useState("monthly_revenue");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const current = METRICS[metric].read(e);
  const save = async (ev) => {
    ev.preventDefault();
    setErr("");
    const t = Number(target);
    if (!target || !Number.isFinite(t) || t <= 0) { setErr("Enter a target greater than zero."); return; }
    setBusy(true);
    try {
      await API.post(`/businesses/${businessId}/goals`, { metric, target: t, deadline: deadline || null, note, baseline: current });
      onDone();
    } catch (error) {
      setErr(error.response?.data?.message || "Could not save the goal.");
    } finally { setBusy(false); }
  };
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <form className="q-card" style={{ width: "100%", maxWidth: 460, padding: 24 }} onClick={(ev) => ev.stopPropagation()} onSubmit={save}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>New goal</h3>
          <button type="button" className="q-btn q-btn-ghost q-btn-sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <label className="q-label" htmlFor="g-metric">Metric</label>
        <select id="g-metric" className="q-input" value={metric} onChange={(ev) => setMetric(ev.target.value)} style={{ marginBottom: 6 }}>
          {Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </select>
        <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)", marginBottom: 14 }}>Current value: <b>{fmt(metric, current)}</b> ({METRICS[metric].basis})</div>
        <label className="q-label" htmlFor="g-target">Target</label>
        <input id="g-target" className="q-input" type="number" min="0" step="any" value={target} onChange={(ev) => setTarget(ev.target.value)} placeholder={METRICS[metric].kind === "pct" ? "e.g. 20 (percent)" : "e.g. 500000"} style={{ marginBottom: 14 }} />
        <label className="q-label" htmlFor="g-deadline">Deadline (optional)</label>
        <input id="g-deadline" className="q-input" type="date" value={deadline} onChange={(ev) => setDeadline(ev.target.value)} style={{ marginBottom: 14 }} />
        <label className="q-label" htmlFor="g-note">Note (optional)</label>
        <input id="g-note" className="q-input" value={note} maxLength={300} onChange={(ev) => setNote(ev.target.value)} placeholder="e.g. Festive season push" style={{ marginBottom: 14 }} />
        {err && <div className="q-alert q-alert-danger" style={{ fontSize: "0.84rem", color: "var(--q-danger)", marginBottom: 12 }}>{err}</div>}
        <button className="q-btn q-btn-primary" style={{ width: "100%" }} disabled={busy}>{busy ? "Saving…" : "Save goal"}</button>
      </form>
    </div>
  );
}

export default function GoalsPage() {
  const { engine: e, loading, selected } = useEngine();
  const { money } = useMoney();
  const { goals, error, reload } = useGoals(selected?.id);
  const [adding, setAdding] = useState(false);

  const fmt = (metric, v) => {
    if (v == null || Number.isNaN(Number(v))) return "—";
    const k = METRICS[metric].kind;
    return k === "money" ? money(v, false) : k === "pct" ? fmtPct(v) : k === "score" ? `${Math.round(v)}/100` : fmtNum(v);
  };
  const remove = async (g) => {
    if (!window.confirm(`Delete the goal "${METRICS[g.metric].label}: ${fmt(g.metric, g.target)}"?`)) return;
    try { await API.delete(`/businesses/${selected.id}/goals/${g.id}`); } finally { reload(); }
  };

  if (!selected) return <div className="q-page-shell"><PageHeader icon={Flag} title="Goals" /><NoAnalysis title="Add your business" desc="Goals are tracked against a business's analysed data." /></div>;
  if (loading && !e) return <div className="q-page-shell"><div style={{ display: "flex", justifyContent: "center", padding: 80 }}><div className="q-spinner" style={{ width: 32, height: 32 }} /></div></div>;
  if (!e) return <div className="q-page-shell"><PageHeader icon={Flag} title="Goals" /><NoAnalysis title="Upload your data first" desc="Goal progress is measured from your analysed sales data." /></div>;

  const achieved = (goals || []).filter((g) => { const c = METRICS[g.metric]?.read(e); return c != null && c >= g.target; }).length;
  return (
    <div className="q-page-shell">
      <PageHeader icon={Flag} title="Goals" subtitle={`${selected.businessName} · progress measured from your latest analysis`}
        actions={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => setAdding(true)}><Plus size={15} /> Add goal</button>} />
      {error && <div className="q-alert q-alert-danger" style={{ marginBottom: 14, color: "var(--q-danger)" }}>{error}</div>}
      {goals === null ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><div className="q-spinner" style={{ width: 26, height: 26 }} /></div>
      ) : goals.length === 0 ? (
        <Empty icon={Target} title="No goals yet" desc="Set a target — for example monthly revenue, gross margin or repeat customers — and Quantora tracks it every time your data is analysed." action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> Add your first goal</button>} />
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: "0.85rem", color: "var(--q-text-3)", marginBottom: 14 }}><CheckCircle2 size={15} color="var(--q-success)" /> {achieved} of {goals.length} goal{goals.length > 1 ? "s" : ""} achieved</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))", gap: 14 }}>
            {goals.filter((g) => METRICS[g.metric]).map((g) => <GoalCard key={g.id} goal={g} e={e} fmt={fmt} onDelete={remove} />)}
          </div>
        </>
      )}
      {adding && <AddGoal e={e} businessId={selected.id} fmt={fmt} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </div>
  );
}
