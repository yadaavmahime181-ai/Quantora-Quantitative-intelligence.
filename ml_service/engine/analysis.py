"""
Quantora analysis sections.

Each function takes the canonical DataFrame (see canonical.py) and returns a
JSON-safe dict. Sections degrade gracefully: when a required column is absent
they return {"available": False, "reason": ...} instead of guessing.
"""

from __future__ import annotations

import itertools
from collections import Counter

import numpy as np
import pandas as pd

from .canonical import FIELD_LABELS
from .common import (
    complete_months, cv, f, growth, has, i, identified_customers, interp, monthly_frame,
    order_key, pct, period_label, to_records, window_growth,
)

MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


# ── 1. Data profile & quality ─────────────────────────────────────────────────

def _infer_type(s: pd.Series) -> str:
    if pd.api.types.is_datetime64_any_dtype(s):
        return "date"
    if pd.api.types.is_bool_dtype(s):
        return "boolean"
    if pd.api.types.is_numeric_dtype(s):
        return "number"
    nn = s.dropna().astype(str)
    if nn.empty:
        return "empty"
    num = pd.to_numeric(nn.str.replace(r"[₹$€£,\s%]", "", regex=True), errors="coerce").notna().mean()
    if num > 0.9:
        return "number"
    if nn.str.match(r"^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}").mean() > 0.8:
        return "date"
    ratio = nn.nunique() / max(len(nn), 1)
    if ratio > 0.9 and len(nn) > 20:
        return "identifier"
    return "category" if nn.nunique() <= 50 or ratio < 0.2 else "text"


CAPABILITIES = [
    ("Sales & revenue trends", ["date", "sales"]),
    ("Profit & margin analysis", ["profit|cost"]),
    ("Product performance", ["product"]),
    ("Category analysis", ["category"]),
    ("Regional analysis", ["region"]),
    ("Customer analytics & segmentation", ["customer"]),
    ("Order-level metrics (AOV, basket analysis)", ["order_id"]),
    ("Unit-based demand & inventory velocity", ["quantity"]),
    ("Stock level optimisation (overstock / stock-out)", ["stock_quantity"]),
    ("Marketing ROI by channel", ["marketing_channel", "marketing_spend"]),
    ("Staff productivity", ["employee_count"]),
]


def data_profile(raw: pd.DataFrame, df: pd.DataFrame, info: dict) -> dict:
    mapping = info["mapping"]
    reverse = {v: k for k, v in mapping.items()}
    columns = []
    for col in raw.columns:
        s = raw[col]
        miss = int(s.isna().sum() + (s.astype(str).str.strip() == "").sum()) if s.dtype == object else int(s.isna().sum())
        canon = reverse.get(col)
        columns.append({
            "name": str(col),
            "type": _infer_type(s),
            "mapped_to": FIELD_LABELS.get(canon) if canon else None,
            "missing": miss,
            "missing_pct": pct(miss, len(raw)),
            "unique": int(s.nunique(dropna=True)),
            "sample": [str(x)[:40] for x in s.dropna().head(3).tolist()],
        })

    # Outliers on line-level sales (IQR rule) — flagged, never removed
    q1, q3 = df["sales"].quantile([0.25, 0.75])
    iqr = q3 - q1
    out_mask = (df["sales"] < q1 - 3 * iqr) | (df["sales"] > q3 + 3 * iqr) if iqr > 0 else pd.Series(False, index=df.index)
    negatives = int((df["sales"] < 0).sum())

    rows_in = info["rows_received"]
    issues = []
    score = 100.0
    key_missing = []
    for canon in ("customer", "product", "category", "cost", "quantity"):
        if canon in df.columns:
            m = float(df[canon].isna().mean() * 100)
            if m > 0:
                key_missing.append((canon, m))
                score -= min(m * 0.3, 8)
                if m >= 5:
                    issues.append({"level": "warning", "message": f"{FIELD_LABELS[canon]} is blank in {m:.1f}% of rows — those rows are excluded from {FIELD_LABELS[canon].lower()}-level analysis."})
    drop_pct = (rows_in - info["rows_analyzed"]) / max(rows_in, 1) * 100
    if info["invalid_dates"]:
        issues.append({"level": "warning", "message": f"{info['invalid_dates']} row(s) had a missing or unreadable date and were excluded."})
    if info["missing_sales"]:
        issues.append({"level": "warning", "message": f"{info['missing_sales']} row(s) had no sales amount and were excluded."})
    if info["duplicates_removed"]:
        issues.append({"level": "info", "message": f"{info['duplicates_removed']} exact duplicate row(s) were removed."})
    if negatives:
        issues.append({"level": "info", "message": f"{negatives} row(s) have negative sales (likely refunds/returns) — kept and netted against revenue."})
    if int(out_mask.sum()):
        issues.append({"level": "info", "message": f"{int(out_mask.sum())} unusually large or small transaction(s) detected. They are kept, but review them for data-entry errors."})
    if info.get("future_dated_rows"):
        issues.append({"level": "warning", "message": f"{info['future_dated_rows']} row(s) are dated in the future — check your date column."})
    for d in info.get("derived", []):
        issues.append({"level": "info", "message": d})
    score -= min(drop_pct * 1.5, 30)
    score -= min(info["duplicates_removed"] / max(rows_in, 1) * 100, 10)
    score -= min(out_mask.mean() * 100, 5)
    score = max(0.0, min(100.0, score))

    present = set(df.columns)
    caps = []
    for name, needs in CAPABILITIES:
        ok = all(any(alt in present and df[alt].notna().any() for alt in need.split("|")) for need in needs)
        caps.append({
            "feature": name,
            "available": bool(ok),
            "needs": [" or ".join(FIELD_LABELS.get(a, a) for a in n.split("|")) for n in needs],
        })

    m = monthly_frame(df)
    return {
        "rows_received": rows_in,
        "rows_analyzed": info["rows_analyzed"],
        "rows_dropped": info["rows_dropped"],
        "columns_total": int(raw.shape[1]),
        "columns": columns,
        "mapped_fields": {FIELD_LABELS.get(k, k): v for k, v in mapping.items()},
        "unmapped_columns": info["unmapped_columns"],
        "derived_fields": info.get("derived", []),
        "duplicates_removed": info["duplicates_removed"],
        "invalid_dates": info["invalid_dates"],
        "missing_sales": info["missing_sales"],
        "negative_sales_rows": negatives,
        "outlier_rows": int(out_mask.sum()),
        "date_range": {
            "start": str(df["date"].min().date()),
            "end": str(df["date"].max().date()),
            "months": int(len(m)),
            "complete_months": int((~m["partial"]).sum()),
            "partial_months": [period_label(p) for p in m.index[m["partial"]]],
        },
        "quality_score": round(score),
        "quality_grade": "Excellent" if score >= 90 else "Good" if score >= 75 else "Fair" if score >= 60 else "Poor",
        "issues": issues,
        "capabilities": caps,
    }


