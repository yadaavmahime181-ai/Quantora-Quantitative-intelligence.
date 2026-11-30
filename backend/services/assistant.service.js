/**
 * assistant.service.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Quantora AI business analyst.
 *
 * Two layers:
 *   1. Grounded engine (always on): answers from the analysis JSON produced by
 *      the ML engine. Every number it says comes from that JSON, and each answer
 *      is tagged as actual data, prediction or assumption.
 *   2. Optional LLM (Claude via @anthropic-ai/sdk when ANTHROPIC_API_KEY is set,
 *      else Groq when GROQ_API_KEY is set): rewrites/extends the answer in
 *      natural language using ONLY a compact JSON context. If the LLM is not
 *      configured or fails, the grounded answer is returned unchanged.
 */

import Anthropic from "@anthropic-ai/sdk";

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

// ── Formatting helpers ────────────────────────────────────────────────────────
export const money = (v, sym = "₹") => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  const a = Math.abs(n);
  const s = n < 0 ? "-" : "";
  if (a >= 1e7) return `${s}${sym}${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}${sym}${(a / 1e5).toFixed(2)} L`;
  return `${s}${sym}${a.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
};
const pct = (v, d = 1) => (v === null || v === undefined ? "—" : `${Number(v).toFixed(d)}%`);
const signed = (v, d = 1) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${Number(v).toFixed(d)}%`);
const list = (items) => items.filter(Boolean).map((x) => `- ${x}`).join("\n");

// ── Intent detection ──────────────────────────────────────────────────────────
const INTENTS = [
  ["greeting", /^(hi|hello|hey|namaste|good (morning|evening|afternoon))\b|what can you do|help me\b|^help$/i],
  ["sales_decline", /(why|reason).*(sales|revenue).*(declin|drop|down|fall|low)|sales.*(declin|drop|falling|down)/i],
  ["forecast", /(predict|forecast|next month|next quarter|future|projection|expected sales|will.*sell)/i],
  ["profit_product", /(highest|most|best|top).*(profit|profitable|margin)|which.*product.*profit/i],
  ["low_margin", /(low|thin|poor|bad).*(margin|profit)|why.*margin|margin.*low/i],
  ["promote", /(promote|push|advertis|focus on which product|which product should)/i],
  ["increase_sales", /(increase|grow|boost|improve|raise).*(sales|revenue)|more (sales|customers)/i],
  ["expenses", /(reduce|cut|lower|save|high|biggest).*(expense|cost|spend)|where.*(expense|cost)|cost factor/i],
  ["risk", /risk|threat|danger|worr|problem|issue/i],
  ["category", /categor/i],
  ["inventory", /(inventory|stock|reorder|slow.?moving|dead stock|overstock|clearance)/i],
  ["roi", /\broi\b|return on|break.?even|net profit|profitab/i],
  ["customers", /(customer|retention|churn|loyal|repeat|segment|at.?risk)/i],
  ["marketing", /(marketing|channel|campaign|ads?\b|roas|advert)/i],
  ["region", /(region|city|location|branch|area|store)/i],
  ["health", /(health|score|how is my business|how am i doing|overall|summary|overview)/i],
  ["actions", /(what should i do|next step|action|recommend|advice|strategy|plan)/i],
  ["data_quality", /(data quality|missing|duplicate|clean|column)/i],
];

function detectIntent(q) {
  for (const [name, re] of INTENTS) if (re.test(q)) return name;
  return "overview";
}

const SUGGESTIONS = [
  "Why are my sales declining?",
  "Which product generates the highest profit?",
  "What is my biggest business risk?",
  "Where can I reduce expenses?",
  "What are my predicted sales for next month?",
  "How can I optimize my inventory?",
  "Which category should I focus on?",
  "What is the best strategy to increase ROI?",
];

// ── Grounded answers ──────────────────────────────────────────────────────────
function findEntity(q, rows = []) {
  const ql = q.toLowerCase();
  return rows.find((r) => r?.name && r.name.length > 2 && ql.includes(String(r.name).toLowerCase()));
}

