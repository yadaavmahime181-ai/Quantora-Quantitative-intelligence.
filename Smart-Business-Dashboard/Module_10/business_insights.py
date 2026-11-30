"""
Module_10 — Business Insights Engine
────────────────────────────────────────────────────────────────────────────
Generates restaurant/cafe dashboard insights from the cleaned dataset:

  - Order analytics (total orders, AOV, total quantity)
  - Best-selling items (product names + SKUs + quantities)
  - Food category performance
  - Customer analytics (walk-in aware)
  - Peak business hours (real order_time, unique orders per hour)
  - Demand forecasting (anchored to the latest transaction date)
  - Profitability analysis (revenue / COGS / gross profit / margin)
  - Risks / opportunities / recommendations (rule-based, data-derived)

Every metric is computed from the uploaded data. When a required column is
absent, the corresponding section returns None / empty lists so the frontend
can show a meaningful "insufficient data" message instead of fake numbers.
"""

import numpy as np
import pandas as pd

WALK_IN_PATTERN = "walk"  # matches walk_in, walk-in, walkin (customer ids are lowercased)


def _safe_float(v):
    try:
        f = float(v)
        return None if np.isnan(f) or np.isinf(f) else f
    except (TypeError, ValueError):
        return None


def _is_walkin(series):
    return series.astype(str).str.contains(WALK_IN_PATTERN, case=False, na=False)


# ── 1. Order analytics ────────────────────────────────────────────────────────

def order_analytics(df):
    total_orders = None
    if "order_id" in df.columns:
        total_orders = int(df["order_id"].nunique())

    total_sales = _safe_float(df["sales"].sum()) if "sales" in df.columns else None
    aov = None
    if total_orders and total_orders > 0 and total_sales:
        aov = total_sales / total_orders

    total_quantity = None
    if "quantity" in df.columns:
        q = pd.to_numeric(df["quantity"], errors="coerce").sum()
        total_quantity = int(q) if pd.notna(q) else None

    return {
        "total_orders": total_orders,
        "avg_order_value": aov,
        "total_sales": total_sales,
        "total_quantity": total_quantity,
    }


# ── 2. Best-selling items ─────────────────────────────────────────────────────

def best_selling_items(df, n=10):
    if "product" not in df.columns or "sales" not in df.columns:
        return []

    g = df.groupby("product", dropna=False)["sales"].agg(["sum", "count"])
    if "order_id" in df.columns:
        g["orders"] = df.groupby("product", dropna=False)["order_id"].nunique()
    else:
        g["orders"] = g["count"]
    if "quantity" in df.columns:
        qty = pd.to_numeric(df["quantity"], errors="coerce")
        g["quantity"] = qty.groupby(df["product"], dropna=False).sum()

    # SKU lookup: mode of product_id per product name (when both exist)
    skus = {}
    if "product_id" in df.columns:
        sku_map = (
            df.dropna(subset=["product_id"])
            .groupby("product")["product_id"]
            .agg(lambda s: s.mode().iloc[0] if len(s.mode()) else None)
        )
        skus = sku_map.to_dict()

    g = g.sort_values("sum", ascending=False).head(n)
    return [
        {
            "product": str(idx),
            "sku": str(skus.get(idx)) if skus.get(idx) is not None else None,
            "sales": _safe_float(row["sum"]),
            "orders": int(row["orders"]),
            "quantity": int(row["quantity"]) if pd.notna(row.get("quantity")) else None,
        }
        for idx, row in g.iterrows()
    ]


# ── 3. Category performance ───────────────────────────────────────────────────

def category_performance(df):
    if "category" not in df.columns or "sales" not in df.columns:
        return []

    total = _safe_float(df["sales"].sum()) or 0.0
    g = df.groupby("category", dropna=False)["sales"].sum().sort_values(ascending=False)

    result = []
    for cat, sales in g.items():
        s = _safe_float(sales) or 0.0
        result.append({
            "category": str(cat),
            "sales": s,
            "share_pct": round((s / total) * 100, 2) if total else None,
        })
    return result


# ── 4. Customer analytics (walk-in aware) ─────────────────────────────────────