# ── 2. Headline summary ───────────────────────────────────────────────────────

def _opex_total(extras):
    ex = (extras or {}).get("expenses")
    return float(ex["amount"].sum()) if ex is not None and len(ex) else None


def _campaign_spend(extras):
    mk = (extras or {}).get("marketing")
    return float(mk["spend"].sum()) if mk is not None and len(mk) else None


def summary(df: pd.DataFrame, extras=None) -> dict:
    m = monthly_frame(df)
    cm = complete_months(m)
    rev = float(df["sales"].sum())
    cost = float(df["cost"].sum()) if has(df, "cost") else None
    profit = float(df["profit"].sum()) if has(df, "profit") else None
    mkt = float(df["marketing_spend"].sum()) if has(df, "marketing_spend") else _campaign_spend(extras)
    opex = _opex_total(extras)
    orders = int(order_key(df).nunique())
    cust = identified_customers(df)
    last_full = cm["revenue"] if len(cm) else m["revenue"]
    return {
        "total_revenue": f(rev),
        "total_cost": f(cost),
        "gross_profit": f(profit),
        "gross_margin_pct": pct(profit, rev),
        "marketing_spend": f(mkt),
        "operating_expenses": f(opex),
        "net_profit": f(profit - (mkt or 0) - (opex or 0)) if profit is not None else None,
        "net_margin_pct": pct(profit - (mkt or 0) - (opex or 0), rev) if profit is not None else None,
        "net_profit_basis": (
            "gross profit − marketing − operating expenses" if opex is not None else
            "gross profit − marketing spend (no overhead data in file)" if mkt is not None else
            "gross profit (no overhead data in file)"),
        "total_quantity": f(df["quantity"].sum(), 0) if has(df, "quantity") else None,
        "orders": orders,
        "order_basis": "order id" if has(df, "order_id", 0.5) else "transaction rows",
        "customers": int(cust.nunique()) if len(cust) else None,
        "avg_order_value": f(rev / orders) if orders else None,
        "products": int(df["product"].nunique()) if has(df, "product") else None,
        "categories": int(df["category"].nunique()) if has(df, "category") else None,
        "regions": int(df["region"].nunique()) if has(df, "region") else None,
        "avg_monthly_revenue": f(last_full.mean()) if len(last_full) else None,
        "revenue_growth_3m_pct": window_growth(last_full, 3),
        "mom_growth_pct": growth(last_full.iloc[-1], last_full.iloc[-2]) if len(last_full) >= 2 else None,
        "yoy_growth_pct": growth(last_full.iloc[-1], last_full.iloc[-13]) if len(last_full) >= 13 else None,
        "last_complete_month": period_label(cm.index[-1]) if len(cm) else None,
        "period_start": str(df["date"].min().date()),
        "period_end": str(df["date"].max().date()),
    }


# ── 3. Sales performance ──────────────────────────────────────────────────────

def _group_table(df: pd.DataFrame, col: str, top: int | None = None) -> list[dict]:
    if not has(df, col):
        return []
    d = df.dropna(subset=[col]).copy()
    d["_ok"] = order_key(d)
    agg = {"revenue": ("sales", "sum"), "orders": ("_ok", "nunique")}
    if "profit" in d.columns:
        agg["profit"] = ("profit", "sum")
    if "cost" in d.columns:
        agg["cost"] = ("cost", "sum")
    if "quantity" in d.columns:
        agg["quantity"] = ("quantity", "sum")
    g = d.groupby(col).agg(**agg).sort_values("revenue", ascending=False)
    total = g["revenue"].sum()
    g["share_pct"] = g["revenue"] / total * 100 if total else np.nan
    if "profit" in g.columns:
        g["margin_pct"] = np.where(g["revenue"] != 0, g["profit"] / g["revenue"] * 100, np.nan)

    # growth: last 3 complete months vs previous 3
    m_end = df["date"].max()
    partial = m_end.day / m_end.days_in_month < 0.8
    last_m = m_end.to_period("M") - (1 if partial else 0)
    d["_m"] = d["date"].dt.to_period("M")
    recent = d[(d["_m"] > last_m - 3) & (d["_m"] <= last_m)].groupby(col)["sales"].sum()
    prior = d[(d["_m"] > last_m - 6) & (d["_m"] <= last_m - 3)].groupby(col)["sales"].sum()
    g["growth_pct"] = [growth(recent.get(k), prior.get(k)) for k in g.index]
    g = g.reset_index().rename(columns={col: "name"})
    g["name"] = g["name"].astype(str)
    if top:
        g = g.head(top)
    return to_records(g)


def sales_performance(df: pd.DataFrame) -> dict:
    m = monthly_frame(df)
    cm = complete_months(m)
    monthly = []
    for p, r in m.iterrows():
        monthly.append({
            "period": str(p), "label": period_label(p), "revenue": f(r["revenue"]),
            "cost": f(r.get("cost")) if "cost" in m else None,
            "profit": f(r.get("profit")) if "profit" in m else None,
            "margin_pct": f(r.get("margin_pct"), 1) if "margin_pct" in m else None,
            "orders": i(r["orders"]), "quantity": f(r.get("quantity"), 0) if "quantity" in m else None,
            "customers": i(r.get("customers")) if "customers" in m else None,
            "marketing_spend": f(r.get("marketing_spend")) if "marketing_spend" in m else None,
            "partial": bool(r["partial"]),
            "mom_growth_pct": None,
        })
    prev = None
    for row in monthly:
        if prev is not None and not row["partial"] and not prev["partial"]:
            row["mom_growth_pct"] = growth(row["revenue"], prev["revenue"])
        prev = row

    q = cm.copy()
    q["_q"] = q.index.asfreq("Q") if len(q) else q.index
    quarterly = []
    if len(q):
        qa = q.groupby("_q").agg(revenue=("revenue", "sum"), months=("revenue", "size"),
                                 **({"profit": ("profit", "sum")} if "profit" in q else {}))
        prevq = None
        for p, r in qa.iterrows():
            row = {"period": str(p), "label": f"Q{p.quarter} {p.year}", "revenue": f(r["revenue"]),
                   "profit": f(r.get("profit")) if "profit" in qa else None, "complete": int(r["months"]) == 3,
                   "qoq_growth_pct": growth(r["revenue"], prevq) if prevq is not None and int(r["months"]) == 3 else None}
            quarterly.append(row)
            prevq = r["revenue"] if int(r["months"]) == 3 else None

    best = cm["revenue"].idxmax() if len(cm) else None
    worst = cm["revenue"].idxmin() if len(cm) else None
    g3 = window_growth(cm["revenue"], 3) if len(cm) else None
    if g3 is None:
        trend_text = "Not enough complete months to judge the trend yet."
    elif g3 > 5:
        trend_text = f"Sales are growing — the last 3 complete months are {g3:+.1f}% vs the 3 months before."
    elif g3 < -5:
        trend_text = f"Sales are declining — the last 3 complete months are {g3:+.1f}% vs the 3 months before."
    else:
        trend_text = f"Sales are broadly flat ({g3:+.1f}% over the last 3 complete months vs the prior 3)."

    wd = df.groupby(df["date"].dt.dayofweek)["sales"].agg(["sum", "count"])
    days = df["date"].dt.normalize().groupby(df["date"].dt.dayofweek).nunique()
    weekday = [{"day": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][k], "revenue": f(wd.loc[k, "sum"]),
                "avg_per_day": f(wd.loc[k, "sum"] / days.loc[k]) if days.get(k) else None}
               for k in wd.index]

    top_customers = []
    cust = identified_customers(df)
    if len(cust):
        cdf = df.loc[cust.index]
        tc = cdf.groupby("customer").agg(revenue=("sales", "sum"), transactions=("sales", "size"),
                                         last_purchase=("date", "max")).sort_values("revenue", ascending=False)
        total = df["sales"].sum()
        tc["share_pct"] = tc["revenue"] / total * 100
        tc["last_purchase"] = tc["last_purchase"].dt.strftime("%Y-%m-%d")
        top_customers = to_records(tc.head(15).reset_index().rename(columns={"customer": "name"}))

    return {
        "monthly": monthly,
        "quarterly": quarterly,
        "trend_text": trend_text,
        "growth_3m_pct": g3,
        "best_month": {"label": period_label(best), "revenue": f(cm.loc[best, "revenue"])} if best is not None else None,
        "worst_month": {"label": period_label(worst), "revenue": f(cm.loc[worst, "revenue"])} if worst is not None else None,
        "by_category": _group_table(df, "category"),
        "by_sub_category": _group_table(df, "sub_category", 20),
        "by_region": _group_table(df, "region", 25),
        "by_channel": _group_table(df, "marketing_channel"),
        "by_order_type": _group_table(df, "order_type"),
        "by_payment": _group_table(df, "payment_method"),
        "top_customers": top_customers,
        "weekday": weekday,
    }