export function answerGrounded(question, e, sym = "₹") {
  const q = String(question || "").trim();
  if (!e) {
    return {
      answer: "I don't have any analysed data for this business yet. Upload a sales file (CSV or Excel) from **Data Analytics** or **Growth & Optimization** and I'll answer from your real numbers.",
      kind: "info", sources: [], suggestions: SUGGESTIONS.slice(0, 3),
    };
  }
  const s = e.summary || {};
  const prod = e.products || {};
  const fin = e.financials || {};
  const exp = e.expenses || {};
  const mk = e.marketing || {};
  const cust = e.customers || {};
  const sales = e.sales || {};
  const fc = e.forecast?.revenue || {};
  const risks = e.risks?.items || [];
  const actions = e.actions || [];
  const period = `${s.period_start} to ${s.period_end}`;

  // Direct entity lookups: product / category / region named in the question
  const p = findEntity(q, prod.table);
  if (p) {
    return {
      kind: "actual", sources: ["products"],
      answer: `**${p.name}** (${period})\n` + list([
        `Revenue: ${money(p.revenue, sym)} (${pct(p.share_pct)} of total)`,
        p.profit != null && `Profit: ${money(p.profit, sym)} at a ${pct(p.margin_pct)} margin`,
        p.quantity != null && `Units sold: ${Number(p.quantity).toLocaleString()}`,
        p.growth_pct != null && `Recent trend: ${signed(p.growth_pct)} (last 3 complete months vs the 3 before)`,
        `Segment: **${p.segment}** → ${p.action}. ${p.reason}`,
      ]),
      suggestions: ["Which product should I promote?", "Which products have low margins?"],
    };
  }
  for (const [key, label] of [["by_category", "Category"], ["by_region", "Region"]]) {
    const hit = findEntity(q, sales[key]);
    if (hit) {
      return {
        kind: "actual", sources: ["sales"],
        answer: `**${label}: ${hit.name}** (${period})\n` + list([
          `Revenue: ${money(hit.revenue, sym)} (${pct(hit.share_pct)} of total)`,
          hit.profit != null && `Profit: ${money(hit.profit, sym)} · margin ${pct(hit.margin_pct)}`,
          hit.growth_pct != null && `Momentum: ${signed(hit.growth_pct)} last 3 months vs prior 3`,
          hit.orders != null && `Orders: ${Number(hit.orders).toLocaleString()}`,
        ]),
        suggestions: ["Which category should I focus on?", "Which region performs best?"],
      };
    }
  }

  const intent = detectIntent(q);
  const out = (answer, kind = "actual", sources = [], suggestions = []) => ({ answer, kind, sources, suggestions });

  switch (intent) {
    case "greeting":
      return out(`Hi! I'm your Quantora business analyst. I've analysed **${(e.data_profile?.rows_analyzed || 0).toLocaleString()} records** from ${period}. Your health score is **${e.health?.score ?? "—"}/100 (${e.health?.grade ?? "—"})**. Ask me about sales, profit, products, costs, customers, inventory or forecasts.`, "info", [], SUGGESTIONS.slice(0, 4));

    case "sales_decline": {
      const g = sales.growth_3m_pct;
      const cats = (sales.by_category || []).filter((c) => c.growth_pct != null).sort((a, b) => a.growth_pct - b.growth_pct);
      const regs = (sales.by_region || []).filter((c) => c.growth_pct != null).sort((a, b) => a.growth_pct - b.growth_pct);
      const prods = (prod.declining || []).slice(0, 3);
      const lines = [
        `Overall: ${sales.trend_text}`,
        cats[0] && cats[0].growth_pct < 0 && `Weakest category: **${cats[0].name}** (${signed(cats[0].growth_pct)})`,
        regs[0] && regs[0].growth_pct < 0 && `Weakest region: **${regs[0].name}** (${signed(regs[0].growth_pct)})`,
        prods.length && `Products losing demand: ${prods.map((x) => `${x.name} (${signed(x.growth_pct, 0)})`).join(", ")}`,
        cust.active_change_pct != null && `Active customers last month vs previous: ${signed(cust.active_change_pct)}`,
      ];
      const head = g != null && g < 0 ? "Yes — sales are lower recently. Here is where the drop comes from:" : "Sales are not in a meaningful decline overall, but here are the weak spots:";
      return out(`${head}\n${list(lines)}\n\n**What to do:** ${(risks.find((r) => r.area === "Sales")?.recommendation) || "Focus promotions on the weakest category/region and re-engage lapsed customers."}`, "actual", ["sales", "products", "customers"], ["Which category should I focus on?", "How can I increase my sales?"]);
    }

    case "forecast": {
      if (!fc.available) return out(`I can't forecast yet: ${fc.reason}`, "info", ["forecast"]);
      const nx = fc.forecast.slice(0, 3);
      return out(
        `**Prediction (not actual data)** — ${fc.model_label}, chosen because it had the lowest error on a ${fc.backtest_months}-month backtest (${pct(fc.backtest_mape)} average error, ${fc.accuracy?.toLowerCase()} accuracy).\n` +
        list(nx.map((x) => `${x.label}: about **${money(x.value, sym)}** (likely ${money(x.lower, sym)} – ${money(x.upper, sym)})`)) +
        `\n\nNext 3 months vs last 3: ${signed(fc.trend_pct)}. ${fc.limitations?.[0] || ""}`,
        "prediction", ["forecast"], ["Why are my sales declining?", "How can I optimize my inventory?"]);
    }

    case "profit_product": {
      const top = (prod.most_profitable || []).slice(0, 3);
      if (!top.length) return out("Your data has no cost or profit column, so I can't rank products by profit. Top sellers by revenue: " + (prod.best_sellers || []).slice(0, 3).map((x) => `${x.name} (${money(x.revenue, sym)})`).join(", "), "actual", ["products"]);
      return out(`Most profitable products (${period}):\n` + list(top.map((x) => `**${x.name}** — ${money(x.profit, sym)} profit, ${pct(x.margin_pct)} margin, ${pct(x.share_pct)} of revenue`)), "actual", ["products"], ["Which products have low margins?", "Which product should I promote?"]);
    }

    case "low_margin": {
      const low = (prod.low_margin || []).slice(0, 4);
      const loss = prod.loss_making || [];
      return out(
        `Overall gross margin is **${pct(fin.gross_margin_pct)}**` + (fin.net_margin_pct != null && fin.operating_expenses != null ? ` and net margin after overheads is **${pct(fin.net_margin_pct)}**` : "") + ".\n" +
        list([
          low.length && `Lowest-margin products: ${low.map((x) => `${x.name} (${pct(x.margin_pct)})`).join(", ")}`,
          loss.length && `Selling at a loss: ${loss.map((x) => x.name).join(", ")}`,
          exp.cost_ratio_pct != null && `Direct costs take ${pct(exp.cost_ratio_pct)} of revenue`,
          exp.biggest_cost_factor && `Biggest cost factor: ${exp.biggest_cost_factor.name} (${money(exp.biggest_cost_factor.cost, sym)})`,
        ]) + `\n\n**Fix:** raise prices modestly on volume drivers, renegotiate supplier costs, and cut discounting on low-margin lines.`,
        "actual", ["products", "financials", "expenses"], ["Where can I reduce expenses?"]);
    }

    case "promote": {
      const cands = (prod.table || []).filter((r) => ["Star", "Hidden gem"].includes(r.segment) && r.trend !== "declining").slice(0, 3);
      const pick = cands.length ? cands : (prod.best_sellers || []).slice(0, 3);
      return out(`Promote these (high margin and not losing demand):\n` + list(pick.map((x) => `**${x.name}** — ${x.reason}`)) +
        ((mk.cross_sell?.pairs || [])[0] ? `\n\nBundle idea: **${mk.cross_sell.pairs[0].a} + ${mk.cross_sell.pairs[0].b}** are bought together ${mk.cross_sell.pairs[0].lift}x more often than chance.` : ""),
        "actual", ["products", "marketing"], ["Which marketing channel works best?"]);
    }

    case "increase_sales": {
      const acts = actions.filter((a) => ["Sales", "Marketing", "Customers", "Pricing", "Products"].includes(a.area)).slice(0, 4);
      return out(`Based on your data, the highest-impact ways to grow sales:\n` + list(acts.map((a) => `**${a.title}** — ${a.why} *(${a.impact})*`)) +
        `\n\nImpact figures are estimates based on your historical numbers and the stated assumptions.`, "assumption", ["actions"], ["Which product should I promote?", "How do I retain customers?"]);
    }

    case "expenses": {
      if (!exp.available) return out(exp.reason || "No cost data found.", "info", ["expenses"]);
      const ops = (exp.opportunities || []).slice(0, 4);
      return out(
        `Costs: product/direct costs ${money(exp.total_cost, sym)} (${pct(exp.cost_ratio_pct)} of revenue)` + (exp.operating_expenses ? `, operating expenses ${money(exp.operating_expenses.total, sym)}` : "") + (exp.marketing_spend ? `, marketing ${money(exp.marketing_spend, sym)}` : "") + `.\n` +
        `${exp.trend_text}\n\nWhere to cut:\n` + list(ops.map((o) => `**${o.title}** — ${o.detail} *(≈ ${money(o.estimated_saving, sym)}, ${o.basis})*`)),
        "assumption", ["expenses"], ["What is my biggest cost factor?", "How is my break-even?"]);
    }

    case "risk": {
      if (!risks.length) return out("No significant risks were flagged by the rules on your current data.", "actual", ["risks"]);
      const top = risks.slice(0, 4);
      return out(`Your biggest risk is **${top[0].title}** (${top[0].level}). ${top[0].explanation} Evidence: ${top[0].evidence}.\n\n**Do this:** ${top[0].recommendation}` +
        (top.length > 1 ? `\n\nOther risks:\n` + list(top.slice(1).map((r) => `${r.title} (${r.level}) — ${r.evidence}`)) : ""), "actual", ["risks"], ["What should I do first?"]);
    }

    case "category": {
      const cats = sales.by_category || [];
      if (!cats.length) return out("Your data has no category column.", "info", ["sales"]);
      const withM = cats.filter((c) => c.margin_pct != null);
      const best = (withM.length ? withM : cats).slice().sort((a, b) => ((b.margin_pct || 0) * 0.6 + (b.growth_pct || 0) * 0.4) - ((a.margin_pct || 0) * 0.6 + (a.growth_pct || 0) * 0.4))[0];
      return out(`Focus on **${best.name}**: ${pct(best.share_pct)} of revenue` + (best.margin_pct != null ? `, ${pct(best.margin_pct)} margin` : "") + (best.growth_pct != null ? `, ${signed(best.growth_pct)} recent growth` : "") + `.\n\nAll categories:\n` +
        list(cats.map((c) => `${c.name}: ${money(c.revenue, sym)} (${pct(c.share_pct)})` + (c.margin_pct != null ? `, margin ${pct(c.margin_pct)}` : "") + (c.growth_pct != null ? `, ${signed(c.growth_pct)}` : ""))), "actual", ["sales"]);
    }

    case "inventory": {
      const inv = e.inventory || {};
      if (!inv.available) return out(inv.reason || "No product data for inventory analysis.", "info", ["inventory"]);
      const mv = Object.fromEntries((inv.movement_summary || []).map((m) => [m.movement, m.products]));
      return out(`${inv.mode_note}\n` + list([
        `Fast-moving: ${mv.fast || 0} · normal: ${mv.normal || 0} · slow: ${mv.slow || 0} · no recent sales: ${mv.dead || 0}`,
        (inv.stockout_risk || []).length && `Reorder now: ${inv.stockout_risk.map((x) => x.product).join(", ")}`,
        (inv.overstock || []).length && `Overstocked: ${inv.overstock.map((x) => x.product).join(", ")}`,
        (inv.clearance_candidates || []).length && `Clearance candidates: ${inv.clearance_candidates.slice(0, 4).map((x) => x.product).join(", ")}`,
        ...(inv.items || []).filter((x) => x.movement === "fast").slice(0, 3).map((x) => `${x.product}: keep ≈${x.recommended_stock} ${x.unit_basis} for the next 30 days (estimate)`),
      ]), "assumption", ["inventory"]);
    }

    case "roi": {
      const be = fin.break_even;
      return out(list([
        `Revenue ${money(fin.revenue, sym)}, gross profit ${money(fin.gross_profit, sym)} (${pct(fin.gross_margin_pct)})`,
        fin.net_profit != null && `Net profit ${money(fin.net_profit, sym)} (${pct(fin.net_margin_pct)}) — ${fin.explanations?.net_profit}`,
        fin.roi_pct != null && `ROI ${pct(fin.roi_pct)}: ${fin.explanations?.roi_pct}`,
        be && `Break-even needs ${money(be.break_even_monthly_revenue, sym)}/month; you average ${money(be.avg_monthly_revenue, sym)} → ${be.status === "above" ? "above" : "**below**"} break-even (margin of safety ${pct(be.margin_of_safety_pct, 0)})`,
      ]) + `\n\n**Best ROI levers:**\n` + list(actions.slice(0, 3).map((a) => `${a.title} — ${a.impact}`)), "actual", ["financials", "actions"]);
    }

    case "customers": {
      if (!cust.available) return out(cust.reason, "info", ["customers"]);
      const segs = (cust.segments || []).filter((x) => x.customers);
      return out(`You have **${cust.total_customers}** identified customers; **${pct(cust.repeat_rate_pct)}** bought more than once. Largest customer = ${pct(cust.top_customer_share_pct)} of revenue.\n\n` +
        list(segs.map((x) => `**${x.segment}** — ${x.customers} customers, ${money(x.revenue, sym)} (${pct(x.revenue_share_pct)}). ${x.action}`)), "actual", ["customers"]);
    }

    case "marketing": {
      if (!mk.available_channels) return out("Your data has no marketing channel column. Add 'Marketing Channel' and 'Marketing Spend' (or a Marketing sheet) to see channel ROI.", "info", ["marketing"]);
      return out(`Channel performance (${mk.roi_basis || "revenue"}):\n` +
        list((mk.channels || []).slice(0, 6).map((c) => `**${c.channel}** — revenue ${money(c.revenue, sym)}` + (c.spend ? `, spend ${money(c.spend, sym)}, ROAS ${Number(c.roas || 0).toFixed(1)}x` : ""))) +
        (mk.best_channel ? `\n\nBest: **${mk.best_channel.channel}**; weakest: **${mk.worst_channel.channel}**.` : "") +
        (mk.peak_months?.length ? ` Peak months historically: ${mk.peak_months.join(", ")}.` : ""), "actual", ["marketing"]);
    }

    case "region": {
      const regs = sales.by_region || [];
      if (!regs.length) return out("Your data has no region / location column.", "info", ["sales"]);
      return out(`Best region: **${regs[0].name}** with ${money(regs[0].revenue, sym)} (${pct(regs[0].share_pct)}).\n` +
        list(regs.slice(0, 8).map((r) => `${r.name}: ${money(r.revenue, sym)}` + (r.margin_pct != null ? ` · margin ${pct(r.margin_pct)}` : "") + (r.growth_pct != null ? ` · ${signed(r.growth_pct)}` : ""))), "actual", ["sales"]);
    }

    case "actions":
      return out(`Your prioritised plan:\n` + list(actions.slice(0, 5).map((a) => `**[${a.priority}] ${a.title}** — ${a.what} *(${a.impact})*`)), "assumption", ["actions"]);

    case "data_quality": {
      const dp = e.data_profile || {};
      return out(`Data quality: **${dp.quality_score}/100 (${dp.quality_grade})** — ${dp.rows_analyzed} of ${dp.rows_received} rows analysed.\n` + list((dp.issues || []).slice(0, 6).map((i) => i.message)), "actual", ["data_profile"]);
    }

    case "health":
    case "overview":
    default: {
      const h = e.health || {};
      return out(`**Business health: ${h.score ?? "—"}/100 (${h.grade ?? "—"})** for ${period}.\n` + list([
        `Revenue ${money(s.total_revenue, sym)}` + (s.gross_margin_pct != null ? ` · gross margin ${pct(s.gross_margin_pct)}` : "") + (s.revenue_growth_3m_pct != null ? ` · 3-month trend ${signed(s.revenue_growth_3m_pct)}` : ""),
        ...(h.strengths || []).slice(0, 2).map((x) => `Strength — ${x}`),
        ...(h.weaknesses || []).slice(0, 2).map((x) => `Weakness — ${x}`),
        actions[0] && `Top priority: **${actions[0].title}** (${actions[0].impact})`,
      ]), "actual", ["health", "summary"], SUGGESTIONS.slice(0, 4));
    }
  }
}

