"""
Quantora advisor layer: health score, risk register, prioritised action plan
and plain-language automated insights. Everything here is derived from the
section outputs in analysis.py — no numbers are invented.
"""

from __future__ import annotations

import numpy as np

from .common import f, interp, money_fmt

LEVEL_RANK = {"high": 3, "medium": 2, "low": 1}


# ── Health score ──────────────────────────────────────────────────────────────

def health_score(s: dict, sales: dict, prod: dict, inv: dict, cust: dict, exp: dict, fin: dict,
                 mkt: dict, anomalies: dict | None) -> dict:
    comps = []

    def add(key, label, score, weight, detail, metric):
        if score is None:
            return
        score = float(np.clip(score, 0, 100))
        status = "strong" if score >= 70 else "fair" if score >= 45 else "weak"
        comps.append({"key": key, "label": label, "score": round(score), "weight": weight,
                      "status": status, "detail": detail, "metric": metric})

    g = sales.get("growth_3m_pct")
    if g is not None:
        add("growth", "Sales growth", interp(g, [-25, -10, 0, 10, 25], [0, 25, 50, 80, 100]), 15,
            f"Last 3 complete months are {g:+.1f}% vs the previous 3.", f"{g:+.1f}%")
    gm = fin.get("gross_margin_pct")
    nm = fin.get("net_margin_pct")
    if nm is not None and fin.get("operating_expenses") is not None:
        add("profitability", "Net profitability", interp(nm, [-30, -10, 0, 8, 20], [0, 10, 35, 70, 100]), 25,
            f"After product costs, marketing and operating expenses the business keeps {nm:.1f}% of revenue"
            + (" — it is currently losing money." if nm < 0 else "."), f"net {nm:.1f}%")
        be = fin.get("break_even") or {}
        if be.get("margin_of_safety_pct") is not None:
            ms = be["margin_of_safety_pct"]
            add("break_even", "Break-even cover", interp(ms, [-50, -10, 0, 15, 40], [0, 15, 35, 70, 100]), 10,
                f"Average monthly revenue is {abs(ms):.0f}% {'above' if ms >= 0 else 'below'} the break-even level.", f"safety {ms:.0f}%")
    elif gm is not None:
        add("profitability", "Profitability", interp(gm, [-10, 0, 10, 25, 40], [0, 20, 50, 80, 100]), 20,
            f"Gross margin is {gm:.1f}% — {'strong' if gm >= 25 else 'moderate' if gm >= 10 else 'thin'}.", f"{gm:.1f}%")
    monthly = [r["revenue"] for r in sales.get("monthly", []) if not r.get("partial") and r.get("revenue") is not None]
    if len(monthly) >= 4:
        arr = np.array(monthly[-12:], dtype=float)
        t = np.arange(len(arr))
        detr = arr - np.polyval(np.polyfit(t, arr, 1), t) + arr.mean()
        c = float(detr.std() / arr.mean()) if arr.mean() else None
        if c is not None:
            add("stability", "Revenue stability", interp(c, [0.05, 0.15, 0.3, 0.5], [100, 75, 45, 15]), 10,
                f"Monthly revenue swings about {c * 100:.0f}% around its trend.", f"{c * 100:.0f}% variation")
    if exp.get("available") and exp.get("cost_growth_pct") is not None and exp.get("revenue_growth_pct") is not None:
        gap = exp["cost_growth_pct"] - exp["revenue_growth_pct"]
        add("cost", "Cost control", interp(gap, [-10, 0, 5, 15, 30], [100, 75, 55, 25, 0]), 10,
            exp["trend_text"], f"cost {exp['cost_growth_pct']:+.1f}% vs revenue {exp['revenue_growth_pct']:+.1f}%")
    if prod.get("available"):
        top1 = prod.get("concentration_top1_pct") or 0
        bad = sum((r.get("share_pct") or 0) for r in prod["table"] if r["segment"] in ("Loss-maker", "Underperformer"))
        decl = sum((r.get("share_pct") or 0) for r in prod["table"] if r.get("trend") == "declining")
        sc = 100 - min(bad * 1.5, 45) - min(max(top1 - 35, 0) * 1.2, 30) - min(decl * 0.6, 25)
        add("products", "Product portfolio", sc, 10,
            f"{bad:.0f}% of revenue from loss-making/underperforming items; {decl:.0f}% from declining items; top item = {top1:.0f}% of sales.",
            f"top item {top1:.0f}%")
    if cust.get("available"):
        rr = cust.get("repeat_rate_pct") or 0
        conc = cust.get("top_customer_share_pct") or 0
        sc = interp(rr, [5, 20, 40, 60], [20, 50, 80, 100]) - min(max(conc - 10, 0) * 2, 30)
        add("customers", "Customer base", sc, 10,
            f"{rr:.0f}% of customers bought more than once; largest customer = {conc:.1f}% of revenue.", f"repeat {rr:.0f}%")
    if inv.get("available") and inv.get("items"):
        items = inv["items"]
        rev_tot = sum(x["revenue"] or 0 for x in items) or 1
        if inv["mode"] == "stock":
            bad = sum(x["revenue"] or 0 for x in items if x.get("status") in ("Stock-out risk", "Overstocked", "Overstock (no recent sales)")) / rev_tot * 100
            detail = f"{bad:.0f}% of revenue sits in items that are overstocked or at stock-out risk."
        else:
            bad = sum(x["revenue"] or 0 for x in items if x["movement"] in ("dead", "slow")) / rev_tot * 100
            detail = f"{bad:.0f}% of revenue comes from slow-moving or stalled items (velocity-based)."
        add("inventory", "Inventory health", 100 - bad * 1.5, 5, detail, f"{bad:.0f}% at-risk")
    lm, cmn = fin.get("loss_months"), fin.get("complete_months")
    if lm is not None and cmn:
        share = lm / cmn * 100
        anom = (anomalies or {}).get("anomaly_percentage") or 0
        add("risk", "Financial risk", interp(share, [0, 10, 25, 50], [100, 70, 40, 0]) - min(max(anom - 5, 0), 15), 10,
            f"{lm} of {cmn} months made a loss ({fin.get('loss_months_basis', 'gross profit')}); {anom:.1f}% of transactions were statistical anomalies.", f"{lm} loss months")
    if mkt.get("blended_roas") is not None:
        r = mkt["blended_roas"]
        add("efficiency", "Marketing efficiency", interp(r, [1, 3, 8, 20, 50], [0, 35, 60, 85, 100]), 10,
            f"Every 1 spent on paid marketing brings {r:.1f} in revenue.", f"ROAS {r:.1f}x")

    if not comps:
        return {"available": False, "reason": "Not enough data to score."}
    tw = sum(c["weight"] for c in comps)
    score = sum(c["score"] * c["weight"] for c in comps) / tw
    for c in comps:
        c["weight_pct"] = round(c["weight"] / tw * 100)
    if nm is not None and fin.get("operating_expenses") is not None and nm < 0:
        score = min(score, 49)   # a loss-making business can't be rated healthy
    grade = "Excellent" if score >= 80 else "Healthy" if score >= 65 else "Needs attention" if score >= 50 else "At risk"
    strengths = [c for c in sorted(comps, key=lambda c: -c["score"]) if c["score"] >= 70][:3]
    weaknesses = [c for c in sorted(comps, key=lambda c: c["score"]) if c["score"] < 55][:3]
    return {
        "available": True,
        "score": round(score),
        "grade": grade,
        "components": comps,
        "strengths": [f"{c['label']}: {c['detail']}" for c in strengths],
        "weaknesses": [f"{c['label']}: {c['detail']}" for c in weaknesses],
        "method": ("Weighted average of the component scores shown. Each component converts one measured metric into a 0–100 "
                   "score using fixed thresholds; components without data are left out and the weights re-balanced. "
                   "It is a transparent rule-based score, not a black-box model."),
    }