# ── 4. Products ───────────────────────────────────────────────────────────────

def product_performance(df: pd.DataFrame) -> dict:
    if not has(df, "product"):
        return {"available": False, "reason": "No product / item column found in the data."}
    rows = _group_table(df, "product")
    if "category" in df.columns:
        cat = df.dropna(subset=["product"]).groupby("product")["category"].agg(lambda s: s.mode().iloc[0] if not s.mode().empty else None)
    else:
        cat = {}
    has_margin = "margin_pct" in (rows[0] if rows else {})
    rev_sorted = sorted(rows, key=lambda r: -(r["revenue"] or 0))
    total = sum(r["revenue"] or 0 for r in rows) or 1
    cum = 0.0
    margins = [r["margin_pct"] for r in rows if r.get("margin_pct") is not None]
    med_margin = float(np.median(margins)) if margins else None
    for r in rev_sorted:
        cum += (r["revenue"] or 0) / total * 100
        r["abc_class"] = "A" if cum <= 80 or r is rev_sorted[0] else "B" if cum <= 95 else "C"
        r["category"] = str(cat.get(r["name"])) if hasattr(cat, "get") and cat.get(r["name"]) is not None else None
        g = r.get("growth_pct")
        r["trend"] = None if g is None else "growing" if g > 10 else "declining" if g < -10 else "stable"
        high_rev = r["abc_class"] == "A"
        m = r.get("margin_pct")
        if has_margin and m is not None and m < 0:
            seg, action, why = "Loss-maker", "Fix or discontinue", f"Sells below cost (margin {m:.1f}%). Every sale loses money."
        elif has_margin and m is not None and med_margin is not None:
            high_m = m >= med_margin
            if high_rev and high_m:
                seg, action, why = "Star", "Promote & protect", f"Top revenue driver with above-median margin ({m:.1f}%)."
            elif high_rev:
                seg, action, why = "Volume driver", "Reprice or cut unit cost", f"Sells a lot but margin ({m:.1f}%) is below the median {med_margin:.1f}%."
            elif high_m:
                seg, action, why = "Hidden gem", "Grow with marketing", f"Healthy margin ({m:.1f}%) but small share of sales — room to scale."
            else:
                seg, action, why = "Underperformer", "Bundle, reposition or retire", f"Low sales and below-median margin ({m:.1f}%)."
        else:
            seg = "Core" if high_rev else "Long tail"
            action = "Prioritise stock & visibility" if high_rev else "Review range"
            why = "Ranked by revenue (no cost/profit data to judge margin)."
        if r["trend"] == "declining" and seg in ("Star", "Volume driver", "Core"):
            why += f" Demand is falling ({g:+.1f}% recent vs prior 3 months)."
        r.update({"segment": seg, "action": action, "reason": why})

    def pick(key, reverse=True, n=5, cond=lambda r: True):
        c = [r for r in rows if r.get(key) is not None and cond(r)]
        return sorted(c, key=lambda r: r[key], reverse=reverse)[:n]

    segments = Counter(r["segment"] for r in rows)
    return {
        "available": True,
        "has_margin": has_margin,
        "median_margin_pct": f(med_margin, 1),
        "table": rev_sorted,
        "best_sellers": pick("revenue"),
        "most_profitable": pick("profit") if has_margin else [],
        "low_margin": pick("margin_pct", reverse=False, cond=lambda r: (r["revenue"] or 0) > 0) if has_margin else [],
        "loss_making": [r for r in rows if has_margin and (r.get("profit") or 0) < 0],
        "declining": pick("growth_pct", reverse=False, cond=lambda r: (r["growth_pct"] or 0) < -10),
        "growing": pick("growth_pct", cond=lambda r: (r["growth_pct"] or 0) > 10),
        "segments": [{"segment": k, "count": v} for k, v in segments.most_common()],
        "concentration_top1_pct": f(rev_sorted[0]["share_pct"], 1) if rev_sorted else None,
        "concentration_top3_pct": f(sum(r["share_pct"] or 0 for r in rev_sorted[:3]), 1) if rev_sorted else None,
    }


# ── 5. Inventory ──────────────────────────────────────────────────────────────

