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
