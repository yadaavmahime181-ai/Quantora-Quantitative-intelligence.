
# Module 8: Financial Health
# 8.1 Profit Margin | 8.2 Cash Flow Check

import pandas as pd


def _requires_cost(data):
    if "cost" not in data.columns:
        raise ValueError(
            "Cost / Expense Amount column is required for financial "
            "health analysis."
        )


# 8.1 Profit Margin
def calculate_overall_profit_margin(data):
    """Calculates how much profit is left after all costs are paid,
    shown as a simple percentage."""
    _requires_cost(data)

    total_revenue = data["revenue"].sum()
    total_cost = data["cost"].sum()

    if total_revenue == 0:
        return None

    total_profit = total_revenue - total_cost
    return round((total_profit / total_revenue) * 100, 2)


def calculate_monthly_profit(data):
    _requires_cost(data)

    monthly = data.groupby(data["date"].dt.to_period("M"))[["revenue", "cost"]].sum()
    monthly["profit"] = monthly["revenue"] - monthly["cost"]
    monthly["profit_margin_pct"] = (
        (monthly["profit"] / monthly["revenue"]) * 100
    ).round(2)

    return monthly


def rate_profit_margin_health(profit_margin_pct):
    """Turns the raw percentage into a plain-words health rating."""
    if profit_margin_pct is None:
        return "Unknown - cost data not available."

    if profit_margin_pct >= 20:
        return "Healthy - the business is keeping a strong share of what it earns."
    if profit_margin_pct >= 10:
        return "Okay - profit margin is reasonable but has room to improve."
    if profit_margin_pct >= 0:
        return "Thin - the business is barely profitable; costs need attention."
    return "Unhealthy - the business is currently losing money overall."


# 8.2 Cash Flow Check
def check_cash_flow(data):
    """Checks if money coming in is enough to cover money going out,
    so the business doesn't run out of cash."""
    _requires_cost(data)

    monthly_profit = calculate_monthly_profit(data)

    positive_months = int((monthly_profit["profit"] > 0).sum())
    negative_months = int((monthly_profit["profit"] <= 0).sum())
    total_months = len(monthly_profit)

    latest_month = monthly_profit.index[-1] if total_months else None
    latest_profit = (
        float(monthly_profit["profit"].iloc[-1]) if total_months else None
    )

    if latest_profit is None:
        status = "No data available."
    elif latest_profit >= 0:
        status = (
            f"Cash flow is currently positive: revenue covered costs in "
            f"{latest_month} with {latest_profit:,.2f} left over."
        )
    else:
        status = (
            f"Cash flow is currently negative: costs exceeded revenue in "
            f"{latest_month} by {abs(latest_profit):,.2f}."
        )

    return {
        "status": status,
        "positive_months": positive_months,
        "negative_months": negative_months,
        "total_months": total_months
    }


# Complete Financial Health Analysis (Module 8 end to end)
def analyze_financial_health(data):
    profit_margin = calculate_overall_profit_margin(data)

    return {
        "overall_profit_margin_pct": profit_margin,
        "profit_margin_health": rate_profit_margin_health(profit_margin),
        "monthly_profit": calculate_monthly_profit(data),
        "cash_flow": check_cash_flow(data)
    }