def inventory(df: pd.DataFrame, lead_time_days: int = 7) -> dict:
    if not has(df, "product"):
        return {"available": False, "reason": "Inventory analysis needs a product / item column."}
    end = df["date"].max()
    span_days = max((end - df["date"].min()).days + 1, 1)
    unit_col = "quantity" if has(df, "quantity", 0.5) else None
    d = df.dropna(subset=["product"]).copy()
    d["_u"] = d[unit_col] if unit_col else 1.0
    win = min(90, span_days)
    recent = d[d["date"] > end - pd.Timedelta(days=win)]
    prev = d[(d["date"] <= end - pd.Timedelta(days=win)) & (d["date"] > end - pd.Timedelta(days=2 * win))]

    g = d.groupby("product").agg(units=("_u", "sum"), revenue=("sales", "sum"), last_sale=("date", "max"),
                                 first_sale=("date", "min"))
    r_units = recent.groupby("product")["_u"].sum()
    p_units = prev.groupby("product")["_u"].sum()
    weekly = recent.assign(_w=recent["date"].dt.to_period("W")).groupby(["product", "_w"])["_u"].sum()

    stock = None
    if has(df, "stock_quantity", 0.2):
        stock = d.dropna(subset=["stock_quantity"]).sort_values("date").groupby("product")["stock_quantity"].last()

    total_rev = g["revenue"].sum() or 1
    g = g.sort_values("revenue", ascending=False)
    g["cum"] = g["revenue"].cumsum() / total_rev * 100
    items = []
    velocities = []
    for prod, r in g.iterrows():
        vel = float(r_units.get(prod, 0.0)) / win
        velocities.append(vel)
    q25, q75 = (np.percentile(velocities, 25), np.percentile(velocities, 75)) if velocities else (0, 0)

    for (prod, r), vel in zip(g.iterrows(), velocities):
        days_since = int((end - r["last_sale"]).days)
        pv = float(p_units.get(prod, 0.0)) / win if len(prev) else None
        trend = None if not pv else (vel - pv) / pv
        if span_days >= 90 and days_since > 60:
            movement = "dead"
        elif vel >= q75 and vel > 0:
            movement = "fast"
        elif vel <= q25:
            movement = "slow"
        else:
            movement = "normal"
        abc = "A" if r["cum"] <= 80 or prod == g.index[0] else "B" if r["cum"] <= 95 else "C"
        trend_adj = float(np.clip(trend, -0.5, 0.5)) if trend is not None else 0.0
        next30 = vel * 30 * (1 + trend_adj)
        wk = weekly.xs(prod, level=0) if prod in weekly.index.get_level_values(0) else pd.Series(dtype=float)
        sd_week = float(wk.std()) if len(wk) > 1 else 0.0
        safety = 1.65 * sd_week * np.sqrt(lead_time_days / 7)
        rec_stock = next30 + safety
        item = {
            "product": str(prod), "abc_class": abc, "movement": movement,
            "units_sold": f(r["units"], 0), "revenue": f(r["revenue"]),
            "daily_velocity": f(vel, 2), "velocity_change_pct": f(trend * 100, 1) if trend is not None else None,
            "days_since_last_sale": days_since, "last_sale": str(r["last_sale"].date()),
            "next_30d_demand": f(next30, 0), "safety_stock": f(safety, 0), "recommended_stock": f(rec_stock, 0),
            "unit_basis": "units" if unit_col else "transactions",
        }
        if stock is not None and prod in stock.index:
            s = float(stock[prod])
            cover = s / vel if vel > 0 else None
            item["stock_on_hand"] = f(s, 0)
            item["days_of_cover"] = f(cover, 0) if cover is not None else None
            if vel == 0 and s > 0:
                item["status"] = "Overstock (no recent sales)"
            elif cover is not None and cover > 90:
                item["status"] = "Overstocked"
            elif cover is not None and cover < lead_time_days * 2:
                item["status"] = "Stock-out risk"
            else:
                item["status"] = "Healthy"
        else:
            item["status"] = {"dead": "No recent sales", "slow": "Slow-moving", "fast": "Fast-moving", "normal": "Normal"}[movement]
        if item["status"] in ("Stock-out risk",):
            item["recommendation"] = f"Reorder now — about {item['days_of_cover']} days of stock left at current sales pace."
        elif item["status"].startswith("Overstock"):
            item["recommendation"] = "Pause reorders and clear excess with a bundle or limited-time discount."
        elif movement == "dead":
            item["recommendation"] = f"No sale in {days_since} days — clear remaining stock and consider delisting."
        elif movement == "slow":
            item["recommendation"] = "Reduce reorder quantity; bundle with a fast-mover or run a targeted promotion."
        elif movement == "fast":
            item["recommendation"] = f"Keep ~{item['recommended_stock']} {item['unit_basis']} on hand for the next 30 days to avoid stock-outs."
        else:
            item["recommendation"] = "Maintain current stocking levels."
        items.append(item)

    abc = Counter(x["abc_class"] for x in items)
    mov = Counter(x["movement"] for x in items)
    turnover = None
    if stock is not None and len(stock):
        annual_units = sum(float(x["units_sold"] or 0) for x in items) * 365 / span_days
        avg_stock = float(stock.sum())
        turnover = f(annual_units / avg_stock, 2) if avg_stock > 0 else None
    return {
        "available": True,
        "mode": "stock" if stock is not None else "velocity",
        "mode_note": (
            "Stock levels found in your data — showing days of cover, overstock and stock-out risk."
            if stock is not None else
            "No stock-on-hand column in your data, so inventory signals are inferred from sales velocity. "
            "Add a 'Stock' column to unlock overstock / stock-out detection."
        ),
        "window_days": win,
        "lead_time_days": lead_time_days,
        "items": items,
        "abc_summary": [{"class": k, "products": abc.get(k, 0)} for k in ("A", "B", "C")],
        "movement_summary": [{"movement": k, "products": mov.get(k, 0)} for k in ("fast", "normal", "slow", "dead")],
        "clearance_candidates": [x for x in items if x["movement"] in ("dead", "slow") and x["abc_class"] == "C"][:10],
        "stockout_risk": [x for x in items if x.get("status") == "Stock-out risk"][:10],
        "overstock": [x for x in items if str(x.get("status", "")).startswith("Overstock")][:10],
        "inventory_turnover": turnover,
    }


# ── 6. Marketing ──────────────────────────────────────────────────────────────

def _cross_sell(df: pd.DataFrame, max_pairs=8) -> dict:
    if not has(df, "product"):
        return {"basis": None, "pairs": []}
    basis = None
    baskets = None
    if has(df, "order_id", 0.5):
        b = df.dropna(subset=["order_id", "product"]).groupby("order_id")["product"].agg(lambda s: frozenset(s))
        b = b[b.map(len) >= 2]
        if len(b) >= 20:
            baskets, basis = b, "orders"
    if baskets is None and has(df, "customer", 0.5):
        cust = identified_customers(df)
        cdf = df.loc[cust.index].dropna(subset=["product"])
        b = cdf.groupby("customer")["product"].agg(lambda s: frozenset(s))
        b = b[b.map(len) >= 2]
        if len(b) >= 20:
            baskets, basis = b, "customers"
    if baskets is None:
        return {"basis": None, "pairs": []}
    n_all = len(baskets)
    item_count = Counter(itertools.chain.from_iterable(baskets))
    pair_count = Counter()
    for items in baskets:
        if len(items) > 30:
            continue
        for a, b2 in itertools.combinations(sorted(items), 2):
            pair_count[(a, b2)] += 1
    pairs = []
    for (a, b2), c in pair_count.most_common(200):
        if c < 3:
            continue
        sup_a, sup_b = item_count[a] / n_all, item_count[b2] / n_all
        lift = (c / n_all) / (sup_a * sup_b) if sup_a and sup_b else None
        conf = c / item_count[a]
        pairs.append({"a": str(a), "b": str(b2), "together": int(c), "confidence_pct": f(conf * 100, 1), "lift": f(lift, 2)})
    pairs.sort(key=lambda p: ((p["lift"] or 0) > 1, p["together"] * (p["lift"] or 0)), reverse=True)
    return {"basis": basis, "baskets": n_all, "pairs": pairs[:max_pairs]}