// ── Compact context for the LLM (keeps prompts small and factual) ────────────
export function buildContext(e, business) {
  if (!e) return { business: business?.businessName || null, note: "No analysed data yet." };
  const pick = (arr, n, keys) => (arr || []).slice(0, n).map((r) => Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])));
  return {
    business: business?.businessName, industry: business?.industry, currency: business?.currency,
    period: { start: e.summary?.period_start, end: e.summary?.period_end },
    summary: e.summary,
    health: { score: e.health?.score, grade: e.health?.grade, components: pick(e.health?.components, 12, ["label", "score", "detail"]) },
    risks: pick(e.risks?.items, 8, ["title", "level", "evidence", "recommendation"]),
    actions: pick(e.actions, 8, ["priority", "title", "why", "impact"]),
    products: pick(e.products?.table, 15, ["name", "revenue", "profit", "margin_pct", "share_pct", "growth_pct", "segment"]),
    categories: pick(e.sales?.by_category, 10, ["name", "revenue", "margin_pct", "growth_pct", "share_pct"]),
    regions: pick(e.sales?.by_region, 10, ["name", "revenue", "margin_pct", "growth_pct", "share_pct"]),
    monthly: pick(e.sales?.monthly, 36, ["label", "revenue", "profit", "partial"]),
    channels: pick(e.marketing?.channels, 8, ["channel", "revenue", "spend", "roas"]),
    expenses: { cost_ratio_pct: e.expenses?.cost_ratio_pct, trend: e.expenses?.trend_text, opportunities: pick(e.expenses?.opportunities, 5, ["title", "estimated_saving", "basis"]), operating: pick(e.expenses?.operating_expenses?.by_category, 8, ["name", "amount", "share_pct", "growth_pct"]) },
    financials: { gross_margin_pct: e.financials?.gross_margin_pct, net_profit: e.financials?.net_profit, net_margin_pct: e.financials?.net_margin_pct, roi_pct: e.financials?.roi_pct, break_even: e.financials?.break_even },
    customers: { total: e.customers?.total_customers, repeat_rate_pct: e.customers?.repeat_rate_pct, segments: pick(e.customers?.segments, 6, ["segment", "customers", "revenue_share_pct"]) },
    inventory: { mode: e.inventory?.mode, movement: e.inventory?.movement_summary, clearance: pick(e.inventory?.clearance_candidates, 5, ["product"]) },
    forecast: e.forecast?.revenue?.available ? { model: e.forecast.revenue.model_label, backtest_mape: e.forecast.revenue.backtest_mape, next: pick(e.forecast.revenue.forecast, 6, ["label", "value", "lower", "upper"]) } : { available: false, reason: e.forecast?.revenue?.reason },
  };
}

