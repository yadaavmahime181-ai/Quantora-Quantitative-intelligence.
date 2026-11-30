"use client";
/**
 * Module 1 — New Business / New Project Analysis (input wizard).
 * Saves a project via POST /api/ideas (or PUT when editing) and opens the
 * feasibility report at /ideas/:id.
 */
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lightbulb, Plus, Trash2, ArrowLeft, ArrowRight, Sparkles, FolderOpen } from "lucide-react";
import API from "@/config/api";
import { PageHeader, Card, Grid, Note } from "@/components/q/ui";
import { BUSINESS_TYPES } from "@/lib/businessTypes";


const EMPTY = {
  business_name: "", business_type: "food_retail", idea: "", target_customers: "", country: "India", locations: ["", "", ""],
  products: [{ name: "", price: "", unit_cost: "", monthly_units: "" }],
  avg_price: "", avg_unit_cost: "", expected_monthly_units: "",
  investment_budget: "", setup_cost: "", monthly_rent: "", monthly_salaries: "", monthly_other_costs: "", monthly_marketing: "",
  experience_years: "", competitors: "", differentiation: "",
};

const STEPS = ["The idea", "Products & pricing", "Costs & investment", "Competition"];

function Field({ label, hint, children, id }) {
  return <div className="q-form-group"><label className="q-label" htmlFor={id}>{label}</label>{children}{hint && <div className="q-form-hint">{hint}</div>}</div>;
}

