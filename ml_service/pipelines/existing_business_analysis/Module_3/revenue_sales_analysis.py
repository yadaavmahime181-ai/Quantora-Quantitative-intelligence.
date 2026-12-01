
# Module 3: Revenue & Sales Analysis
# 3.1 Total Revenue Calculation | 3.2 Growth Trend
# 3.3 Best & Worst Periods

import pandas as pd


# 3.1 Total Revenue Calculation
def calculate_total_revenue(data, start_date=None, end_date=None):
    """Adds up all the money earned in a chosen time period.
    Leave start_date/end_date as None to total the whole dataset."""
    filtered = data.copy()

    if start_date is not None:
        filtered = filtered[filtered["date"] >= pd.to_datetime(start_date)]

    if end_date is not None:
        filtered = filtered[filtered["date"] <= pd.to_datetime(end_date)]

    return float(filtered["revenue"].sum())


def calculate_monthly_revenue(data):
    monthly_revenue = (
        data.groupby(data["date"].dt.to_period("M"))["revenue"]
        .sum()
        .sort_index()
    )
    return monthly_revenue


# 3.2 Growth Trend
def calculate_mom_growth(data):
    """Compares this month to last month."""
    monthly_revenue = calculate_monthly_revenue(data)
    return (monthly_revenue.pct_change() * 100).round(2)


def calculate_yoy_growth(data):
    """Compares this year to last year."""
    monthly_revenue = calculate_monthly_revenue(data)
    return (monthly_revenue.pct_change(periods=12) * 100).round(2)


def describe_growth_trend(data):
    """Turns the MoM growth numbers into a plain-words verdict:
    increasing, decreasing, or holding steady."""
    mom_growth = calculate_mom_growth(data).dropna()

    if mom_growth.empty:
        return "Not enough months of data yet to tell a trend."

    recent = mom_growth.tail(3)
    average_recent_growth = recent.mean()

    if average_recent_growth > 2:
        return f"Sales are trending up (avg {average_recent_growth:.1f}% month-over-month over the last {len(recent)} months)."
    if average_recent_growth < -2:
        return f"Sales are trending down (avg {average_recent_growth:.1f}% month-over-month over the last {len(recent)} months)."
    return "Sales have been roughly steady over the last few months."


# 3.3 Best & Worst Periods
def find_best_worst_months(data):
    monthly_revenue = calculate_monthly_revenue(data)

    if monthly_revenue.empty:
        return {"best_month": None, "worst_month": None}

    return {
        "best_month": {
            "period": str(monthly_revenue.idxmax()),
            "revenue": float(monthly_revenue.max())
        },
        "worst_month": {
            "period": str(monthly_revenue.idxmin()),
            "revenue": float(monthly_revenue.min())
        }
    }


def find_best_worst_weeks(data):
    weekly_revenue = (
        data.groupby(data["date"].dt.to_period("W"))["revenue"]
        .sum()
        .sort_index()
    )

    if weekly_revenue.empty:
        return {"best_week": None, "worst_week": None}

    return {
        "best_week": {
            "period": str(weekly_revenue.idxmax()),
            "revenue": float(weekly_revenue.max())
        },
        "worst_week": {
            "period": str(weekly_revenue.idxmin()),
            "revenue": float(weekly_revenue.min())
        }
    }


# Complete Revenue & Sales Analysis (Module 3 end to end)
def analyze_revenue_and_sales(data):
    return {
        "total_revenue": calculate_total_revenue(data),
        "monthly_revenue": calculate_monthly_revenue(data),
        "mom_growth": calculate_mom_growth(data),
        "yoy_growth": calculate_yoy_growth(data),
        "growth_trend_summary": describe_growth_trend(data),
        "best_worst_months": find_best_worst_months(data),
        "best_worst_weeks": find_best_worst_weeks(data)
    }
