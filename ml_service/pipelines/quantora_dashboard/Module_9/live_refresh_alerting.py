# 1. Import Libraries
import pandas as pd

from ..Module_1.data_ingestion import ingest_data
from ..Module_2.data_cleaning import clean_data
from ..Module_3.kpi_calculation import calculate_all_kpis
from ..Module_4.trend_seasonality import analyze_trend_seasonality
from ..Module_5.anomaly_detection import (
    detect_anomalies,
    detect_anomalies_zscore,
    generate_anomaly_summary
)
from ..Module_6.cross_module import aggregate_module_outputs
from ..Module_8.visualization import prepare_visualization_data


# 2. Load, Clean and Validate the Raw File
def load_and_clean_data(file_path):
    raw_data = ingest_data(file_path)
    cleaned_data, cleaning_report = clean_data(raw_data)
    return cleaned_data, cleaning_report


# 3. Run the Anomaly Detection Stage
def run_anomaly_stage(cleaned_data):
    try:
        anomaly_data = detect_anomalies(cleaned_data)
    except ValueError:
        # Not enough rows / bad sales column for Isolation Forest,
        # fall back to the simpler z-score method.
        anomaly_data = detect_anomalies_zscore(cleaned_data)

    anomaly_summary = generate_anomaly_summary(anomaly_data)
    return anomaly_data, anomaly_summary


# 4. Run the Trend and Seasonality Stage
def run_trend_stage(kpis):
    monthly_revenue = kpis.get("monthly_revenue")

    try:
        trend_results = analyze_trend_seasonality(monthly_revenue)
        trend_available = True
    except ValueError:
        # Fewer than 12 months of data, or missing months -
        # STL cannot run yet, so fall back to actual revenue only.
        revenue = pd.Series(monthly_revenue, dtype="float64")
        trend_results = pd.DataFrame({
            "actual_revenue": revenue,
            "trend": revenue,
            "seasonal": 0.0,
            "residual": 0.0
        })
        trend_available = False

    return trend_results, trend_available


# 5. Build the Visualization Payload
def build_visualization_payload(kpis, trend_results, anomaly_summary):
    try:
        return prepare_visualization_data(
            kpis, trend_results, anomaly_summary
        )
    except (TypeError, ValueError):
        # Visualization is a convenience output. If an optional
        # KPI (category / region) is missing from this dataset,
        # skip charts rather than failing the whole refresh.
        return None


# 6. Build Alerts From Thresholds
def build_alerts(kpis, cleaning_report, anomaly_summary, trend_available):
    alerts = []

    mom_growth = kpis.get("mom_growth")
    if mom_growth is not None:
        recent_growth = mom_growth.dropna()
        if not recent_growth.empty and recent_growth.iloc[-1] <= -10:
            alerts.append({
                "message": (
                    f"Revenue dropped {abs(recent_growth.iloc[-1]):.1f}% "
                    "compared to last month."
                ),
                "severity": "warning"
            })

    profit_margin = kpis.get("profit_margin")
    if profit_margin is not None and profit_margin < 10:
        alerts.append({
            "message": (
                f"Profit margin is low at {profit_margin:.1f}%. "
                "Review pricing or cost of goods sold."
            ),
            "severity": "warning"
        })

    anomaly_percentage = anomaly_summary.get("anomaly_percentage", 0)
    if anomaly_percentage > 10:
        alerts.append({
            "message": (
                f"{anomaly_percentage:.1f}% of records look unusual "
                "and may need review."
            ),
            "severity": "warning"
        })

    duplicate_rows = cleaning_report.get("duplicate_rows", 0)
    if duplicate_rows > 0:
        alerts.append({
            "message": (
                f"{duplicate_rows} duplicate record(s) were found and "
                "removed during cleaning."
            ),
            "severity": "warning"
        })

    if not trend_available:
        alerts.append({
            "message": (
                "Trend and seasonality needs at least 12 months of "
                "data. Showing actual revenue only for now."
            ),
            "severity": "warning"
        })

    if not alerts:
        alerts.append({
            "message": "No unusual activity detected. Everything looks normal.",
            "severity": "success"
        })

    return alerts


# 7. Determine Overall Pipeline Status
def determine_pipeline_status(cleaning_report):
    remaining_missing = cleaning_report["missing_values"].sum()
    remaining_duplicates = cleaning_report["duplicate_rows"]

    if remaining_missing == 0 and remaining_duplicates == 0:
        return "success"

    return "completed_with_warnings"


# 8. Full Refresh Pipeline
def run_refresh_pipeline(file_path):
    cleaned_data, cleaning_report = load_and_clean_data(file_path)

    kpis = calculate_all_kpis(cleaned_data)
    trend_results, trend_available = run_trend_stage(kpis)
    anomaly_data, anomaly_summary = run_anomaly_stage(cleaned_data)

    cross_module_output = aggregate_module_outputs(
        kpis, trend_results, anomaly_summary
    )

    visualization_data = build_visualization_payload(
        kpis, trend_results, anomaly_summary
    )

    alerts = build_alerts(
        kpis, cleaning_report, anomaly_summary, trend_available
    )

    status = determine_pipeline_status(cleaning_report)

    pipeline_result = {
        "status": status,
        "cleaned_data": cleaned_data,
        "cleaning_report": cleaning_report,
        "kpis": kpis,
        "trend_results": trend_results,
        "trend_available": trend_available,
        "anomaly_data": anomaly_data,
        "anomaly_summary": anomaly_summary,
        "cross_module_output": cross_module_output,
        "visualization_data": visualization_data,
        "alerts": alerts
    }

    return pipeline_result