function Wizard() {
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get("edit");
  const [step, setStep] = useState(0);
  const [d, setD] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!editId) return;
    API.get(`/ideas/${editId}`).then((r) => {
      const i = r.data.project.inputs || {};
      setD({
        ...EMPTY, ...i,
        locations: [...(i.locations || []), "", "", ""].slice(0, 3),
        competitors: (i.competitors || []).join(", "),
        products: i.products?.length ? i.products : EMPTY.products,
      });
    }).catch(() => setErr("Could not load that project."));
  }, [editId]);

  const set = (k) => (ev) => setD({ ...d, [k]: ev.target.value });
  const num = (k) => (ev) => setD({ ...d, [k]: ev.target.value.replace(/[^\d.]/g, "") });
  const setProd = (i, k, v) => setD({ ...d, products: d.products.map((p, j) => (j === i ? { ...p, [k]: k === "name" ? v : v.replace(/[^\d.]/g, "") } : p)) });

  const validate = (s) => {
    if (s === 0) {
      if (d.business_name.trim().length < 2) return "Give your business a name.";
      if (!d.locations.some((l) => l.trim())) return "Add at least one location (city / area) — it's used for competitor and location analysis.";
    }
    if (s === 1) {
      const prods = d.products.filter((p) => p.name.trim());
      if (!prods.length && !(Number(d.avg_price) > 0)) return "Add at least one product with a price, or an average selling price.";
      for (const p of prods) {
        if (!(Number(p.price) > 0)) return `Enter a price for '${p.name}'.`;
        if (p.unit_cost !== "" && Number(p.unit_cost) >= Number(p.price)) return `Cost of '${p.name}' should be lower than its price.`;
      }
    }
    if (s === 2 && !(Number(d.investment_budget) > 0)) return "Enter your total investment budget.";
    return "";
  };

  const next = () => { const m = validate(step); setErr(m); if (!m) setStep(step + 1); };

  const submit = async () => {
    for (let s = 0; s < 3; s++) { const m = validate(s); if (m) { setErr(m); setStep(s); return; } }
    setBusy(true); setErr("");
    const payload = {
      ...d,
      locations: d.locations.map((l) => l.trim()).filter(Boolean),
      competitors: d.competitors.split(",").map((c) => c.trim()).filter(Boolean),
      products: d.products.filter((p) => p.name.trim()),
    };
    try {
      const r = editId ? await API.put(`/ideas/${editId}`, payload, { timeout: 120000 }) : await API.post("/ideas", payload, { timeout: 120000 });
      router.push(`/ideas/${r.data.project.id}`);
    } catch (ex) {
      setErr(ex.response?.data?.message || "Analysis failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="q-page-shell" style={{ maxWidth: 980 }}>
      <PageHeader icon={Lightbulb} eyebrow="Module 1" title={editId ? "Edit business idea" : "New Business Analysis"}
        subtitle="Evaluate an idea before you invest — market, location, competitors, pricing, financial scenarios, risks and a feasibility score."
        actions={<button className="q-btn q-btn-outline q-btn-sm" onClick={() => router.push("/ideas")}><FolderOpen size={14} /> Saved projects</button>} />

      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }} aria-label="Progress">
        {STEPS.map((s, i) => (
          <button key={s} onClick={() => (i <= step || !validate(step)) && setStep(i)} className="q-badge"
            style={{ cursor: "pointer", padding: "6px 12px", fontSize: "0.8rem", border: "1px solid var(--q-border)", background: i === step ? "var(--q-accent)" : i < step ? "var(--q-success-bg)" : "var(--q-surface)", color: i === step ? "#fff" : i < step ? "var(--q-success)" : "var(--q-text-3)" }}>
            {i + 1}. {s}
          </button>
        ))}
      </div>

      <Card pad={24}>
        {step === 0 && (
          <Grid cols={2} gap={16}>
            <Field label="Business name *" id="bn"><input id="bn" className="q-input" value={d.business_name} onChange={set("business_name")} placeholder="e.g. Ajwa Dates House" /></Field>
            <Field label="Business type *" id="bt" hint="Sets industry benchmarks used where you don't have your own numbers."><select id="bt" className="q-input" value={d.business_type} onChange={set("business_type")}>{BUSINESS_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <div className="q-grid-span-2"><Field label="Describe the idea" id="idea"><textarea id="idea" className="q-input" rows={3} value={d.idea} onChange={set("idea")} placeholder="What will you sell, to whom, and how?" /></Field></div>
            <Field label="Target customers" id="tc"><input id="tc" className="q-input" value={d.target_customers} onChange={set("target_customers")} placeholder="e.g. families, gifting buyers, gyms" /></Field>
            <Field label="Country" id="ct"><input id="ct" className="q-input" value={d.country} onChange={set("country")} /></Field>
            <div className="q-grid-span-2">
              <Field label="Location(s) to evaluate *" id="loc0" hint="Up to 3 areas — Quantora counts similar businesses nearby (OpenStreetMap) and compares them.">
                <Grid cols={3} gap={8}>{d.locations.map((l, i) => <input key={i} id={`loc${i}`} className="q-input" value={l} onChange={(ev) => setD({ ...d, locations: d.locations.map((x, j) => (j === i ? ev.target.value : x)) })} placeholder={["e.g. Lajpat Nagar, Delhi", "optional", "optional"][i]} aria-label={`Location ${i + 1}`} />)}</Grid>
              </Field>
            </div>
          </Grid>
        )}

        {step === 1 && (
          <>
            <Note>Add the products you plan to sell. Leave unit cost blank if unsure — an industry-typical margin is assumed and clearly marked in the report.</Note>
            <div style={{ overflowX: "auto", marginTop: 14 }}>
              <table className="q-table" style={{ minWidth: 620 }}>
                <thead><tr><th>Product</th><th>Selling price</th><th>Unit cost</th><th>Expected units / month</th><th /></tr></thead>
                <tbody>
                  {d.products.map((p, i) => (
                    <tr key={i}>
                      <td><input className="q-input" value={p.name} onChange={(ev) => setProd(i, "name", ev.target.value)} placeholder="Product name" aria-label="Product name" /></td>
                      <td><input className="q-input" inputMode="decimal" value={p.price} onChange={(ev) => setProd(i, "price", ev.target.value)} aria-label="Price" /></td>
                      <td><input className="q-input" inputMode="decimal" value={p.unit_cost} onChange={(ev) => setProd(i, "unit_cost", ev.target.value)} aria-label="Unit cost" /></td>
                      <td><input className="q-input" inputMode="decimal" value={p.monthly_units} onChange={(ev) => setProd(i, "monthly_units", ev.target.value)} aria-label="Monthly units" /></td>
                      <td><button className="q-btn q-btn-ghost q-btn-icon q-btn-sm" aria-label="Remove product" disabled={d.products.length === 1} onClick={() => setD({ ...d, products: d.products.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="q-btn q-btn-outline q-btn-sm" style={{ marginTop: 10 }} disabled={d.products.length >= 25} onClick={() => setD({ ...d, products: [...d.products, { name: "", price: "", unit_cost: "", monthly_units: "" }] })}><Plus size={14} /> Add product</button>
            <div style={{ marginTop: 20, fontSize: "0.85rem", color: "var(--q-text-3)" }}>Or, if you prefer averages:</div>
            <Grid cols={3} gap={12} style={{ marginTop: 8 }}>
              <Field label="Average selling price" id="ap"><input id="ap" className="q-input" inputMode="decimal" value={d.avg_price} onChange={num("avg_price")} /></Field>
              <Field label="Average unit cost" id="ac"><input id="ac" className="q-input" inputMode="decimal" value={d.avg_unit_cost} onChange={num("avg_unit_cost")} /></Field>
              <Field label="Expected units / month" id="au"><input id="au" className="q-input" inputMode="decimal" value={d.expected_monthly_units} onChange={num("expected_monthly_units")} /></Field>
            </Grid>
          </>
        )}

        {step === 2 && (
          <Grid cols={3} gap={14}>
            <Field label="Total investment budget *" id="ib"><input id="ib" className="q-input" inputMode="decimal" value={d.investment_budget} onChange={num("investment_budget")} /></Field>
            <Field label="One-time setup cost" id="sc" hint="Fit-out, equipment, deposit, licences. Blank = estimated."><input id="sc" className="q-input" inputMode="decimal" value={d.setup_cost} onChange={num("setup_cost")} /></Field>
            <Field label="Relevant experience (years)" id="ex"><input id="ex" className="q-input" inputMode="decimal" value={d.experience_years} onChange={num("experience_years")} /></Field>
            <Field label="Monthly rent" id="mr"><input id="mr" className="q-input" inputMode="decimal" value={d.monthly_rent} onChange={num("monthly_rent")} /></Field>
            <Field label="Monthly salaries" id="ms"><input id="ms" className="q-input" inputMode="decimal" value={d.monthly_salaries} onChange={num("monthly_salaries")} /></Field>
            <Field label="Other monthly costs" id="mo" hint="Utilities, software, transport…"><input id="mo" className="q-input" inputMode="decimal" value={d.monthly_other_costs} onChange={num("monthly_other_costs")} /></Field>
            <Field label="Monthly marketing" id="mm"><input id="mm" className="q-input" inputMode="decimal" value={d.monthly_marketing} onChange={num("monthly_marketing")} /></Field>
          </Grid>
        )}

        {step === 3 && (
          <Grid cols={2} gap={16}>
            <Field label="Known competitors" id="cp" hint="Comma-separated names. Nearby businesses are also found automatically."><input id="cp" className="q-input" value={d.competitors} onChange={set("competitors")} placeholder="e.g. Nuts n Spices, local kirana stores" /></Field>
            <Field label="What makes you different?" id="df" hint="Your unique value — quality, price, niche, speed, experience…"><textarea id="df" className="q-input" rows={3} value={d.differentiation} onChange={set("differentiation")} /></Field>
          </Grid>
        )}

        {err && <div className="q-alert q-alert-danger" role="alert" style={{ marginTop: 16, fontSize: "0.86rem" }}>{err}</div>}

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, gap: 10 }}>
          <button className="q-btn q-btn-outline" disabled={step === 0 || busy} onClick={() => { setErr(""); setStep(step - 1); }}><ArrowLeft size={15} /> Back</button>
          {step < STEPS.length - 1 ? (
            <button className="q-btn q-btn-primary" onClick={next}>Next <ArrowRight size={15} /></button>
          ) : (
            <button className="q-btn q-btn-primary" onClick={submit} disabled={busy}>
              {busy ? <><span className="q-spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Researching & analysing…</> : <><Sparkles size={15} /> {editId ? "Re-run analysis" : "Analyse my idea"}</>}
            </button>
          )}
        </div>
        {busy && <div style={{ fontSize: "0.78rem", color: "var(--q-text-4)", marginTop: 10, textAlign: "right" }}>Fetching public market & location data — this can take up to 30 seconds.</div>}
      </Card>
    </div>
  );
}

export default function IdeaFlowPage() {
  return <Suspense fallback={null}><Wizard /></Suspense>;
}