def customer_analytics(df):
    if "customer" not in df.columns:
        return None

    customers = df["customer"].dropna().astype(str)
    customers = customers[customers != "nan"]
    if customers.empty:
        return None

    walk_mask = _is_walkin(customers)
    identified = customers[~walk_mask]
    walk_ins = customers[walk_mask]

    # Orders placed by walk-in customers (unique orders, not rows)
    walk_in_orders = None
    if "order_id" in df.columns:
        walk_in_orders = int(
            df.loc[walk_mask.reindex(df.index, fill_value=False), "order_id"].nunique()
        )
    else:
        walk_in_orders = int(walk_mask.sum())

    if identified.empty:
        return {
            "unique_customers": 0,
            "identified_customers": 0,
            "walk_in_customers": int(walk_ins.nunique()),
            "walk_in_orders": walk_in_orders,
            "repeat_customer_rate_pct": None,
            "avg_orders_per_customer": None,
            "total_sales": _safe_float(df["sales"].sum()) if "sales" in df.columns else None,
            "top_customers": [],
        }

    unique = int(identified.nunique())
    total_sales = _safe_float(df["sales"].sum()) if "sales" in df.columns else None

    repeat_rate = None
    avg_orders = None
    if "order_id" in df.columns:
        idf = df.loc[~walk_mask.reindex(df.index, fill_value=False)]
        per_customer_orders = idf.groupby("customer")["order_id"].nunique()
        repeat_rate = round(float((per_customer_orders > 1).mean()) * 100, 2)
        avg_orders = round(float(per_customer_orders.mean()), 2)

    top_customers = []
    if "sales" in df.columns:
        idf = df.loc[~walk_mask.reindex(df.index, fill_value=False)]
        top = (
            idf.groupby("customer", dropna=False)["sales"]
            .sum()
            .sort_values(ascending=False)
            .head(5)
        )
        for cust, sales in top.items():
            top_customers.append({
                "customer": str(cust),
                "total_sales": _safe_float(sales),
            })

    return {
        "unique_customers": unique,
        "identified_customers": unique,
        "walk_in_customers": int(walk_ins.nunique()),
        "walk_in_orders": walk_in_orders,
        "repeat_customer_rate_pct": repeat_rate,
        "avg_orders_per_customer": avg_orders,
        "total_sales": total_sales,
        "top_customers": top_customers,
    }


# ── 5. Peak business hours ────────────────────────────────────────────────────

def _parse_hours(series):
    """Parse a time-like series to hour-of-day (0-23). Returns Series of floats/NaN."""
    s = pd.to_datetime(series, format="mixed", errors="coerce")
    return s.dt.hour.astype("float")


def peak_hours(df):
    """
    Aggregate UNIQUE orders per hour-of-day.
    Prefers the `time` column (order_time); falls back to the time component of
    `date` only when it actually contains non-midnight times. Rows without a
    parseable time are excluded — never defaulted to 00:00.
    """
    hours = None
    source = None

    if "time" in df.columns:
        hours = _parse_hours(df["time"])
        source = "order_time"
    elif "date" in df.columns:
        d = pd.to_datetime(df["date"], errors="coerce")
        h = d.dt.hour.astype("float")
        # Only trust date-derived hours if real time-of-day exists
        valid = h.notna() & (h >= 0)
        non_midnight = (h > 0).sum()
        if valid.any() and non_midnight > 0:
            hours = h
            source = "order_date"

    if hours is None:
        return {
            "available": False,
            "reason": "No time-of-day column (e.g. order_time) found in the dataset.",
            "hourly": [],
        }

    valid_mask = hours.notna()
    if not valid_mask.any():
        return {
            "available": False,
            "reason": "Time values could not be parsed.",
            "hourly": [],
        }

    tmp = df.loc[valid_mask].copy()
    tmp["_hour"] = hours[valid_mask].astype(int)

    if "sales" in tmp.columns:
        hourly_sales = tmp.groupby("_hour")["sales"].sum()
    else:
        hourly_sales = None

    if "order_id" in tmp.columns:
        hourly_orders = tmp.groupby("_hour")["order_id"].nunique()
    else:
        hourly_orders = tmp.groupby("_hour").size()

    hourly = []
    for h in range(24):
        hourly.append({
            "hour": h,
            "label": f"{h:02d}:00",
            "sales": _safe_float(hourly_sales.get(h)) if hourly_sales is not None else None,
            "orders": int(hourly_orders.get(h, 0)),
        })

    best = max(hourly, key=lambda x: (x["orders"], x["sales"] or 0))
    peak = best if best["orders"] > 0 else None
    excluded = int((~valid_mask).sum())

    return {
        "available": True,
        "source": source,
        "peak_hour": peak["hour"] if peak else None,
        "peak_label": peak["label"] if peak else None,
        "peak_orders": peak["orders"] if peak else None,
        "excluded_rows_no_time": excluded,
        "hourly": hourly,
    }