const SYSTEM_PROMPT = `You are Quantora's business data analyst and advisor for a small-business owner.
Answer ONLY from the JSON business context and the draft answer you are given; they come from the owner's own uploaded data.
- Never invent numbers, products, customers or market facts. If something is not in the context, say it isn't in their data and what data would answer it.
- Label predictions as predictions and assumption-based estimates as estimates; actual figures are "from your data".
- Use simple language for a non-technical owner, short paragraphs or bullets, and end with 1–3 concrete next steps when useful.
- Use the currency symbol given. Keep answers under 220 words unless asked for detail.`;

async function callClaude(question, history, context, draft) {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const messages = [
    ...history.slice(-6).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 2000) })),
    { role: "user", content: `Business context (JSON):\n${JSON.stringify(context)}\n\nDraft answer computed from the data:\n${draft}\n\nQuestion: ${question}` },
  ];
  // Merge consecutive same-role turns and ensure the first turn is from the user
  while (messages.length && messages[0].role !== "user") messages.shift();
  const response = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: SYSTEM_PROMPT,
    messages,
  });
  if (response.stop_reason === "refusal") return null;
  return response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim() || null;
}

async function callGroq(question, history, context, draft) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...history.slice(-6).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 2000) })),
        { role: "user", content: `Business context (JSON):\n${JSON.stringify(context)}\n\nDraft answer computed from the data:\n${draft}\n\nQuestion: ${question}` },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || null;
}

export function llmProvider() {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.GROQ_API_KEY) return "groq";
  return null;
}

/** Main entry: grounded answer, optionally refined by an LLM. */
export async function chat({ question, history = [], engine, business, currencySymbol = "₹" }) {
  const grounded = answerGrounded(question, engine, currencySymbol);
  const provider = llmProvider();
  if (!provider || !engine) return { ...grounded, mode: "grounded" };
  try {
    const ctx = buildContext(engine, business);
    const text = provider === "claude"
      ? await callClaude(question, history, ctx, grounded.answer)
      : await callGroq(question, history, ctx, grounded.answer);
    if (text) return { ...grounded, answer: text, mode: provider, groundedAnswer: grounded.answer };
  } catch (err) {
    console.warn(`[assistant] ${provider} unavailable, using grounded answer:`, err.message);
  }
  return { ...grounded, mode: "grounded" };
}

export const ASSISTANT_SUGGESTIONS = SUGGESTIONS;
