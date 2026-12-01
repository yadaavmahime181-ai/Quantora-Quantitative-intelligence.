"""
Quantora engine orchestrator.

    raw upload ─► canonical schema ─► analysis sections ─► advisor layer
                     │
                     ├─► existing_business_analysis pipeline (Modules 1-9)
                     └─► quantora_dashboard pipeline (Modules 1-9)

Returns one JSON-safe dict consumed by the Growth (Module 2) and
Data Analytics (Module 3) screens and by the AI assistant.
"""

from __future__ import annotations

import math
import os
import tempfile
import time
import traceback

import numpy as np
import pandas as pd

from . import advisor, analysis
from .canonical import (DASHBOARD_HEADERS, GROWTH_HEADERS, apply_catalogue, read_any, split_workbook,
                        to_canonical, to_pipeline_csv)
from .common import complete_months, monthly_frame
from .forecast import forecast_series, product_demand

ENGINE_VERSION = "2.0.0"


def jsonable(obj):
    if isinstance(obj, dict):
        return {str(k): jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set, frozenset)):
        return [jsonable(v) for v in obj]
    if isinstance(obj, pd.DataFrame):
        return jsonable(obj.reset_index().to_dict(orient="records"))
    if isinstance(obj, pd.Series):
        return {str(k): jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        x = float(obj)
        return None if math.isnan(x) or math.isinf(x) else round(x, 4)
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (pd.Timestamp, pd.Period, pd.Timedelta)):
        return str(obj)
    if obj is pd.NA or obj is pd.NaT:
        return None
    return obj


def _section(name, fn, *args, errors=None):
    try:
        return fn(*args)
    except Exception as exc:  # keep the rest of the report alive
        if errors is not None:
            errors.append({"section": name, "error": str(exc)})
        if os.environ.get("QUANTORA_DEBUG"):
            traceback.print_exc()
        return {"available": False, "reason": f"{name} could not be computed: {exc}"}


def _series(obj, value_name: str, limit: int = 120) -> list | None:
    """pandas Series → [{"label": index, value_name: value}] (NaN dropped)."""
    if not isinstance(obj, pd.Series):
        return None
    out = []
    for k, v in obj.items():
        if v is None or (isinstance(v, float) and pd.isna(v)) or v is pd.NA:
            continue
        label = str(k.date()) if isinstance(k, pd.Timestamp) else str(k)
        out.append({"label": label, value_name: float(v) if not isinstance(v, str) else v})
    return out[:limit]


def _frame(obj, index_name: str, limit: int = 120) -> list | None:
    """pandas DataFrame → records with its index as `index_name`."""
    if not isinstance(obj, pd.DataFrame):
        return None
    df = obj.reset_index()
    df = df.rename(columns={df.columns[0]: index_name})
    df[index_name] = df[index_name].astype(str)
    return jsonable(df.head(limit).to_dict(orient="records"))