# ── 6. Demand forecasting ─────────────────────────────────────────────────────

def _period_label(period, freq):
    try:
        if freq == "M":
            return str(period)          # e.g. "2026-08"
        return str(period.start_time.date())  # e.g. "2026-08-03"
    except Exception:
        return str(period)


def _choose_freq(span_days):
    if span_days <= 120:
        return "D", 14
    if span_days <= 550:
        return "W", 8
    return "M", 3


def _linear_fit_forecast(s, freq, horizon):
    """
    Fit a linear trend on a period-indexed series `s` and project `horizon`
    periods beyond the last observed period.

    Returns dict with history, forecast points, and an in-sample evaluation
    block (rmse, mae, mape, confidence) so the UI can show forecast quality.
    """
    y = s.values.astype(float)
    x = np.arange(len(y), dtype=float)
    if len(y) == 0:
        return None
    if np.all(y == y[0]):
        slope, intercept = 0.0, float(y[0])
    else:
        slope, intercept = np.polyfit(x, y, 1)

    fitted = slope * x + intercept
    residuals = y - fitted
    rmse = float(np.sqrt(np.mean(residuals ** 2)))
    mae = float(np.mean(np.abs(residuals)))
    mean_y = float(np.mean(y)) or 1.0
    mape = float(np.mean(np.abs(residuals) / np.maximum(np.abs(y), 1.0)) * 100)

    # Confidence: 1 = perfect fit. Combines relative RMSE and coverage.
    rel_rmse = rmse / mean_y
    confidence_score = round(max(0.0, min(1.0, 1.0 - rel_rmse)), 3)
    if confidence_score >= 0.8:
        confidence = "high"
    elif confidence_score >= 0.55:
        confidence = "medium"
    else:
        confidence = "low"

    last_period = s.index[-1]
    forecast_points = []
    for i in range(1, horizon + 1):
        pred = max(slope * (len(y) + i - 1) + intercept, 0.0)
        period = last_period + i
        forecast_points.append({
            "period": _period_label(period, freq),
            "forecast": round(float(pred), 2),
        })

    history = [
        {"period": _period_label(p, freq), "actual": _safe_float(v)}
        for p, v in s.items()
    ]

    return {
        "method": "linear_trend",
        "history": history,
        "forecast": forecast_points,
        "evaluation": {
            "rmse": round(rmse, 2),
            "mae": round(mae, 2),
            "mape_pct": round(mape, 2),
            "confidence_score": confidence_score,
            "confidence": confidence,
            "fitted_points": int(len(y)),
        },
        "period_growth_rate_pct": round(float(slope / mean_y) * 100, 2),
    }


