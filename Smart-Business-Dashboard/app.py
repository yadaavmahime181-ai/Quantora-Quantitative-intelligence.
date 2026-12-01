import pandas as pd
import streamlit as st

from Module_1.data_ingestion import ingest_data
from Module_2.data_cleaning import clean_data
from Module_3.kpi_calculation import calculate_all_kpis
from Module_4.trend_seasonality import analyze_trend_seasonality
from Module_5.anomaly_detection import detect_anomalies, generate_anomaly_summary
from Module_7.personalization_filtering import filter_data
from Module_8.visualization_rendering import prepare_visualization_data
from Module_9.live_refresh_alerting import generate_alerts

DATASET_PATH = "dataset/train.csv"


@st.cache_data
def load_dashboard_data():
    raw_data = ingest_data(DATASET_PATH)
    cleaned_data, cleaning_results = clean_data(raw_data)
    kpis = calculate_all_kpis(cleaned_data)
    trend_results = analyze_trend_seasonality(kpis["monthly_revenue"])
    anomaly_results = detect_anomalies(cleaned_data)
    anomaly_summary = generate_anomaly_summary(anomaly_results)
    visualization_data = prepare_visualization_data(
        kpis,
        trend_results,
        anomaly_summary,
    )
    alerts = generate_alerts(anomaly_summary)

    return {
        "raw_data": raw_data,
        "cleaned_data": cleaned_data,
        "cleaning_results": cleaning_results,
        "kpis": kpis,
        "trend_results": trend_results,
        "anomaly_results": anomaly_results,
        "anomaly_summary": anomaly_summary,
        "visualization_data": visualization_data,
        "alerts": alerts,
    }


st.set_page_config(page_title="Smart Business Dashboard", layout="wide")
st.title("Smart Business Dashboard")

dashboard_data = load_dashboard_data()
with st.sidebar:
    st.header("Filters")
    cleaned_data = dashboard_data["cleaned_data"]

    regions = sorted(cleaned_data["region"].dropna().astype(str).unique().tolist()) if "region" in cleaned_data.columns else []
    categories = sorted(cleaned_data["category"].dropna().astype(str).unique().tolist()) if "category" in cleaned_data.columns else []

    selected_region = st.selectbox("Region", ["All"] + regions)
    selected_category = st.selectbox("Category", ["All"] + categories)

    if selected_region != "All" or selected_category != "All":
        filtered_data = cleaned_data.copy()
        if selected_region != "All":
            filtered_data = filter_data(filtered_data, region=selected_region)
        if selected_category != "All":
            filtered_data = filter_data(filtered_data, category=selected_category)
    else:
        filtered_data = cleaned_data

    st.subheader("Alerts")
    for alert in dashboard_data["alerts"]:
        st.info(f"{alert['severity']}: {alert['message']}")

st.subheader("Overview")
kpis = dashboard_data["kpis"]

metric_cols = st.columns(4)
if "total_revenue" in kpis and kpis["total_revenue"] is not None:
    metric_cols[0].metric("Total Revenue", f"${kpis['total_revenue']:,.2f}")
if "customer_count" in kpis and kpis["customer_count"] is not None:
    metric_cols[1].metric("Customers", f"{kpis['customer_count']:,}")
if "profit_margin" in kpis and kpis["profit_margin"] is not None:
    metric_cols[2].metric("Profit Margin", f"{kpis['profit_margin']:.2f}%")
if "average_order_value" in kpis and kpis["average_order_value"] is not None:
    metric_cols[3].metric("Average Order Value", f"${kpis['average_order_value']:,.2f}")

chart_cols = st.columns(2)
with chart_cols[0]:
    st.subheader("Monthly Revenue")
    revenue_series = pd.Series(kpis["monthly_revenue"].values, index=pd.PeriodIndex(kpis["monthly_revenue"].index, freq="M").to_timestamp())
    st.line_chart(revenue_series)

with chart_cols[1]:
    st.subheader("Trend")
    trend_series = pd.Series(dashboard_data["trend_results"]["trend"].values, index=dashboard_data["trend_results"].index)
    st.line_chart(trend_series)

st.subheader("Sales by category")
if isinstance(kpis.get("sales_by_category"), pd.Series):
    st.bar_chart(kpis["sales_by_category"])

st.subheader("Sales by region")
if isinstance(kpis.get("sales_by_region"), pd.Series):
    st.bar_chart(kpis["sales_by_region"])

st.subheader("Anomaly Summary")
st.json(dashboard_data["anomaly_summary"])

st.subheader("Filtered Data Preview")
st.dataframe(filtered_data.head(20), use_container_width=True)

st.subheader("Dataset Quality")
st.json(dashboard_data["cleaning_results"])
