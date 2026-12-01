
import pandas as pd


def prepare_revenue_chart(monthly_revenue):
    if monthly_revenue is None:
        raise ValueError("Monthly revenue data is required.")

    revenue = pd.Series(monthly_revenue, dtype="float64")

    if revenue.empty:
        raise ValueError("Monthly revenue data is empty.")

    if revenue.isna().any():
        raise ValueError("Monthly revenue contains missing values.")

    return {
        "chart_type": "line",
        "title": "Monthly Revenue Trend",
        "x_label": "Month",
        "y_label": "Revenue",
        "data": [
            {
                "month": str(month),
                "revenue": float(value)
            }
            for month, value in revenue.items()
        ]
    }


def prepare_category_chart(sales_by_category):
    if sales_by_category is None:
        raise ValueError("Category sales data is required.")

    category_data = pd.Series(sales_by_category, dtype="float64")

    if category_data.empty:
        raise ValueError("Category sales data is empty.")

    if category_data.isna().any():
        raise ValueError("Category sales contains missing values.")

    return {
        "chart_type": "bar",
        "title": "Sales by Category",
        "x_label": "Category",
        "y_label": "Sales",
        "data": [
            {
                "category": str(category),
                "sales": float(value)
            }
            for category, value in category_data.items()
        ]
    }


def prepare_region_chart(sales_by_region):
    if sales_by_region is None:
        raise ValueError("Region sales data is required.")

    region_data = pd.Series(sales_by_region, dtype="float64")

    if region_data.empty:
        raise ValueError("Region sales data is empty.")

    if region_data.isna().any():
        raise ValueError("Region sales contains missing values.")

    return {
        "chart_type": "bar",
        "title": "Sales by Region",
        "x_label": "Region",
        "y_label": "Sales",
        "data": [
            {
                "region": str(region),
                "sales": float(value)
            }
            for region, value in region_data.items()
        ]
    }


def prepare_anomaly_chart(anomaly_summary):
    if not isinstance(anomaly_summary, dict):
        raise TypeError("Anomaly summary must be a dictionary.")

    required_keys = ["normal_records", "anomaly_count"]

    if not all(key in anomaly_summary for key in required_keys):
        raise ValueError("Anomaly summary is missing required values.")

    normal_records = anomaly_summary["normal_records"]
    anomaly_count = anomaly_summary["anomaly_count"]

    if normal_records < 0 or anomaly_count < 0:
        raise ValueError("Record counts cannot be negative.")

    return {
        "chart_type": "pie",
        "title": "Normal vs Anomalous Records",
        "data": [
            {"status": "Normal", "count": int(normal_records)},
            {"status": "Anomaly", "count": int(anomaly_count)}
        ]
    }


def prepare_visualization_data(kpis, trend_results, anomaly_summary):
    if not isinstance(kpis, dict):
        raise TypeError("KPIs must be a dictionary.")

    if not isinstance(trend_results, pd.DataFrame):
        raise TypeError("Trend results must be a DataFrame.")

    if not isinstance(anomaly_summary, dict):
        raise TypeError("Anomaly summary must be a dictionary.")

    if "monthly_revenue" not in kpis:
        raise ValueError("Monthly revenue KPI is required.")

    if "sales_by_category" not in kpis:
        raise ValueError("Category sales KPI is required.")

    if "sales_by_region" not in kpis:
        raise ValueError("Region sales KPI is required.")

    if "actual_revenue" not in trend_results.columns:
        raise ValueError("Actual revenue column is required in trend results.")

    monthly_revenue = kpis["monthly_revenue"]

    return {
        "revenue_chart": prepare_revenue_chart(monthly_revenue),
        "category_chart": prepare_category_chart(kpis["sales_by_category"]),
        "region_chart": prepare_region_chart(kpis["sales_by_region"]),
        "anomaly_chart": prepare_anomaly_chart(anomaly_summary),
        "trend_chart": prepare_revenue_chart(
            trend_results["trend"]
        )
    }