def demand_forecast(df):
    """
    Linear-trend forecasts anchored to the latest transaction date:
      - sales forecast (revenue per period)
      - order-volume forecast (unique orders per period)
      - item demand forecast (units per period for top products)

    Frequency chosen from dataset span:
      ≤120 days → daily/14, ≤550 days → weekly/8, else monthly/3.
    """
    base = {"available": False}
    if df is None or "date" not in df.columns or "sales" not in df.columns:
        return {**base, "reason": "No dated sales data available."}

    work = df[["date", "sales"]].copy()
    work["date"] = pd.to_datetime(work["date"], errors="coerce")
    work = work.dropna(subset=["date"])
    if work.empty:
        return {**base, "reason": "No valid dates in dataset."}

    span_days = int((work["date"].max() - work["date"].min()).days)
    freq, horizon = _choose_freq(span_days)
    freq_label = {"D": "daily", "W": "weekly", "M": "monthly"}[freq]

    # ── Sales forecast ────────────────────────────────────────────────────
    wk = work.copy()
    wk["_p"] = wk["date"].dt.to_period(freq)
    s_sales = wk.groupby("_p")["sales"].sum().sort_index()
    if freq in ("D", "W") and len(s_sales) > 1:
        s_sales = s_sales.reindex(pd.period_range(s_sales.index[0], s_sales.index[-1], freq=freq), fill_value=0.0)
    s_sales = s_sales.dropna()

    min_points = 3 if freq == "M" else 7
    if len(s_sales) < min_points:
        return {
            **base,
            "reason": f"Need at least {min_points} {freq_label} periods; found {len(s_sales)}.",
            "span_days": span_days,
        }

    sales_fc = _linear_fit_forecast(s_sales, freq, horizon)
    last_period = s_sales.index[-1]

    # ── Order-volume forecast (unique orders per period) ──────────────────
    order_fc = None
    if "order_id" in df.columns:
        wo = df[["date", "order_id"]].copy()
        wo["date"] = pd.to_datetime(wo["date"], errors="coerce")
        wo = wo.dropna(subset=["date", "order_id"])
        if not wo.empty:
            wo["_p"] = wo["date"].dt.to_period(freq)
            s_orders = wo.groupby("_p")["order_id"].nunique().sort_index()
            if freq in ("D", "W") and len(s_orders) > 1:
                s_orders = s_orders.reindex(pd.period_range(s_orders.index[0], s_orders.index[-1], freq=freq), fill_value=0.0)
            s_orders = s_orders.dropna()
            if len(s_orders) >= min_points:
                order_fc = _linear_fit_forecast(s_orders, freq, horizon)

    # ── Item demand forecast (units per period, top products) ─────────────
    item_fc = []
    if "product" in df.columns and "quantity" in df.columns:
        wq = df[["date", "product", "quantity"]].copy()
        wq["date"] = pd.to_datetime(wq["date"], errors="coerce")
        wq["quantity"] = pd.to_numeric(wq["quantity"], errors="coerce").fillna(0)
        wq = wq.dropna(subset=["date", "product"])
        if not wq.empty:
            top_products = (
                wq.groupby("product")["quantity"].sum()
                .sort_values(ascending=False)
                .head(5)
                .index.tolist()
            )
            for prod in top_products:
                wp = wq[wq["product"] == prod]
                wp = wp.copy()
                wp["_p"] = wp["date"].dt.to_period(freq)
                s_item = wp.groupby("_p")["quantity"].sum().sort_index()
                if freq in ("D", "W") and len(s_item) > 1:
                    s_item = s_item.reindex(pd.period_range(s_item.index[0], s_item.index[-1], freq=freq), fill_value=0.0)
                s_item = s_item.dropna()
                if len(s_item) >= min_points:
                    fit = _linear_fit_forecast(s_item, freq, horizon)
                    if fit:
                        item_fc.append({
                            "product": str(prod),
                            "method": fit["method"],
                            "history": fit["history"],
                            "forecast": fit["forecast"],
                            "evaluation": fit["evaluation"],
                        })

    return {
        "available": True,
        "method": sales_fc["method"],
        "frequency": freq_label,
        "horizon": horizon,
        "span_days": span_days,
        "last_actual_period": _period_label(last_period, freq),
        "period_growth_rate_pct": sales_fc["period_growth_rate_pct"],
        "evaluation": sales_fc["evaluation"],
        "history": sales_fc["history"],
        "forecast": sales_fc["forecast"],
        "order_forecast": order_fc,
        "item_demand_forecast": item_fc,
    }


# ── 7. Profitability ──────────────────────────────────────────────────────────

