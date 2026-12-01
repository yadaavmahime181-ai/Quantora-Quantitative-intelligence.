import json

from engine.run import analyze_bytes


def _check_common(r):
    assert r["section_errors"] == []
    json.dumps(r)  # fully JSON-serialisable
    assert 0 <= r["health"]["score"] <= 100
    assert r["data_profile"]["rows_analyzed"] > 0
    assert r["pipelines"]["existing_business_analysis"]["status"] == "ok"
    assert r["pipelines"]["quantora_dashboard"]["status"] in ("success", "completed_with_warnings")


def test_retail_orders_full_analysis(retail_bytes):
    r = analyze_bytes(retail_bytes, "retail.csv", "₹")
    _check_common(r)
    s = r["summary"]
    assert abs(s["gross_profit"] / s["total_revenue"] * 100 - s["gross_margin_pct"]) < 0.1
    assert r["forecast"]["revenue"]["available"]
    assert r["forecast"]["revenue"]["backtest_mape"] is not None
    assert r["products"]["available"] and r["products"]["table"]
    assert r["actions"], "an action plan should be produced"
    assert all(a["priority"] in ("High", "Medium", "Low") for a in r["actions"])


def test_growth_template_runs_marketing_and_staff_analysis(growth_bytes):
    r = analyze_bytes(growth_bytes, "growth.csv", "₹")
    _check_common(r)
    assert r["marketing"]["available_channels"]
    assert r["marketing"]["best_channel"] is not None
    assert r["pipelines"]["existing_business_analysis"]["revenue_per_employee"] is not None


def test_multisheet_workbook_uses_expenses_and_flags_net_loss(workbook_bytes):
    r = analyze_bytes(workbook_bytes, "urbancart.xlsx", "₹")
    _check_common(r)
    used = {s["used_as"] for s in r["data_profile"]["supporting_sheets"]}
    assert {"Operating expenses", "Marketing campaigns", "Product catalogue (names & categories)"} <= used
    assert r["summary"]["net_profit"] < 0
    assert r["financials"]["break_even"]["status"] == "below"
    # a loss-making business must never be graded healthy
    assert r["health"]["score"] < 50
    ids = {x["id"] for x in r["risks"]["items"]}
    assert {"net_loss", "below_break_even"} <= ids
    assert r["actions"][0]["title"] == "Close the break-even gap"


def test_totals_match_raw_data(retail_bytes):
    import io

    import pandas as pd
    raw = pd.read_csv(io.BytesIO(retail_bytes)).dropna(subset=["Sales"]).drop_duplicates()
    r = analyze_bytes(retail_bytes, "retail.csv")
    assert abs(r["summary"]["total_revenue"] - raw["Sales"].sum()) < 1


def test_checkup_exposes_all_pipeline_modules(growth_bytes):
    """The Business check-up tab shows Modules 3-9 of existing_business_analysis."""
    out = analyze_bytes(growth_bytes, "growth.csv")
    pl = out["pipelines"]["existing_business_analysis"]
    assert pl["status"] == "ok"
    assert len(pl["revenue"]["monthly_revenue"]) >= 12
    assert pl["customers"]["new_customers_by_month"]
    assert pl["marketing"]["roi_by_channel"]          # sample has channel + spend
    assert pl["products"]["best_selling"] and pl["products"]["slow_moving"]
    assert pl["operations"]["cost_ratio_by_category"]
    assert pl["financial"]["monthly_profit"]
    assert pl["recommendations"] is not None and pl["verdict"]
    json.dumps(out)  # everything must be JSON-serialisable