def run_growth_pipeline(df: pd.DataFrame, tmpdir: str) -> dict:
    """existing_business_analysis — Modules 1-9 (Revenue, Customers, Marketing,
    Products, Operations, Financial health, Recommendation engine)."""
    from pipelines.existing_business_analysis.Module_9.pipeline import run_full_analysis

    path = to_pipeline_csv(df, GROWTH_HEADERS, os.path.join(tmpdir, "growth.csv"))
    res = run_full_analysis(path)
    mr = res["module_results"]
    rs = mr.get("revenue_sales", {})
    cr = mr.get("customer_retention", {})
    fh = mr.get("financial_health", {})
    oe = mr.get("operational_efficiency", {})
    mk = mr.get("marketing_performance", {})
    pp = mr.get("product_performance", {})
    return {
        "status": "ok",
        # Full module outputs, in the original app's order (Modules 3-9)
        "revenue": {
            "total_revenue": rs.get("total_revenue"),
            "monthly_revenue": _series(rs.get("monthly_revenue"), "revenue"),
            "mom_growth": _series(rs.get("mom_growth"), "growth_pct"),
            "yoy_growth": _series(rs.get("yoy_growth"), "growth_pct"),
            "best_worst_months": rs.get("best_worst_months"),
        },
        "customers": {
            "new_customers_by_month": _series(cr.get("new_customers_by_month"), "new_customers"),
            "active_customers_by_month": _series(cr.get("active_customers_by_month"), "active_customers"),
        },
        "marketing": {
            "spend_by_channel": _series(mk.get("spend_by_channel"), "spend"),
            "revenue_by_channel": _series(mk.get("revenue_by_channel"), "revenue"),
            "roi_by_channel": _frame(mk.get("roi_by_channel"), "channel"),
            "best_worst_channel": mk.get("best_worst_channel"),
        } if mk else None,
        "products": {
            "best_selling": _series(pp.get("best_selling_products"), "revenue"),
            "slow_moving": _series(pp.get("slow_moving_products"), "revenue"),
            "units_sold": _series(pp.get("units_sold_by_product"), "units"),
            "revenue_by_category": _series(pp.get("revenue_by_category"), "revenue"),
        } if pp else None,
        "operations": {
            "cost_to_revenue_ratio_pct": oe.get("cost_to_revenue_ratio_pct"),
            "cost_ratio_by_category": _frame(oe.get("cost_ratio_by_category"), "category"),
        },
        "financial": {
            "overall_profit_margin_pct": fh.get("overall_profit_margin_pct"),
            "monthly_profit": _frame(fh.get("monthly_profit"), "period"),
        },
        "verdict": res["recommendation_report"]["overall_verdict"],
        "recommendations": res["recommendation_report"]["recommendations"],
        "skipped": res["skip_notes"],
        "growth_trend_summary": rs.get("growth_trend_summary"),
        "best_worst_weeks": rs.get("best_worst_weeks"),
        "returning_customer_rate": cr.get("returning_customer_rate"),
        "dropoff_alert": cr.get("dropoff_alert"),
        "profit_margin_health": fh.get("profit_margin_health"),
        "cash_flow": fh.get("cash_flow"),
        "revenue_per_employee": oe.get("revenue_per_employee"),
        "high_cost_category_flags": oe.get("high_cost_category_flags"),
        "negative_margin_months": oe.get("negative_margin_months"),
        "cleaning_report": {k: v for k, v in res["cleaning_report"].items() if k in ("duplicate_rows_removed", "invalid_dates_removed", "rows_remaining")},
    }


def run_dashboard_pipeline(df: pd.DataFrame, tmpdir: str) -> dict:
    """quantora_dashboard — Modules 1-9 (validation, cleaning, KPIs, STL trend &
    seasonality, Isolation Forest anomalies, aggregation, visualisation, alerts)."""
    from pipelines.quantora_dashboard.Module_9.live_refresh_alerting import run_refresh_pipeline

    path = to_pipeline_csv(df, DASHBOARD_HEADERS, os.path.join(tmpdir, "dashboard.csv"))
    res = run_refresh_pipeline(path)
    tr = res["trend_results"]
    trend = []
    if res["trend_available"] and isinstance(tr, pd.DataFrame):
        for ts, row in tr.iterrows():
            trend.append({"period": str(pd.Timestamp(ts).to_period("M")), "actual": row["actual_revenue"],
                          "trend": row["trend"], "seasonal": row["seasonal"], "residual": row["residual"]})
    ad = res["anomaly_data"]
    flagged = []
    if isinstance(ad, pd.DataFrame) and "anomaly" in ad.columns:
        cols = [c for c in ("date", "order_id", "customer", "product", "category", "region", "sales", "profit", "anomaly_score") if c in ad.columns]
        top = ad[ad["anomaly"]].sort_values("anomaly_score" if "anomaly_score" in ad.columns else "sales").head(30)
        for row in top[cols].to_dict(orient="records"):
            if "date" in row and row["date"] is not None:
                row["date"] = str(pd.Timestamp(row["date"]).date())
            flagged.append(row)
    k = res["kpis"]
    return {
        "status": res["status"],
        "kpis": {"total_revenue": k.get("total_revenue"), "profit_margin": k.get("profit_margin"),
                 "average_order_value": k.get("average_order_value"), "customer_count": k.get("customer_count")},
        "trend_available": res["trend_available"],
        "trend_decomposition": trend,
        "anomaly_summary": res["anomaly_summary"],
        "anomalies": flagged,
        "alerts": res["alerts"],
        "method": "STL decomposition (statsmodels, 12-month period) and Isolation Forest (scikit-learn, 5% contamination).",
    }