def profitability(df, kpis):
    has_profit = (
        "profit" in df.columns
        and df["profit"].notna().any()
    )
    has_cost = (
        "cost" in df.columns
        and pd.to_numeric(df["cost"], errors="coerce").notna().any()
    )

    total_revenue = _safe_float(df["sales"].sum()) if "sales" in df.columns else None
    total_cogs = None
    if has_cost:
        total_cogs = _safe_float(pd.to_numeric(df["cost"], errors="coerce").sum())

    total_profit = None
    if has_profit:
        total_profit = _safe_float(df["profit"].sum())
    elif total_revenue is not None and total_cogs is not None:
        total_profit = total_revenue - total_cogs

    gross_margin = None
    if total_profit is not None and total_revenue:
        gross_margin = (total_profit / total_revenue) * 100

    margin = kpis.get("profit_margin") if isinstance(kpis, dict) else None
    if gross_margin is None:
        gross_margin = _safe_float(margin)

    profit_by_category = []
    if has_profit and "category" in df.columns:
        g = df.groupby("category", dropna=False)["profit"].sum().sort_values(ascending=False)
        for cat, val in g.head(10).items():
            profit_by_category.append({
                "category": str(cat),
                "profit": _safe_float(val),
            })

    return {
        "has_profit_data": bool(has_profit or has_cost),
        "total_revenue": total_revenue,
        "total_cogs": total_cogs,
        "gross_profit": total_profit,
        "total_profit": total_profit,          # alias kept for existing UI
        "gross_margin_pct": _safe_float(gross_margin),
        "profit_margin_pct": _safe_float(gross_margin),
        "profit_by_category": profit_by_category,
    }


# ── 8. Risks / opportunities / recommendations ────────────────────────────────