# ── Risk register ─────────────────────────────────────────────────────────────

def risk_register(s, sales, prod, inv, cust, exp, fin, mkt, anomalies, fc, sym="") -> dict:
    risks = []

    def add(rid, area, title, level, explanation, evidence, recommendation):
        risks.append({"id": rid, "area": area, "title": title, "level": level, "explanation": explanation,
                      "evidence": evidence, "recommendation": recommendation})

    g = sales.get("growth_3m_pct")
    monthly = [r for r in sales.get("monthly", []) if not r.get("partial")]
    if g is not None and g < -5:
        add("declining_sales", "Sales", "Declining sales", "high" if g < -15 else "medium",
            f"Revenue in the last 3 complete months fell {abs(g):.1f}% compared with the 3 months before.",
            f"3-month growth {g:+.1f}%",
            "Check which products/regions drove the drop (see Comparison), then run a targeted promotion on the affected lines.")
    streak = 0
    for r in reversed(monthly):
        if r.get("mom_growth_pct") is not None and r["mom_growth_pct"] < 0:
            streak += 1
        else:
            break
    if streak >= 3:
        add("decline_streak", "Sales", f"Sales fell {streak} months in a row", "high",
            "A sustained run of monthly declines usually signals a structural issue (pricing, competition, demand) rather than noise.",
            f"{streak} consecutive monthly declines", "Review pricing vs competitors and re-engage lapsed customers.")
    if fc and fc.get("available") and (fc.get("trend_pct") or 0) < -5:
        add("forecast_decline", "Sales", "Forecast points to lower sales", "medium",
            f"The {fc['model_label']} model projects the next 3 months {fc['trend_pct']:+.1f}% vs the last 3.",
            f"forecast trend {fc['trend_pct']:+.1f}% (backtest error {fc.get('backtest_mape')}%)",
            "Plan promotions and inventory for softer demand; revisit after next month's actuals.")
    if prod.get("available"):
        losers = prod.get("loss_making", [])
        if losers:
            loss = sum(-(r.get("profit") or 0) for r in losers)
            add("loss_products", "Products", f"{len(losers)} product(s) sell at a loss", "high",
                "These items cost more to supply than they earn.", f"combined loss {money_fmt(loss, sym)}: " + ", ".join(r["name"] for r in losers[:4]),
                "Raise prices, renegotiate supply costs, or discontinue them.")
        med = prod.get("median_margin_pct")
        low = [r for r in prod.get("low_margin", []) if (r.get("margin_pct") or 0) >= 0 and med is not None and (r.get("margin_pct") or 0) < med * 0.6]
        if low:
            add("low_margin", "Products", "Low-margin products", "medium",
                f"These items earn well below the median product margin of {med:.1f}%.",
                ", ".join(f"{r['name']} ({r['margin_pct']:.1f}%)" for r in low[:4]),
                "Increase price modestly, cut unit cost, or stop discounting these lines.")
        decl = [r for r in prod.get("declining", []) if r.get("abc_class") == "A"]
        if decl:
            add("declining_products", "Products", "Key products losing demand", "medium",
                "Top revenue products are selling less than before.", ", ".join(f"{r['name']} ({r['growth_pct']:+.0f}%)" for r in decl[:4]),
                "Refresh offers, check stock availability and competitor pricing for these items.")
        top1 = prod.get("concentration_top1_pct") or 0
        if top1 > 40:
            add("product_concentration", "Products", "Revenue depends on one product", "medium" if top1 < 60 else "high",
                "If demand for this product drops, total revenue drops sharply.", f"top product = {top1:.0f}% of revenue",
                "Grow complementary products and bundles to diversify.")
    if exp.get("available"):
        cr = exp.get("cost_ratio_pct")
        if cr is not None and cr > 85:
            add("high_costs", "Costs", "Costs consume most of revenue", "high" if cr > 95 else "medium",
                f"Direct costs take {cr:.1f}% of revenue, leaving little profit.", f"cost ratio {cr:.1f}%",
                "Renegotiate supplier prices and review pricing on the highest-cost categories.")
        cg, rg = exp.get("cost_growth_pct"), exp.get("revenue_growth_pct")
        if cg is not None and rg is not None and cg > rg + 5:
            add("cost_trend", "Costs", "Costs growing faster than sales", "medium", exp["trend_text"],
                f"cost {cg:+.1f}% vs revenue {rg:+.1f}%", "Audit recent cost increases line by line.")
        flagged = [r for r in exp.get("by_category", []) if r.get("flag") == "Costs exceed revenue"]
        if flagged:
            add("category_losses", "Costs", "Categories where costs exceed revenue", "high",
                "These categories lose money overall.", ", ".join(r["name"] for r in flagged[:4]), "Reprice or restructure these categories.")
    nm = fin.get("net_margin_pct")
    if nm is not None and nm < 0 and fin.get("operating_expenses") is not None:
        add("net_loss", "Finance", "Business is running at a net loss", "high",
            "Once operating expenses and marketing are included, costs exceed revenue.",
            f"net margin {nm:.1f}% · net result {money_fmt(fin.get('net_profit'), sym)}",
            "Cut the largest overheads and lift revenue/margin until monthly revenue clears break-even.")
    be = fin.get("break_even") or {}
    if be.get("status") == "below":
        add("below_break_even", "Finance", "Revenue below break-even", "high",
            "Average monthly revenue does not cover fixed costs at the current margin.",
            f"break-even {money_fmt(be['break_even_monthly_revenue'], sym)}/month vs actual {money_fmt(be['avg_monthly_revenue'], sym)}/month",
            "Close the gap by raising margin, increasing sales, or reducing fixed costs (see Action Plan).")
    elif be.get("margin_of_safety_pct") is not None and be["margin_of_safety_pct"] < 10:
        add("thin_safety", "Finance", "Thin margin of safety", "medium",
            "Revenue is only slightly above break-even; a small dip would create a loss.",
            f"margin of safety {be['margin_of_safety_pct']:.0f}%", "Build a cash buffer and reduce fixed costs where possible.")
    if fin.get("loss_months"):
        lm, n = fin["loss_months"], fin["complete_months"]
        add("loss_months", "Finance", "Loss-making months", "high" if lm / max(n, 1) > 0.25 else "medium",
            "Months where costs exceeded revenue put pressure on cash.", f"{lm} of {n} complete months", "Build a cash buffer and cut discretionary spend in weak months.")
    if len(monthly) >= 6:
        arr = np.array([r["revenue"] for r in monthly[-12:]], dtype=float)
        cv = arr.std() / arr.mean() if arr.mean() else 0
        if cv > 0.35:
            add("instability", "Finance", "Unstable monthly revenue", "medium",
                "Large month-to-month swings make planning, staffing and stock harder.", f"variation {cv * 100:.0f}%",
                "Smooth demand with subscriptions, pre-orders or off-peak promotions.")
    if cust.get("available"):
        top = cust.get("top_customer_share_pct") or 0
        top10 = cust.get("top10pct_share_pct") or 0
        if top > 15 or top10 > 60:
            add("customer_concentration", "Customers", "Customer concentration", "high" if top > 30 else "medium",
                "A small group of customers generates a large share of revenue — losing one would hurt.",
                f"largest customer {top:.1f}% · top 10% of customers {top10:.1f}%", "Diversify acquisition and secure key accounts with loyalty terms.")
        rr = cust.get("repeat_rate_pct")
        if rr is not None and rr < 20:
            add("low_retention", "Customers", "Few customers come back", "medium",
                f"Only {rr:.1f}% of customers have bought more than once.", f"repeat rate {rr:.1f}%",
                "Introduce a loyalty offer or follow-up message after the first purchase.")
        ac = cust.get("active_change_pct")
        if ac is not None and ac < -20:
            add("customer_dropoff", "Customers", "Drop in active customers", "high",
                "Noticeably fewer customers bought last month than the month before.", f"active customers {ac:+.1f}%",
                "Contact recent lapsed customers with a win-back offer.")
    if inv.get("available"):
        so = inv.get("stockout_risk", [])
        if so:
            add("stockout", "Inventory", "Stock-out risk", "high", "Some items will run out within the reorder lead time at current sales pace.",
                ", ".join(x["product"] for x in so[:4]), "Reorder these items now.")
        ov = inv.get("overstock", [])
        if ov:
            add("overstock", "Inventory", "Overstocked items", "medium", "Cash is tied up in stock that sells slowly.",
                ", ".join(x["product"] for x in ov[:4]), "Pause reorders and clear with bundles/discounts.")
        dead = [x for x in inv.get("items", []) if x["movement"] == "dead"]
        if dead:
            add("dead_stock", "Inventory", "Items with no recent sales", "medium" if len(dead) > 2 else "low",
                "These items haven't sold in over 60 days.", ", ".join(x["product"] for x in dead[:4]),
                "Clear remaining stock and consider delisting.")
    if mkt.get("worst_channel"):
        w = mkt["worst_channel"]
        key = "profit_roi_pct" if w.get("profit_roi_pct") is not None else "roi_pct"
        if (w.get(key) or 0) < 0:
            add("marketing_loss", "Marketing", f"'{w['channel']}' marketing loses money", "medium",
                "Spend on this channel is higher than the return it generates.", f"ROI {w[key]:.1f}% ({mkt.get('roi_basis')})",
                f"Cut or rework '{w['channel']}' and move budget to better channels.")
    if anomalies and (anomalies.get("anomaly_percentage") or 0) > 8:
        add("anomalies", "Data", "Many unusual transactions", "low",
            "Isolation Forest flagged an unusually high share of transactions as outliers.",
            f"{anomalies['anomaly_percentage']}% of records", "Review flagged records for errors, fraud or one-off bulk orders.")

    risks.sort(key=lambda r: -LEVEL_RANK[r["level"]])
    counts = {k: sum(1 for r in risks if r["level"] == k) for k in ("high", "medium", "low")}
    score = min(100, counts["high"] * 22 + counts["medium"] * 10 + counts["low"] * 4)
    level = "High" if score >= 55 else "Moderate" if score >= 25 else "Low"
    return {"items": risks, "counts": counts, "risk_score": score, "risk_level": level,
            "method": "Each rule checks one measured metric against a threshold. Risk score = 22 per high + 10 per medium + 4 per low risk (max 100)."}