def analyze(raw: pd.DataFrame, currency_symbol: str = "", extras: dict | None = None) -> dict:
    t0 = time.time()
    extras = dict(extras or {})
    df, info = to_canonical(raw)
    # Supporting sheets only count for the period the transactions cover
    start, end = df["date"].min().to_period("M").start_time, df["date"].max()
    for key, label in (("expenses", "Operating expenses"), ("marketing", "Marketing campaigns")):
        sheet = extras.get(key)
        if sheet is not None and "date" in sheet:
            inside = sheet[(sheet["date"] >= start) & (sheet["date"] <= end)]
            if len(inside) < len(sheet):
                info.setdefault("derived", []).append(
                    f"{label}: used {len(inside)} of {len(sheet)} rows that fall inside the sales period "
                    f"({start.date()} – {end.date()}).")
            if len(inside):
                extras[key] = inside
            else:
                extras.pop(key)
    errors: list[dict] = []

    profile = _section("Data profile", analysis.data_profile, raw, df, info, errors=errors)
    s = _section("Summary", analysis.summary, df, extras, errors=errors)
    sales = _section("Sales", analysis.sales_performance, df, errors=errors)
    prod = _section("Products", analysis.product_performance, df, errors=errors)
    inv = _section("Inventory", analysis.inventory, df, errors=errors)
    mkt = _section("Marketing", analysis.marketing, df, extras, errors=errors)
    cust = _section("Customers", analysis.customers, df, errors=errors)
    exp = _section("Expenses", analysis.expenses, df, extras, errors=errors)
    fin = _section("Financials", analysis.financials, df, extras, errors=errors)
    comp = _section("Comparison", analysis.comparison, df, errors=errors)

    cm = complete_months(monthly_frame(df))
    fc_rev = _section("Revenue forecast", forecast_series, cm["revenue"], 6, "revenue", errors=errors)
    fc_profit = _section("Profit forecast", forecast_series, cm["profit"], 6, "profit", True, errors=errors) if "profit" in cm else {"available": False, "reason": "No profit or cost data."}
    fc_units = _section("Units forecast", forecast_series, cm["quantity"], 6, "units", errors=errors) if "quantity" in cm and cm["quantity"].sum() > 0 else {"available": False, "reason": "No quantity column."}
    demand = _section("Product demand", product_demand, df, errors=errors)
    forecast = {"revenue": fc_rev, "profit": fc_profit, "units": fc_units,
                "products": demand if isinstance(demand, list) else []}

    with tempfile.TemporaryDirectory() as tmp:
        growth_pl = _section("existing_business_analysis pipeline", run_growth_pipeline, df, tmp, errors=errors)
        dash_pl = _section("quantora_dashboard pipeline", run_dashboard_pipeline, df, tmp, errors=errors)
    anomalies = dash_pl.get("anomaly_summary") if isinstance(dash_pl, dict) else None

    health = _section("Health score", advisor.health_score, s, sales, prod, inv, cust, exp, fin, mkt, anomalies, errors=errors)
    risks = _section("Risks", advisor.risk_register, s, sales, prod, inv, cust, exp, fin, mkt, anomalies, fc_rev, currency_symbol, errors=errors)
    actions = _section("Action plan", advisor.action_plan, s, prod, inv, cust, exp, mkt, risks if isinstance(risks, dict) else {}, fc_rev, currency_symbol, fin, errors=errors)
    insights = _section("Insights", advisor.automated_insights, s, sales, prod, exp, comp, mkt, fc_rev, currency_symbol, errors=errors)

    if isinstance(profile, dict):
        profile["source_sheet"] = extras.get("sheet_used")
        profile["supporting_sheets"] = extras.get("supporting_sheets", [])
    return jsonable({
        "engine_version": ENGINE_VERSION,
        "generated_at": pd.Timestamp.now().isoformat(timespec="seconds"),
        "runtime_seconds": round(time.time() - t0, 2),
        "data_profile": profile,
        "summary": s,
        "health": health,
        "risks": risks,
        "sales": sales,
        "products": prod,
        "inventory": inv,
        "marketing": mkt,
        "customers": cust,
        "expenses": exp,
        "financials": fin,
        "forecast": forecast,
        "comparison": comp,
        "actions": actions if isinstance(actions, list) else [],
        "insights": insights if isinstance(insights, list) else [],
        "pipelines": {"existing_business_analysis": growth_pl, "quantora_dashboard": dash_pl},
        "section_errors": errors,
    })


def analyze_bytes(raw_bytes: bytes, filename: str, currency_symbol: str = "",
                  supplementary: tuple[bytes, str] | None = None) -> dict:
    """Entry point for uploads: handles CSV, Excel (multi-sheet) and JSON.

    `supplementary` is an optional second file (e.g. the original workbook)
    whose expense / marketing / product sheets enrich the analysis.
    """
    tx, extras = split_workbook(read_any(raw_bytes, filename))
    if supplementary:
        try:
            _, sup = split_workbook(read_any(*supplementary))
            for k in ("expenses", "marketing"):
                if k in sup and k not in extras:
                    extras[k] = sup[k]
            if "products" in sup:
                tx = apply_catalogue(tx, sup["products"])
            extras.setdefault("supporting_sheets", []).extend(sup.get("supporting_sheets", []))
        except Exception:
            pass
    return analyze(tx, currency_symbol, extras)
