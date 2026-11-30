
# Module 7: Operational Efficiency
# 7.1 Cost Ratios | 7.2 Waste / Inefficiency Flags

import pandas as pd


def _requires_cost(data):
    if "cost" not in data.columns:
        raise ValueError(
            "Cost / Expense Amount column is required for operational "
            "efficiency analysis."
        )


# 7.1 Cost Ratios
def calculate_cost_to_revenue_ratio(data):
    """Compares how much it costs to run the business against how
    much it earns."""
    _requires_cost(data)

    total_revenue = data["revenue"].sum()
    total_cost = data["cost"].sum()

    if total_revenue == 0:
        return None

    return round((total_cost / total_revenue) * 100, 2)


def calculate_cost_ratio_by_category(data):
    _requires_cost(data)

    if "category" not in data.columns:
        return None

    grouped = data.groupby("category")[["revenue", "cost"]].sum()
    grouped["cost_to_revenue_pct"] = (
        (grouped["cost"] / grouped["revenue"]) * 100
    ).round(2)

    return grouped.sort_values("cost_to_revenue_pct", ascending=False)


def calculate_revenue_per_employee(data):
    """Checks productivity, if staff count data is available (optional field)."""
    if "employee_count" not in data.columns:
        return None

    total_revenue = data["revenue"].sum()
    average_staff = data["employee_count"].dropna().mean()

    if pd.isna(average_staff) or average_staff == 0:
        return None

    return round(total_revenue / average_staff, 2)


# 7.2 Waste / Inefficiency Flags
def flag_high_cost_categories(data, threshold_pct=70):
    """Points out areas where money seems to be spent without much
    benefit coming back - cost eating up too much of revenue."""
    cost_ratio_by_category = calculate_cost_ratio_by_category(data)

    if cost_ratio_by_category is None:
        return []

    flagged = cost_ratio_by_category[
        cost_ratio_by_category["cost_to_revenue_pct"] >= threshold_pct
    ]

    return [
        {
            "category": category,
            "cost_to_revenue_pct": float(row["cost_to_revenue_pct"])
        }
        for category, row in flagged.iterrows()
    ]


def flag_negative_margin_months(data):
    """Flags months where total cost exceeded total revenue."""
    _requires_cost(data)

    monthly = data.groupby(data["date"].dt.to_period("M"))[["revenue", "cost"]].sum()
    monthly["profit"] = monthly["revenue"] - monthly["cost"]

    loss_months = monthly[monthly["profit"] < 0]

    return [
        {"period": str(period), "loss": float(abs(row["profit"]))}
        for period, row in loss_months.iterrows()
    ]


# Complete Operational Efficiency Analysis (Module 7 end to end)
def analyze_operational_efficiency(data):
    return {
        "cost_to_revenue_ratio_pct": calculate_cost_to_revenue_ratio(data),
        "cost_ratio_by_category": calculate_cost_ratio_by_category(data),
        "revenue_per_employee": calculate_revenue_per_employee(data),
        "high_cost_category_flags": flag_high_cost_categories(data),
        "negative_margin_months": flag_negative_margin_months(data)
    }