def _campaign_channels(mk: pd.DataFrame) -> dict:
    agg = {"spend": ("spend", "sum")}
    for c in ("revenue_attributed", "conversions", "clicks", "impressions"):
        if c in mk:
            agg[c] = (c, "sum")
    g = mk.groupby("channel").agg(**agg).sort_values("spend", ascending=False)
    if "revenue_attributed" in g:
        g["revenue"] = g["revenue_attributed"]
        g["roas"] = np.where(g["spend"] > 0, g["revenue"] / g["spend"], np.nan)
        g["roi_pct"] = np.where(g["spend"] > 0, (g["revenue"] - g["spend"]) / g["spend"] * 100, np.nan)
    if "conversions" in g:
        g["orders"] = g["conversions"]
        g["cac"] = np.where(g["conversions"] > 0, g["spend"] / g["conversions"], np.nan)
    if "clicks" in g and "impressions" in g:
        g["ctr_pct"] = np.where(g["impressions"] > 0, g["clicks"] / g["impressions"] * 100, np.nan)
    tot = g["spend"].sum()
    g["share_pct"] = g["spend"] / tot * 100 if tot else np.nan
    rows = to_records(g.reset_index())
    out = {"available_channels": True, "channels": rows, "has_spend": True, "source": "campaign sheet",
           "total_spend": f(tot)}
    paid = [r for r in rows if (r.get("spend") or 0) > 0 and r.get("roi_pct") is not None]
    if paid:
        out.update({"roi_basis": "revenue attributed by your campaign data",
                    "best_channel": max(paid, key=lambda r: r["roi_pct"]),
                    "worst_channel": min(paid, key=lambda r: r["roi_pct"]),
                    "blended_roas": f(sum(r["revenue"] for r in paid) / sum(r["spend"] for r in paid), 2)})
    return out


def marketing(df: pd.DataFrame, extras=None) -> dict:
    m = monthly_frame(df)
    cm = complete_months(m)
    out = {"available_channels": False, "channels": []}
    mk = (extras or {}).get("marketing")
    if mk is not None and len(mk):
        out.update(_campaign_channels(mk))
        if has(df, "marketing_channel"):
            out["sales_by_channel"] = _group_table(df, "marketing_channel")
    elif has(df, "marketing_channel"):
        d = df.dropna(subset=["marketing_channel"]).copy()
        d["_ok"] = order_key(d)
        agg = {"revenue": ("sales", "sum"), "orders": ("_ok", "nunique")}
        if "profit" in d:
            agg["profit"] = ("profit", "sum")
        if "marketing_spend" in d:
            agg["spend"] = ("marketing_spend", "sum")
        g = d.groupby("marketing_channel").agg(**agg).sort_values("revenue", ascending=False)
        tot = g["revenue"].sum()
        g["share_pct"] = g["revenue"] / tot * 100 if tot else np.nan
        if "spend" in g:
            g["roas"] = np.where(g["spend"] > 0, g["revenue"] / g["spend"], np.nan)
            g["roi_pct"] = np.where(g["spend"] > 0, (g["revenue"] - g["spend"]) / g["spend"] * 100, np.nan)
            if "profit" in g:
                g["profit_roi_pct"] = np.where(g["spend"] > 0, (g["profit"] - g["spend"]) / g["spend"] * 100, np.nan)
            g["cac"] = np.where(g["orders"] > 0, g["spend"] / g["orders"], np.nan)
        rows = to_records(g.reset_index().rename(columns={"marketing_channel": "channel"}))
        paid = [r for r in rows if (r.get("spend") or 0) > 0]
        out.update({"available_channels": True, "channels": rows, "has_spend": "spend" in g})
        if paid:
            key = "profit_roi_pct" if "profit_roi_pct" in paid[0] else "roi_pct"
            best = max(paid, key=lambda r: r.get(key) or -1e9)
            worst = min(paid, key=lambda r: r.get(key) or 1e9)
            out.update({"roi_basis": "profit after cost of goods" if key == "profit_roi_pct" else "revenue",
                        "best_channel": best, "worst_channel": worst,
                        "total_spend": f(sum(r["spend"] for r in paid)),
                        "blended_roas": f(sum(r["revenue"] for r in paid) / sum(r["spend"] for r in paid), 2)})
            organic = [r for r in rows if not (r.get("spend") or 0)]
            if organic:
                out["organic_revenue_share_pct"] = f(sum(r["revenue"] for r in organic) / tot * 100, 1)

    # Seasonality index by calendar month (needs 12+ complete months)
    seas = []
    if len(cm) >= 12:
        tmp = cm["revenue"].copy()
        tmp.index = tmp.index.month
        idx = tmp.groupby(level=0).mean()
        base = idx.mean()
        seas = [{"month": MONTH_NAMES[k - 1], "index": f(v / base * 100, 0)} for k, v in idx.items()]
    peaks = sorted(seas, key=lambda s: -(s["index"] or 0))[:3]
    lows = sorted(seas, key=lambda s: (s["index"] or 0))[:3]
    out.update({
        "seasonality": seas,
        "peak_months": [p["month"] for p in peaks],
        "low_months": [p["month"] for p in lows],
        "cross_sell": _cross_sell(df),
    })
    return out


# ── 7. Customers ──────────────────────────────────────────────────────────────

SEGMENT_INFO = {
    "Champions": ("Bought recently and often — your best customers.", "Reward them: early access, loyalty perks, referrals."),
    "Loyal": ("Buy regularly.", "Upsell premium products and bundles."),
    "New": ("First purchase was recent.", "Onboard with a welcome offer to earn the 2nd purchase."),
    "Needs attention": ("Average recency and frequency.", "Personalised recommendations based on past purchases."),
    "At risk": ("Used to buy often but haven't returned recently.", "Win-back campaign with a time-limited offer."),
    "Lost": ("Haven't bought in a long time and bought rarely.", "Low-cost reactivation (email/SMS); don't overspend."),
}