# ── Action plan ───────────────────────────────────────────────────────────────

def action_plan(s, prod, inv, cust, exp, mkt, risks, fc, sym="", fin=None) -> list[dict]:
    acts = []
    fin = fin or {}
    span_m = max(1, round(((np.datetime64(s["period_end"]) - np.datetime64(s["period_start"])).astype(int) + 1) / 30.44))
    annual = lambda v: (v or 0) * 12 / span_m  # noqa: E731

    def add(area, title, what, why, how, impact_value, impact_text, urgency, effort, metrics, confidence="Medium"):
        acts.append({"area": area, "title": title, "what": what, "why": why, "how": how,
                     "impact_value": f(impact_value), "impact": impact_text, "urgency": urgency, "effort": effort,
                     "metrics": metrics, "confidence": confidence})

    be = fin.get("break_even") or {}
    if be.get("status") == "below":
        gap = (be["break_even_monthly_revenue"] or 0) - (be["avg_monthly_revenue"] or 0)
        fixed = be["monthly_fixed_costs"] or 0
        cmr = be["contribution_margin_ratio"] or 0
        cut_needed = gap * cmr
        add("Finance", "Close the break-even gap",
            f"Monthly revenue is {money_fmt(gap, sym)} short of break-even. Combine fixed-cost cuts with margin and sales growth.",
            f"Fixed costs of {money_fmt(fixed, sym)}/month need {money_fmt(be['break_even_monthly_revenue'], sym)} revenue at a {cmr * 100:.1f}% contribution margin; you average {money_fmt(be['avg_monthly_revenue'], sym)}.",
            [f"Cut fixed costs: every {money_fmt(10000, sym)}/month saved lowers break-even by {money_fmt(10000 / cmr if cmr else 0, sym)}.",
             "Review the largest overheads first (see Expenses tab).",
             "Raise contribution margin with price tests on volume drivers and fewer discounts.",
             f"Alternatively, fixed costs would need to fall by {money_fmt(cut_needed, sym)}/month to break even at today's sales."],
            cut_needed * 12, f"Reaching break-even removes ≈ {money_fmt(cut_needed * 12, sym)} a year of losses", 3, "High",
            [{"label": "Break-even revenue", "value": money_fmt(be["break_even_monthly_revenue"], sym)},
             {"label": "Actual avg revenue", "value": money_fmt(be["avg_monthly_revenue"], sym)},
             {"label": "Margin of safety", "value": f"{be['margin_of_safety_pct']:.0f}%"}], "High")
    if prod.get("available") and prod.get("has_margin"):
        for r in prod.get("loss_making", [])[:2]:
            loss = annual(-(r.get("profit") or 0))
            add("Products", f"Fix or drop loss-making '{r['name']}'",
                f"Raise the price of '{r['name']}' above its cost, cut its unit cost, or stop selling it.",
                f"It loses money on every sale (margin {r['margin_pct']:.1f}%).",
                ["Compare its price with 2–3 competitors.", "Ask the supplier for a lower price or cheaper alternative.",
                 "If neither works within a month, phase it out and point customers to a profitable substitute."],
                loss, f"≈ {money_fmt(loss, sym)} a year of losses removed", 3, "Low",
                [{"label": "Margin", "value": f"{r['margin_pct']:.1f}%"}, {"label": "Revenue", "value": money_fmt(r['revenue'], sym)}], "High")
        vols = [r for r in prod["table"] if r["segment"] == "Volume driver"][:2]
        for r in vols:
            gain_hi = annual(r["revenue"] * 0.05)
            gain_lo = annual(r["revenue"] * 0.05 * 0.5)
            add("Pricing", f"Raise '{r['name']}' price by ~5%",
                f"Test a 5% price increase on '{r['name']}'.",
                f"It is a top seller ({r['share_pct']:.1f}% of revenue) but its margin ({r['margin_pct']:.1f}%) is below the median.",
                ["Raise price 5% for 4 weeks.", "Track units sold weekly vs the prior 4 weeks.", "Keep the increase if volume falls less than 5%."],
                gain_lo, f"{money_fmt(gain_lo, sym)} – {money_fmt(gain_hi, sym)} extra profit a year (assumes volume drops 0–2.5%)", 2, "Low",
                [{"label": "Share of revenue", "value": f"{r['share_pct']:.1f}%"}, {"label": "Margin", "value": f"{r['margin_pct']:.1f}%"}])
        gems = [r for r in prod["table"] if r["segment"] in ("Hidden gem", "Star") and r.get("trend") != "declining"][:1]
        for r in gems:
            gain = annual((r.get("profit") or 0) * 0.15)
            add("Marketing", f"Promote high-margin '{r['name']}'",
                f"Give '{r['name']}' more visibility: featured placement, ads, staff recommendations.",
                f"It earns a {r['margin_pct']:.1f}% margin, so every extra sale adds more profit than average.",
                ["Feature it on your homepage / counter.", "Run a small ad campaign targeting past buyers.", "Pair it with a best-seller as a bundle."],
                gain, f"≈ {money_fmt(gain, sym)} extra profit a year if its sales grow 15%", 1, "Medium",
                [{"label": "Margin", "value": f"{r['margin_pct']:.1f}%"}, {"label": "Profit", "value": money_fmt(r.get('profit'), sym)}])
    if inv.get("available"):
        clear = inv.get("clearance_candidates") or [x for x in inv.get("items", []) if x["movement"] == "dead"]
        if clear:
            names = ", ".join(x["product"] for x in clear[:3])
            add("Inventory", "Clear slow-moving stock",
                f"Run a clearance (bundle or limited discount) on: {names}.",
                "These items barely sell, tying up cash and shelf space.",
                ["Bundle each with a fast-moving item.", "Offer a 10–20% limited-time discount.", "Lower reorder quantities going forward."],
                None, "Frees working capital and shelf space (amount depends on stock held)", 1, "Low",
                [{"label": "Items", "value": str(len(clear))}])
        so = inv.get("stockout_risk", [])
        if so:
            add("Inventory", "Reorder items at stock-out risk", f"Reorder now: {', '.join(x['product'] for x in so[:3])}.",
                "At current sales pace these will run out before new stock arrives.",
                ["Place purchase orders this week.", "Set reorder points at the recommended stock levels shown."],
                None, "Avoids lost sales on fast-moving items", 3, "Low", [{"label": "Items", "value": str(len(so))}], "High")
    if cust.get("available"):
        at = next((x for x in cust["segments"] if x["segment"] == "At risk"), None)
        if at and at["customers"]:
            gain = annual((at["revenue"] or 0) * 0.2)
            add("Customers", f"Win back {at['customers']} at-risk customers",
                "Send a personal win-back offer to customers who used to buy often but have gone quiet.",
                f"They generated {money_fmt(at['revenue'], sym)} historically but haven't bought in ~{at['avg_recency_days']} days.",
                ["Export the 'At risk' customer list.", "Send a time-limited offer by SMS/email/WhatsApp.", "Follow up once after a week."],
                gain, f"≈ {money_fmt(gain, sym)} a year if 1 in 5 return at their past spending level", 2, "Low",
                [{"label": "At-risk customers", "value": str(at["customers"])}])
        rr = cust.get("repeat_rate_pct")
        if rr is not None and rr < 35:
            add("Customers", "Start a simple loyalty programme", "Reward the second and fifth purchase.",
                f"Only {rr:.1f}% of customers come back; repeat buyers are cheaper to sell to than new ones.",
                ["Offer a discount on the next purchase at checkout.", "Collect phone/email to remind customers."],
                None, "Raises repeat rate; each +5 points lifts revenue without extra acquisition cost", 1, "Medium",
                [{"label": "Repeat rate", "value": f"{rr:.1f}%"}])
    if mkt.get("best_channel") and mkt.get("worst_channel") and mkt["best_channel"]["channel"] != mkt["worst_channel"]["channel"]:
        b, w = mkt["best_channel"], mkt["worst_channel"]
        shift = 0.3 * (w.get("spend") or 0)
        gain = annual(shift * ((b.get("roas") or 0) - (w.get("roas") or 0)))
        add("Marketing", f"Shift budget from '{w['channel']}' to '{b['channel']}'",
            f"Move about 30% of the '{w['channel']}' budget to '{b['channel']}'.",
            f"'{b['channel']}' returns {b.get('roas', 0):.1f}x revenue per unit spent vs {w.get('roas', 0):.1f}x for '{w['channel']}'.",
            ["Reallocate gradually over 4 weeks.", "Watch whether the better channel keeps its return as spend rises."],
            gain, f"≈ {money_fmt(gain, sym)} extra revenue a year (if returns hold)", 2, "Low",
            [{"label": f"{b['channel']} ROAS", "value": f"{b.get('roas', 0):.1f}x"}, {"label": f"{w['channel']} ROAS", "value": f"{w.get('roas', 0):.1f}x"}])
    cs = (mkt.get("cross_sell") or {}).get("pairs") or []
    if cs:
        p = cs[0]
        add("Sales", f"Bundle '{p['a']}' with '{p['b']}'",
            f"Offer '{p['a']}' + '{p['b']}' as a bundle and recommend one when the other is bought.",
            f"They were bought together {p['together']} times ({p['confidence_pct']}% of '{p['a']}' buyers), {p['lift']}x more often than chance.",
            ["Create a bundle at a small discount.", "Add a 'frequently bought together' prompt at checkout / counter."],
            None, "Higher average order value", 1, "Low", [{"label": "Lift", "value": f"{p['lift']}x"}])
    for o in (exp.get("opportunities") or [])[:2]:
        if o["title"].startswith("Move 30%"):
            continue
        add("Costs", o["title"], o["detail"], "Its cost ratio is above your business average.",
            ["Review the top suppliers for this category.", "Check wastage, returns and discounting.", "Adjust prices if costs can't be cut."],
            annual(o["estimated_saving"]), f"≈ {money_fmt(annual(o['estimated_saving']), sym)} a year ({o['basis']})", 2, "Medium", [])
    if mkt.get("peak_months"):
        add("Marketing", f"Prepare for peak months ({', '.join(mkt['peak_months'])})",
            "Stock up and schedule campaigns ahead of your historically strongest months.",
            "Your data shows a repeatable seasonal peak in these months.",
            ["Increase stock of top sellers 4–6 weeks before.", "Launch campaigns 2 weeks before the peak."],
            None, "Captures more of peak demand", 1, "Medium", [{"label": "Peak months", "value": ", ".join(mkt["peak_months"])}])
    for r in risks.get("items", []):
        if r["id"] in ("declining_sales", "decline_streak", "customer_dropoff", "high_costs") and not any(a["title"] == r["title"] for a in acts):
            add(r["area"], f"Address: {r['title']}", r["recommendation"], r["explanation"],
                ["Identify the main driver in the Comparison tab.", "Agree one corrective action and owner this week.", "Re-upload data next month to confirm."],
                None, "Stops further decline", 3, "Medium", [{"label": "Evidence", "value": r["evidence"]}])

    max_imp = max([a["impact_value"] or 0 for a in acts] + [1])
    for a in acts:
        a["priority_score"] = round(((a["impact_value"] or max_imp * 0.25) / max_imp) * 60 + a["urgency"] / 3 * 40)
    acts.sort(key=lambda a: -a["priority_score"])
    for k, a in enumerate(acts):
        a["rank"] = k + 1
        a["priority"] = "High" if k < 3 or a["urgency"] == 3 else "Medium" if k < 7 else "Low"
        del a["urgency"]
    return acts


