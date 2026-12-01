import numpy as np
import pandas as pd
import pytest

from engine.feasibility import evaluate
from engine.forecast import forecast_series


def test_forecast_recovers_linear_trend():
    idx = pd.period_range("2024-01", periods=24, freq="M")
    s = pd.Series(1000 + 50 * np.arange(24), index=idx, dtype=float)
    fc = forecast_series(s, horizon=3)
    assert fc["available"]
    assert abs(fc["forecast"][0]["value"] - 2200) < 60
    assert fc["forecast"][0]["lower"] <= fc["forecast"][0]["value"] <= fc["forecast"][0]["upper"]


def test_forecast_needs_six_months():
    s = pd.Series([1.0, 2, 3], index=pd.period_range("2024-01", periods=3, freq="M"))
    assert forecast_series(s)["available"] is False


def test_feasibility_break_even_math():
    r = evaluate({"business_type": "cafe", "avg_price": 200, "avg_unit_cost": 80, "expected_monthly_units": 3000,
                  "monthly_rent": 60000, "monthly_salaries": 60000, "investment_budget": 1500000, "country": "India"})
    f = r["financials"]
    assert f["monthly_fixed_costs"] == 120000
    assert f["break_even_units_per_month"] == 1000          # 120000 / (200 - 80)
    assert 0 <= r["feasibility"]["score"] <= 100
    assert set(f["scenarios"]) == {"conservative", "moderate", "optimistic"}


def test_feasibility_flags_unviable_plan():
    r = evaluate({"business_type": "restaurant", "avg_price": 100, "avg_unit_cost": 95, "expected_monthly_units": 500,
                  "monthly_rent": 200000, "investment_budget": 100000})
    titles = {x["title"] for x in r["risks"]["items"]}
    assert "Cash runs out before profitability" in titles
    assert r["feasibility"]["score"] < 50


def test_feasibility_requires_a_price():
    with pytest.raises(ValueError):
        evaluate({"business_type": "cafe"})