def customers(df: pd.DataFrame) -> dict:
    cust = identified_customers(df)
    if len(cust) < 10:
        return {"available": False, "reason": "Customer analytics needs a customer ID / name column with repeat identifiers."}
    d = df.loc[cust.index].copy()
    d["_ok"] = order_key(d)
    end = df["date"].max()
    g = d.groupby("customer").agg(last=("date", "max"), first=("date", "min"), orders=("_ok", "nunique"), revenue=("sales", "sum"))
    g["recency"] = (end - g["last"]).dt.days
    r_score = pd.qcut(g["recency"].rank(method="first", ascending=False), 5, labels=False) + 1
    f_score = pd.qcut(g["orders"].rank(method="first"), 5, labels=False) + 1
    g["r"], g["f"] = r_score, f_score
    new_cut = end - pd.Timedelta(days=60)

    def seg(row):
        if row["orders"] == 1 and row["first"] >= new_cut:
            return "New"
        if row["r"] >= 4 and row["f"] >= 4:
            return "Champions"
        if row["f"] >= 4 and row["r"] >= 2:
            return "Loyal"
        if row["r"] <= 2 and row["f"] >= 3:
            return "At risk"
        if row["r"] <= 2 and row["f"] <= 2:
            return "Lost"
        return "Needs attention"
    g["segment"] = g.apply(seg, axis=1)
    total_rev = df["sales"].sum()
    segs = []
    for name in ["Champions", "Loyal", "New", "Needs attention", "At risk", "Lost"]:
        s = g[g["segment"] == name]
        desc, act = SEGMENT_INFO[name]
        segs.append({"segment": name, "customers": int(len(s)), "revenue": f(s["revenue"].sum()),
                     "revenue_share_pct": pct(s["revenue"].sum(), total_rev), "avg_recency_days": i(s["recency"].mean()) if len(s) else None,
                     "description": desc, "action": act})

    repeat = int((g["orders"] > 1).sum())
    fm = g["first"].dt.to_period("M").value_counts().sort_index()
    active = d.groupby(d["date"].dt.to_period("M"))["customer"].nunique()
    m = monthly_frame(df)
    cm_idx = complete_months(m).index
    active_c = active[active.index.isin(cm_idx)]
    drop = growth(active_c.iloc[-1], active_c.iloc[-2]) if len(active_c) >= 2 else None
    top_sorted = g["revenue"].sort_values(ascending=False)
    top10 = top_sorted.head(max(1, int(np.ceil(len(g) * 0.1)))).sum()
    churn_window = 90
    churned = int((g["recency"] > churn_window).sum()) if (end - df["date"].min()).days > churn_window * 1.5 else None
    return {
        "available": True,
        "total_customers": int(len(g)),
        "repeat_customers": repeat,
        "repeat_rate_pct": pct(repeat, len(g)),
        "avg_revenue_per_customer": f(g["revenue"].mean()),
        "avg_orders_per_customer": f(g["orders"].mean(), 2),
        "top_customer_share_pct": pct(top_sorted.iloc[0], total_rev),
        "top10pct_share_pct": pct(top10, total_rev),
        "inactive_customers": churned,
        "inactive_window_days": churn_window,
        "inactive_rate_pct": pct(churned, len(g)) if churned is not None else None,
        "active_change_pct": drop,
        "new_by_month": [{"period": str(p), "label": period_label(p), "new_customers": int(v)} for p, v in fm.items()],
        "active_by_month": [{"period": str(p), "label": period_label(p), "active_customers": int(v)} for p, v in active.items()],
        "segments": segs,
        "method": "RFM segmentation: customers are scored 1–5 on Recency (days since last purchase) and Frequency (number of orders) relative to each other.",
    }


# ── 8. Expenses & costs ───────────────────────────────────────────────────────

def _opex_block(ex: pd.DataFrame, df: pd.DataFrame) -> dict:
    rev = float(df["sales"].sum())
    total = float(ex["amount"].sum())
    end = df["date"].max()
    partial = end.day / end.days_in_month < 0.8
    last_m = end.to_period("M") - (1 if partial else 0)
    ex = ex.assign(_m=ex["date"].dt.to_period("M"))
    ex = ex[ex["_m"] <= last_m]
    rev_m = df.assign(_m=df["date"].dt.to_period("M")).groupby("_m")["sales"].sum()
    cats = []
    for name, g in ex.groupby("expense_category"):
        mser = g.groupby("_m")["amount"].sum()
        cats.append({"name": str(name), "amount": f(g["amount"].sum()), "share_pct": pct(g["amount"].sum(), total),
                     "ratio_to_revenue_pct": pct(g["amount"].sum(), rev), "monthly_avg": f(mser.mean()),
                     "growth_pct": window_growth(mser, 3)})
    cats.sort(key=lambda r: -(r["amount"] or 0))
    monthly = []
    em = ex.groupby("_m")["amount"].sum()
    for p, v in em.items():
        monthly.append({"period": str(p), "label": period_label(p), "amount": f(v), "revenue": f(rev_m.get(p)),
                        "ratio_pct": pct(v, rev_m.get(p))})
    return {"total": f(total), "ratio_to_revenue_pct": pct(total, rev), "monthly_avg": f(em.mean()) if len(em) else None,
            "by_category": cats, "monthly": monthly, "growth_pct": window_growth(em, 3)}