def generate_insights_signals(insights, anomaly_summary, kpis, last_date=None):
    """
    Rule-based risk/opportunity/recommendation engine.
    Every signal cites the real metric that triggered it.
    """
    risks, opportunities, recommendations = [], [], []

    mom = kpis.get("mom_growth") if isinstance(kpis, dict) else None
    latest_mom = None
    if mom is not None:
        vals = [
            float(v) for v in mom
            if v is not None and not (isinstance(v, float) and np.isnan(v))
        ]
        # Never compare a partial final month against a complete one —
        # drop the trailing MoM value when the last transaction date falls
        # well before the end of its month.
        if vals and last_date is not None:
            try:
                ld = pd.Timestamp(last_date)
                month_end = ld + pd.offsets.MonthEnd(0)
                if (month_end - ld).days > 3:
                    vals = vals[:-1]
            except Exception:
                pass
        if vals:
            latest_mom = vals[-1]

    if latest_mom is not None and latest_mom < -10:
        risks.append({
            "severity": "high",
            "title": "Revenue declining month-over-month",
            "detail": f"Latest MoM growth is {latest_mom:.1f}%. Investigate demand or pricing.",
            "metric": "mom_growth",
        })
    elif latest_mom is not None and latest_mom > 10:
        opportunities.append({
            "severity": "medium",
            "title": "Strong revenue growth",
            "detail": f"Latest MoM growth is +{latest_mom:.1f}%. Consider scaling inventory and staffing.",
            "metric": "mom_growth",
        })

    anom_pct = (anomaly_summary or {}).get("anomaly_percentage")
    if anom_pct is not None and anom_pct >= 5:
        risks.append({
            "severity": "medium",
            "title": "Unusual sales patterns detected",
            "detail": f"{anom_pct}% of records flagged as anomalous — review for data errors or fraud.",
            "metric": "anomaly_percentage",
        })

    cats = insights.get("category_performance") or []
    if cats:
        top_share = cats[0].get("share_pct") or 0
        if top_share > 50:
            risks.append({
                "severity": "medium",
                "title": "Revenue concentration risk",
                "detail": f"'{cats[0]['category']}' drives {top_share}% of sales. Diversify the menu.",
                "metric": "category_share",
            })
        elif len(cats) >= 3:
            opportunities.append({
                "severity": "low",
                "title": "Balanced category mix",
                "detail": f"Sales are spread across {len(cats)} categories — good diversification.",
                "metric": "category_mix",
            })

    prof = insights.get("profitability") or {}
    margin = prof.get("profit_margin_pct")
    if margin is not None:
        if margin < 0:
            risks.append({
                "severity": "high",
                "title": "Operating at a loss",
                "detail": f"Profit margin is {margin:.1f}%. Review pricing and costs.",
                "metric": "profit_margin",
            })
        elif margin < 10:
            risks.append({
                "severity": "medium",
                "title": "Thin profit margins",
                "detail": f"Profit margin is {margin:.1f}%. Small cost increases could erase profit.",
                "metric": "profit_margin",
            })
        elif margin > 30:
            opportunities.append({
                "severity": "low",
                "title": "Healthy profit margins",
                "detail": f"Profit margin is {margin:.1f}% — room to invest in growth.",
                "metric": "profit_margin",
            })

    cust = insights.get("customer_analytics")
    if cust:
        repeat = cust.get("repeat_customer_rate_pct")
        if repeat is not None:
            if repeat < 20:
                risks.append({
                    "severity": "medium",
                    "title": "Low customer repeat rate",
                    "detail": f"Only {repeat}% of identified customers order more than once. Focus on retention.",
                    "metric": "repeat_customer_rate",
                })
                recommendations.append({
                    "severity": "high",
                    "title": "Launch a loyalty programme",
                    "detail": "Repeat rate is low — offer stamps, discounts or a loyalty app to bring customers back.",
                    "metric": "repeat_customer_rate",
                })
            else:
                opportunities.append({
                    "severity": "low",
                    "title": "Strong customer loyalty",
                    "detail": f"{repeat}% repeat rate — your regulars are your best asset.",
                    "metric": "repeat_customer_rate",
                })

        if (cust.get("walk_in_orders") or 0) > 0:
            total_orders = (insights.get("orders") or {}).get("total_orders") or 0
            if total_orders:
                walk_pct = round((cust["walk_in_orders"] / total_orders) * 100, 1)
                if walk_pct > 30:
                    opportunities.append({
                        "severity": "low",
                        "title": f"High walk-in share ({walk_pct}%)",
                        "detail": "Many orders are walk-ins — capture their details (phone/app) to build retention.",
                        "metric": "walk_in_orders",
                    })

    peak = insights.get("peak_hours") or {}
    if peak.get("available") and peak.get("peak_hour") is not None:
        opportunities.append({
            "severity": "low",
            "title": f"Peak demand at {peak.get('peak_label')}",
            "detail": f"Highest unique-order volume occurs around {peak.get('peak_label')}. Ensure staffing and stock cover this window.",
            "metric": "peak_hour",
        })

    sellers = insights.get("best_selling_items") or []
    if sellers:
        top = sellers[0]
        name = top.get("product") or top.get("sku") or "top item"
        recommendations.append({
            "severity": "medium",
            "title": f"Promote your top seller: {name}",
            "detail": f"'{name}' leads with {top['sales']:,.0f} in sales. Feature it in combos or upsells.",
            "metric": "best_seller",
        })

    fc = insights.get("demand_forecast") or {}
    if fc.get("available") and fc.get("forecast"):
        nxt = fc["forecast"][0]
        recommendations.append({
            "severity": "low",
            "title": "Plan inventory for forecasted demand",
            "detail": f"{fc.get('frequency','')} trend projects ~{nxt['forecast']:,.0f} for {nxt.get('period','next period')}. Pre-order stock accordingly.",
            "metric": "demand_forecast",
        })
    elif not fc.get("available"):
        recommendations.append({
            "severity": "low",
            "title": "Upload more days of data for forecasting",
            "detail": fc.get("reason", "Insufficient history for demand forecasting."),
            "metric": "demand_forecast",
        })

    return {
        "risks": risks,
        "opportunities": opportunities,
        "recommendations": recommendations,
    }


# ── Public entry point ────────────────────────────────────────────────────────

def generate_business_insights(cleaned_df, kpis, anomaly_summary):
    """
    Run all insight computations on the cleaned DataFrame.
    Returns a JSON-serialisable dict; sections are None/empty when the
    underlying columns are absent.
    """
    insights = {
        "orders": order_analytics(cleaned_df),
        "best_selling_items": best_selling_items(cleaned_df),
        "category_performance": category_performance(cleaned_df),
        "customer_analytics": customer_analytics(cleaned_df),
        "peak_hours": peak_hours(cleaned_df),
        "profitability": profitability(cleaned_df, kpis),
    }

    insights["demand_forecast"] = demand_forecast(cleaned_df)

    last_date = None
    if "date" in cleaned_df.columns:
        try:
            last_date = cleaned_df["date"].max()
        except Exception:
            last_date = None

    signals = generate_insights_signals(
        insights, anomaly_summary, kpis or {}, last_date=last_date
    )
    insights["risks"] = signals["risks"]
    insights["opportunities"] = signals["opportunities"]
    insights["recommendations"] = signals["recommendations"]

    return insights
