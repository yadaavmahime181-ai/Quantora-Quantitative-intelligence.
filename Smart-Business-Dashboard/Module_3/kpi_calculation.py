# 1. Import Libraries
import pandas as pd


# 2. Total Revenue
def calculate_total_revenue(data):
    total_revenue = data["sales"].sum()
    return total_revenue


# 3. Sales by Category
def calculate_sales_by_category(data):
    if "category" not in data.columns:
        return None

    sales_by_category = data.groupby("category")["sales"].sum()
    return sales_by_category


# 4. Sales by Region
def calculate_sales_by_region(data):
    if "region" not in data.columns:
        return None

    sales_by_region = data.groupby("region")["sales"].sum()
    return sales_by_region


# 5. Customer Count
def calculate_customer_count(data):
    if "customer" not in data.columns:
        return None

    customer_count = data["customer"].nunique()
    return customer_count


# 6. Profit Margin
def calculate_profit_margin(data):
    if "profit" not in data.columns:
        return None

    if data["profit"].isna().any():
        return None

    total_sales = data["sales"].sum()
    total_profit = data["profit"].sum()

    if total_sales == 0:
        return None

    profit_margin = (total_profit / total_sales) * 100
    return profit_margin


# 7. Average Order Value
def calculate_average_order_value(data):
    if "order_id" not in data.columns:
        return None

    if data["order_id"].isna().any():
        return None

    total_sales = data["sales"].sum()
    total_orders = data["order_id"].nunique()

    if total_orders == 0:
        return None

    average_order_value = total_sales / total_orders
    return average_order_value


# 8. Monthly Revenue
def calculate_monthly_revenue(data):
    monthly_revenue = data.groupby(
        data["date"].dt.to_period("M")
    )["sales"].sum()

    return monthly_revenue


# 9. MoM Growth
def calculate_mom_growth(data):
    monthly_revenue = calculate_monthly_revenue(data)
    mom_growth = monthly_revenue.pct_change() * 100
    return mom_growth


# 10. YoY Growth
def calculate_yoy_growth(data):
    monthly_revenue = calculate_monthly_revenue(data)
    yoy_growth = monthly_revenue.pct_change(
        periods=12
    ) * 100
    return yoy_growth


# 11. Rolling Average
def calculate_rolling_average(data):
    monthly_revenue = calculate_monthly_revenue(data)
    rolling_average = monthly_revenue.rolling(
        window=3
    ).mean()
    return rolling_average


# 12. Calculate All KPIs
def calculate_all_kpis(data):
    kpis = {
        "total_revenue": calculate_total_revenue(data),
        "sales_by_category": calculate_sales_by_category(data),
        "sales_by_region": calculate_sales_by_region(data),
        "customer_count": calculate_customer_count(data),
        "profit_margin": calculate_profit_margin(data),
        "average_order_value": calculate_average_order_value(data),
        "monthly_revenue": calculate_monthly_revenue(data),
        "mom_growth": calculate_mom_growth(data),
        "yoy_growth": calculate_yoy_growth(data),
        "rolling_average": calculate_rolling_average(data)
    }

    return kpis