def expenses(df: pd.DataFrame, extras=None) -> dict:
    ex = (extras or {}).get("expenses")
    if not has(df, "cost") and (ex is None or not len(ex)):
        return {"available": False, "reason": "Expense analysis needs a cost / expense column (or profit, from which cost is derived)."}
    if not has(df, "cost"):
        df = df.assign(cost=0.0)
    m = monthly_frame(df)
    cm = complete_months(m)
    rev, cost = float(df["sales"].sum()), float(df["cost"].sum())
    mkt = float(df["marketing_spend"].sum()) if has(df, "marketing_spend") else (_campaign_spend(extras) or 0.0)
    opex = _opex_block(ex, df) if ex is not None and len(ex) else None
    total_cost = cost + mkt + (float(opex["total"]) if opex else 0.0)
    ratio = pct(cost, rev)

    def by(col):
        if not has(df, col):
            return []
        g = df.dropna(subset=[col]).groupby(col).agg(cost=("cost", "sum"), revenue=("sales", "sum"))
        if has(df, "marketing_spend"):
            g["marketing_spend"] = df.dropna(subset=[col]).groupby(col)["marketing_spend"].sum()
        g["cost_ratio_pct"] = np.where(g["revenue"] != 0, g["cost"] / g["revenue"] * 100, np.nan)
        g["cost_share_pct"] = g["cost"] / cost * 100 if cost else np.nan
        g = g.sort_values("cost", ascending=False)
        rows = to_records(g.reset_index().rename(columns={col: "name"}))
        for r in rows:
            r["name"] = str(r["name"])
            cr = r.get("cost_ratio_pct")
            r["flag"] = None
            if cr is not None and ratio is not None:
                if cr >= 100:
                    r["flag"] = "Costs exceed revenue"
                elif cr > ratio + 5:
                    r["flag"] = "Above average cost ratio"
        return rows

    monthly = []
    for p, r in m.iterrows():
        monthly.append({"period": str(p), "label": period_label(p), "cost": f(r["cost"]), "revenue": f(r["revenue"]),
                        "marketing_spend": f(r.get("marketing_spend")) if "marketing_spend" in m else None,
                        "cost_ratio_pct": pct(r["cost"], r["revenue"]), "partial": bool(r["partial"])})
    k = 6 if len(cm) >= 12 else 3
    cg = window_growth(cm["cost"], k) if len(cm) else None
    rg = window_growth(cm["revenue"], k) if len(cm) else None
    if cg is not None and rg is not None:
        if cg > rg + 3:
            trend_text = f"Costs are rising faster than revenue (costs {cg:+.1f}% vs revenue {rg:+.1f}% over the last {k} months) — margins are being squeezed."
        elif cg < rg - 3:
            trend_text = f"Revenue is outpacing costs (revenue {rg:+.1f}% vs costs {cg:+.1f}% over the last {k} months) — margins are improving."
        else:
            trend_text = f"Costs are moving in line with revenue (costs {cg:+.1f}%, revenue {rg:+.1f}% over the last {k} months)."
    else:
        trend_text = "Not enough complete months to compare cost and revenue trends."

    cats = by("category")
    exp_cats = by("expense_category")
    opportunities = []
    for r in cats:
        cr = r.get("cost_ratio_pct")
        if cr is not None and ratio is not None and cr > ratio + 3 and (r["revenue"] or 0) > 0:
            saving = (cr - ratio) / 100 * r["revenue"]
            opportunities.append({
                "title": f"Bring '{r['name']}' cost ratio closer to your average",
                "detail": f"'{r['name']}' spends {cr:.1f}% of its revenue on cost vs {ratio:.1f}% business-wide. Renegotiate supplier prices, reduce wastage or adjust pricing.",
                "estimated_saving": f(saving), "basis": "if the category matched the business-wide cost ratio over the same period",
            })
    if opex:
        rg_ = rg
        for c in opex["by_category"]:
            if c.get("growth_pct") is not None and rg_ is not None and c["growth_pct"] > rg_ + 10 and (c["share_pct"] or 0) > 5:
                opportunities.append({
                    "title": f"Review rising '{c['name']}' costs",
                    "detail": f"'{c['name']}' grew {c['growth_pct']:+.1f}% (last 3 months vs prior 3) while revenue moved {rg_:+.1f}%.",
                    "estimated_saving": f((c["monthly_avg"] or 0) * 0.1 * 12),
                    "basis": "if this cost line is reduced 10%",
                })
        top = opex["by_category"][0] if opex["by_category"] else None
        if top and (top["share_pct"] or 0) > 30:
            opportunities.append({
                "title": f"Optimise '{top['name']}' — your largest operating cost",
                "detail": f"'{top['name']}' is {top['share_pct']:.0f}% of operating expenses ({top['ratio_to_revenue_pct']:.1f}% of revenue).",
                "estimated_saving": f(float(top["amount"]) * 0.05 * 12 / max(len(opex["monthly"]), 1)),
                "basis": "a 5% reduction, annualised",
            })
    if mkt > 0 and (has(df, "marketing_channel") or (extras or {}).get("marketing") is not None):
        mk = marketing(df, extras)
        w, b = mk.get("worst_channel"), mk.get("best_channel")
        if w and b and w["channel"] != b["channel"] and (w.get("roas") or 0) < (b.get("roas") or 0):
            shift = 0.3 * (w.get("spend") or 0)
            gain = shift * ((b.get("roas") or 0) - (w.get("roas") or 0))
            opportunities.append({
                "title": f"Move 30% of '{w['channel']}' budget to '{b['channel']}'",
                "detail": f"'{w['channel']}' returns {w.get('roas', 0):.1f}x revenue per unit spent vs {b.get('roas', 0):.1f}x for '{b['channel']}'.",
                "estimated_saving": f(gain), "basis": "extra revenue if the better channel keeps its historical return (diminishing returns not modelled)",
            })
    opportunities.sort(key=lambda o: -(o["estimated_saving"] or 0))
    biggest = (exp_cats or cats or [None])[0]
    if opex and opex["by_category"] and (not biggest or (opex["by_category"][0]["amount"] or 0) > (biggest.get("cost") or 0)):
        b = opex["by_category"][0]
        biggest = {"name": b["name"], "cost": b["amount"], "cost_share_pct": pct(b["amount"], total_cost), "source": "operating expenses"}
    return {
        "available": True,
        "operating_expenses": opex,
        "total_cost": f(cost),
        "marketing_spend": f(mkt) if mkt else None,
        "total_costs_incl_marketing": f(total_cost),
        "total_cost_ratio_pct": pct(total_cost, rev),
        "cost_ratio_pct": ratio,
        "marketing_ratio_pct": pct(mkt, rev) if mkt else None,
        "monthly": monthly,
        "by_category": cats,
        "by_region": by("region"),
        "by_expense_category": exp_cats,
        "cost_growth_pct": cg,
        "revenue_growth_pct": rg,
        "trend_text": trend_text,
        "biggest_cost_factor": biggest,
        "opportunities": opportunities[:6],
    }


# ── 9. Financial analysis ─────────────────────────────────────────────────────

def _loss_months(cm: pd.DataFrame, extras, mkt_in_tx: bool):
    """Complete months that lost money — net of overheads when they are known."""
    if not len(cm) or "profit" not in cm:
        return None
    net = cm["profit"].copy()
    if mkt_in_tx and "marketing_spend" in cm:
        net = net - cm["marketing_spend"]
    for key, col in (("expenses", "amount"), ("marketing", "spend")):
        sheet = (extras or {}).get(key)
        if sheet is None or "date" not in sheet or (key == "marketing" and mkt_in_tx):
            continue
        per_m = sheet.assign(_m=sheet["date"].dt.to_period("M")).groupby("_m")[col].sum()
        net = net - per_m.reindex(net.index, fill_value=0)
    return int((net < 0).sum())


