
# Module 4: Customer Growth & Retention
# 4.1 New Customer Count | 4.2 Returning Customer Rate
# 4.3 Customer Drop-off Alert

import pandas as pd


def _requires_customer_id(data):
    if "customer_id" not in data.columns:
        raise ValueError(
            "Customer ID column is required for customer growth and "
            "retention analysis."
        )


# 4.1 New Customer Count
def find_first_purchase_dates(data):
    _requires_customer_id(data)
    return data.groupby("customer_id")["date"].min()


def calculate_new_customers_by_month(data):
    """Counts how many brand-new customers bought something for the
    first time, broken down by month."""
    first_purchase = find_first_purchase_dates(data)
    first_purchase_month = first_purchase.dt.to_period("M")

    new_customers_by_month = (
        first_purchase_month.value_counts().sort_index()
    )
    new_customers_by_month.index = new_customers_by_month.index.astype(str)
    return new_customers_by_month


# 4.2 Returning Customer Rate
def calculate_returning_customer_rate(data):
    """What percentage of old customers came back and bought again."""
    _requires_customer_id(data)

    purchase_counts = data.groupby("customer_id")["date"].count()
    total_customers = len(purchase_counts)

    if total_customers == 0:
        return None

    returning_customers = int((purchase_counts > 1).sum())
    returning_rate = round((returning_customers / total_customers) * 100, 2)

    return {
        "total_customers": total_customers,
        "returning_customers": returning_customers,
        "one_time_customers": total_customers - returning_customers,
        "returning_customer_rate_pct": returning_rate
    }


# 4.3 Customer Drop-off Alert
def calculate_active_customers_by_month(data):
    _requires_customer_id(data)

    monthly_active = (
        data.groupby(data["date"].dt.to_period("M"))["customer_id"]
        .nunique()
        .sort_index()
    )
    return monthly_active


def detect_customer_dropoff(data, drop_threshold_pct=20):
    """Flags if a lot of regular customers have suddenly stopped
    buying - compares active customers this month to last month."""
    monthly_active = calculate_active_customers_by_month(data)

    if len(monthly_active) < 2:
        return {
            "alert": False,
            "message": "Not enough months of data yet to check for drop-off."
        }

    latest_month = monthly_active.index[-1]
    previous_month = monthly_active.index[-2]

    latest_count = monthly_active.iloc[-1]
    previous_count = monthly_active.iloc[-2]

    if previous_count == 0:
        return {"alert": False, "message": "No prior month data to compare."}

    change_pct = round(((latest_count - previous_count) / previous_count) * 100, 2)

    if change_pct <= -drop_threshold_pct:
        return {
            "alert": True,
            "message": (
                f"Active customers dropped {abs(change_pct):.1f}% from "
                f"{previous_month} ({previous_count}) to {latest_month} "
                f"({latest_count}). Several regular customers may have "
                "stopped buying."
            ),
            "change_pct": change_pct
        }

    return {
        "alert": False,
        "message": (
            f"Active customers changed {change_pct:+.1f}% from "
            f"{previous_month} to {latest_month}. No major drop-off."
        ),
        "change_pct": change_pct
    }


# Complete Customer Growth & Retention Analysis (Module 4 end to end)
def analyze_customer_growth_and_retention(data):
    return {
        "new_customers_by_month": calculate_new_customers_by_month(data),
        "returning_customer_rate": calculate_returning_customer_rate(data),
        "active_customers_by_month": calculate_active_customers_by_month(data),
        "dropoff_alert": detect_customer_dropoff(data)
    }
