import pandas as pd
import pytest

from engine.canonical import DatasetError, match_columns, to_canonical
from engine.common import monthly_frame


def test_alias_priority_prefers_region_over_country_and_category_over_segment():
    m = match_columns(["Country", "Segment", "Region", "Category", "Order Date", "Sales"])
    assert m["region"] == "Region"
    assert m["category"] == "Category"


def test_slash_headers_from_growth_template_are_recognised():
    m = match_columns(["Transaction Date", "Revenue / Sale Amount", "Cost / Expense Amount", "Product / Service Name", "Employee / Staff Count"])
    assert {"date", "sales", "cost", "product", "employee_count"} <= set(m)


def test_unit_cost_is_multiplied_by_quantity_and_profit_derived():
    raw = pd.DataFrame({"Date": ["2026-01-01", "2026-01-02"], "Sales": ["₹1,000", "500"], "Qty": [2, 1], "Unit Cost": [300, 200]})
    df, info = to_canonical(raw)
    assert df["cost"].tolist() == [600, 200]
    assert df["profit"].tolist() == [400, 300]
    assert any("Unit cost × Quantity" in d for d in info["derived"])


def test_rows_without_date_or_sales_are_dropped_and_counted():
    raw = pd.DataFrame({"Date": ["2026-01-01", "not a date", "2026-01-03"], "Sales": [10, 20, None]})
    df, info = to_canonical(raw)
    assert len(df) == 1
    assert info["invalid_dates"] == 1 and info["missing_sales"] == 1


def test_non_business_data_raises_readable_error():
    with pytest.raises(DatasetError, match="No sales / revenue column"):
        to_canonical(pd.DataFrame({"class": ["p", "e"], "cap-shape": ["x", "b"]}))


def test_partial_last_month_is_flagged():
    raw = pd.DataFrame({"Date": pd.date_range("2026-01-01", "2026-03-10", freq="D"), "Sales": 100.0})
    df, _ = to_canonical(raw)
    m = monthly_frame(df)
    assert m["partial"].tolist() == [False, False, True]