def financials(df: pd.DataFrame, extras=None) -> dict:
    m = monthly_frame(df)
    cm = complete_months(m)
    rev = float(df["sales"].sum())
    cost = float(df["cost"].sum()) if has(df, "cost") else None
    profit = float(df["profit"].sum()) if has(df, "profit") else None
    mkt = float(df["marketing_spend"].sum()) if has(df, "marketing_spend") else _campaign_spend(extras)
    opex = _opex_total(extras)
    net = profit - (mkt or 0) - (opex or 0) if profit is not None else None
    invested = (cost or 0) + (mkt or 0) + (opex or 0)
    roi = pct(net, invested) if net is not None and invested else None
    months = max(len(cm), 1)
    n = len(cm)
    cmgr = None
    if n >= 6:
        a, b = cm["revenue"].iloc[:3].mean(), cm["revenue"].iloc[-3:].mean()
        if a > 0 and b > 0:
            cmgr = f(((b / a) ** (1 / (n - 3)) - 1) * 100, 2)
    gm = pct(profit, rev)
    break_even = None
    ex = (extras or {}).get("expenses")
    if ex is not None and len(ex) and profit is not None and rev:
        months_ex = max(ex["date"].dt.to_period("M").nunique(), 1)
        fixed = float(ex["amount"].sum()) / months_ex + ((mkt or 0) / max(n, 1))
        cmr = profit / rev
        if cmr > 0:
            be = fixed / cmr
            avg_rev = float(cm["revenue"].mean()) if n else None
            break_even = {
                "monthly_fixed_costs": f(fixed), "contribution_margin_ratio": f(cmr, 4),
                "break_even_monthly_revenue": f(be), "avg_monthly_revenue": f(avg_rev),
                "margin_of_safety_pct": pct(avg_rev - be, avg_rev) if avg_rev else None,
                "status": "above" if avg_rev and avg_rev >= be else "below",
                "assumption": "All operating expenses and marketing are treated as fixed monthly costs; product costs as variable.",
            }
    explain = {
        "revenue": "Total money received from sales in the period.",
        "gross_profit": "Revenue minus the direct cost of what you sold.",
        "gross_margin_pct": f"Out of every 100 earned, {gm:.0f} is left after direct costs." if gm is not None else "Needs cost or profit data.",
        "net_profit": ("Gross profit minus marketing and the operating expenses in your file." if opex is not None else
                       "Gross profit minus marketing spend recorded in your data. Rent, salaries and other overheads are not in the file, so true net profit will be lower."),
        "roi_pct": f"For every 100 spent running the business (goods, marketing{', overheads' if opex else ''}), you got back {roi + 100:.0f}." if roi is not None else "Needs cost data.",
        "expense_ratio_pct": "Share of revenue consumed by costs. Lower is better.",
        "cmgr_pct": "Compound monthly growth rate — the steady monthly growth that would take you from your first 3 months' sales to your last 3 months'.",
        "break_even": "Enter your monthly fixed costs (rent, salaries, utilities) to calculate the revenue needed to break even.",
    }
    return {
        "revenue": f(rev),
        "cogs": f(cost),
        "gross_profit": f(profit),
        "gross_margin_pct": gm,
        "marketing_spend": f(mkt),
        "operating_expenses": f(opex),
        "net_profit": f(net),
        "net_margin_pct": pct(net, rev),
        "total_costs": f(invested) if invested else None,
        "roi_pct": roi,
        "expense_ratio_pct": pct(invested, rev) if invested else None,
        "contribution_margin_ratio": f(profit / rev, 4) if profit is not None and rev else None,
        "avg_monthly_revenue": f(cm["revenue"].mean()) if n else None,
        "avg_monthly_profit": f(cm["profit"].mean()) if n and "profit" in cm else None,
        "loss_months": _loss_months(cm, extras, has(df, "marketing_spend")),
        "loss_months_basis": "net of operating expenses & marketing" if (extras or {}).get("expenses") is not None else "gross profit",
        "complete_months": n,
        "cmgr_pct": cmgr,
        "annualised_revenue_run_rate": f(cm["revenue"].iloc[-3:].mean() * 12) if n >= 3 else None,
        "break_even": break_even,
        "explanations": explain,
    }


# ── 10. Comparisons ───────────────────────────────────────────────────────────

def comparison(df: pd.DataFrame) -> dict:
    m = monthly_frame(df)
    cm = complete_months(m)
    has_p = "profit" in cm.columns

    def block(label, a_idx, b_idx, a_lab, b_lab):
        a, b = cm.loc[a_idx], cm.loc[b_idx]
        row = {"label": label, "current_label": a_lab, "previous_label": b_lab,
               "revenue": f(a["revenue"].sum()), "previous_revenue": f(b["revenue"].sum()),
               "revenue_change_pct": growth(a["revenue"].sum(), b["revenue"].sum()),
               "orders": i(a["orders"].sum()), "previous_orders": i(b["orders"].sum()),
               "orders_change_pct": growth(a["orders"].sum(), b["orders"].sum())}
        if has_p:
            row.update({"profit": f(a["profit"].sum()), "previous_profit": f(b["profit"].sum()),
                        "profit_change_pct": growth(a["profit"].sum(), b["profit"].sum()),
                        "margin_pct": pct(a["profit"].sum(), a["revenue"].sum()),
                        "previous_margin_pct": pct(b["profit"].sum(), b["revenue"].sum())})
        return row

    periods = []
    n = len(cm)
    idx = cm.index
    if n >= 2:
        periods.append(block("Month over month", idx[-1:], idx[-2:-1], period_label(idx[-1]), period_label(idx[-2])))
    if n >= 6:
        periods.append(block("Last 3 months vs previous 3", idx[-3:], idx[-6:-3],
                             f"{period_label(idx[-3])} – {period_label(idx[-1])}", f"{period_label(idx[-6])} – {period_label(idx[-4])}"))
    if n >= 13:
        periods.append(block("Same month last year", idx[-1:], idx[-13:-12], period_label(idx[-1]), period_label(idx[-13])))
    if n >= 24:
        periods.append(block("Last 12 months vs previous 12", idx[-12:], idx[-24:-12],
                             f"{period_label(idx[-12])} – {period_label(idx[-1])}", f"{period_label(idx[-24])} – {period_label(idx[-13])}"))
    last = cm.index[-1] if n else None
    if last is not None and n >= 13:
        ytd = [p for p in idx if p.year == last.year and p.month <= last.month]
        lytd = [p for p in idx if p.year == last.year - 1 and p.month <= last.month]
        if ytd and len(lytd) == len(ytd):
            periods.append(block("Year to date vs last year", ytd, lytd, f"{last.year} YTD", f"{last.year - 1} same period"))

    dims = {}
    insights = []
    for col, label in (("category", "category"), ("region", "region"), ("marketing_channel", "channel"), ("product", "product")):
        rows = _group_table(df, col, 15 if col == "product" else None)
        if not rows:
            continue
        dims[col] = rows
        if len(rows) >= 2 and col != "product":
            top, bottom = rows[0], rows[-1]
            txt = f"{label.title()} '{top['name']}' leads with {top['share_pct']:.1f}% of revenue"
            if top.get("margin_pct") is not None:
                avg_m = pct(df["profit"].sum(), df["sales"].sum()) if "profit" in df else None
                txt += f" at a {top['margin_pct']:.1f}% margin" + (f" (business average {avg_m:.1f}%)" if avg_m is not None else "")
            txt += f"; '{bottom['name']}' is smallest at {bottom['share_pct']:.1f}%."
            insights.append(txt)
            growers = [r for r in rows if r.get("growth_pct") is not None]
            if growers:
                g_best = max(growers, key=lambda r: r["growth_pct"])
                g_worst = min(growers, key=lambda r: r["growth_pct"])
                if g_best["growth_pct"] > 5:
                    insights.append(f"Fastest-growing {label}: '{g_best['name']}' ({g_best['growth_pct']:+.1f}% last 3 months vs prior 3).")
                if g_worst["growth_pct"] < -5:
                    insights.append(f"Weakest momentum: {label} '{g_worst['name']}' ({g_worst['growth_pct']:+.1f}%).")
    return {"periods": periods, "dimensions": dims, "insights": insights}