# ── Automated insights ────────────────────────────────────────────────────────

def automated_insights(s, sales, prod, exp, comp, mkt, fc, sym="") -> list[dict]:
    out = []

    def q(question, answer, kind="actual", area="General"):
        out.append({"question": question, "answer": answer, "kind": kind, "area": area})

    if prod.get("available") and prod.get("most_profitable"):
        p = prod["most_profitable"][0]
        q("Which product generates the highest profit?",
          f"'{p['name']}' — {money_fmt(p['profit'], sym)} profit ({p['margin_pct']:.1f}% margin, {p['share_pct']:.1f}% of revenue).", area="Products")
    elif prod.get("available") and prod.get("best_sellers"):
        p = prod["best_sellers"][0]
        q("Which product sells the most?", f"'{p['name']}' — {money_fmt(p['revenue'], sym)} ({p['share_pct']:.1f}% of revenue). Add cost data to see profit.", area="Products")
    cats = sales.get("by_category") or []
    declining = [c for c in cats if (c.get("growth_pct") or 0) < -5]
    if cats:
        if declining:
            c = min(declining, key=lambda c: c["growth_pct"])
            q("Which category is declining?", f"'{c['name']}' is down {c['growth_pct']:+.1f}% (last 3 complete months vs prior 3).", area="Sales")
        else:
            q("Which category is declining?", "No category declined more than 5% over the last 3 complete months.", area="Sales")
        withm = [c for c in cats if c.get("margin_pct") is not None]
        if withm:
            best = max(withm, key=lambda c: (c["margin_pct"] or 0) * 0.6 + (c.get("growth_pct") or 0) * 0.4)
            q("Which category should be promoted?",
              f"'{best['name']}' — {best['margin_pct']:.1f}% margin" + (f" and {best['growth_pct']:+.1f}% recent growth" if best.get("growth_pct") is not None else "") + ".", area="Marketing")
    if exp.get("available"):
        q("Where are expenses increasing?", exp["trend_text"], area="Costs")
        b = exp.get("biggest_cost_factor")
        if b:
            q("What is the biggest cost factor?", f"'{b['name']}' — {money_fmt(b['cost'], sym)} ({b.get('cost_share_pct') or 0:.1f}% of all costs).", area="Costs")
    if prod.get("low_margin"):
        lm = ", ".join(f"{r['name']} ({r['margin_pct']:.1f}%)" for r in prod["low_margin"][:3])
        q("Which products have low margins?", lm + ".", area="Products")
    regs = sales.get("by_region") or []
    if regs:
        r = regs[0]
        q("Which region performs best?", f"'{r['name']}' — {money_fmt(r['revenue'], sym)} ({r['share_pct']:.1f}% of revenue)" + (f", {r['margin_pct']:.1f}% margin." if r.get("margin_pct") is not None else "."), area="Sales")
    if mkt.get("best_channel"):
        b = mkt["best_channel"]
        q("Which marketing channel works best?", f"'{b['channel']}' — {b.get('roas', 0):.1f}x return on spend.", area="Marketing")
    if fc and fc.get("available"):
        nx = fc["forecast"][0]
        q("What are predicted sales for next month?",
          f"About {money_fmt(nx['value'], sym)} for {nx['label']} (likely range {money_fmt(nx['lower'], sym)} – {money_fmt(nx['upper'], sym)}), using {fc['model_label']}; backtest error {fc.get('backtest_mape')}%.",
          kind="prediction", area="Forecast")
    tips = []
    if prod.get("loss_making"):
        tips.append(f"fix or drop {len(prod['loss_making'])} loss-making product(s)")
    vol = [r for r in prod.get("table", []) if r.get("segment") == "Volume driver"]
    if vol:
        tips.append(f"test a small price rise on '{vol[0]['name']}'")
    if exp.get("opportunities"):
        tips.append(exp["opportunities"][0]["title"].lower())
    if tips:
        q("What changes could improve profitability?", "Top levers from your data: " + "; ".join(tips) + ".", kind="assumption", area="Profit")
    out.extend({"question": None, "answer": t, "kind": "actual", "area": "Comparison"} for t in comp.get("insights", [])[:4])
    return out
