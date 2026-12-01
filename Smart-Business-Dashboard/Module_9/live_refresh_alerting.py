import pandas as pd
from datetime import datetime
from pathlib import Path

from Module_1.data_ingestion import ingest_data
from Module_2.data_cleaning import clean_data
from Module_3.kpi_calculation import calculate_all_kpis
from Module_4.trend_seasonality import analyze_trend_seasonality
from Module_5.anomaly_detection import (
    detect_anomalies,
    generate_anomaly_summary
)
from Module_6.cross_module_aggregator import aggregate_module_outputs


def refresh_data(file_path):
    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError(f"Dataset not found: {file_path}")

    if not path.is_file():
        raise ValueError(f"Not a valid file: {file_path}")

    suffix = path.suffix.lower()

    if suffix not in {".csv", ".xlsx", ".xls", ".json", ".parquet"}:
        raise ValueError(f"Unsupported file format: {suffix}")

    # M1: Ingest and standardize the source data
    data = ingest_data(path)

    if data.empty:
        raise ValueError("Dataset is empty.")

    return {
        "status": "success",
        "refreshed_at": datetime.now().isoformat(timespec="seconds"),
        "record_count": len(data),
        "columns": data.columns.tolist(),
        "data": data
    }


def generate_alerts(anomaly_summary, anomaly_threshold=5.0):
    if not isinstance(anomaly_summary, dict):
        raise TypeError("Anomaly summary must be a dictionary.")

    required_keys = ["anomaly_count", "anomaly_percentage"]

    for key in required_keys:
        if key not in anomaly_summary:
            raise ValueError(f"Missing anomaly summary field: {key}")

    if not 0 <= anomaly_threshold <= 100:
        raise ValueError("Anomaly threshold must be between 0 and 100.")

    anomaly_count = anomaly_summary["anomaly_count"]
    anomaly_percentage = anomaly_summary["anomaly_percentage"]

    if (
        anomaly_count < 0
        or not 0 <= anomaly_percentage <= 100
    ):
        raise ValueError("Invalid anomaly summary values.")

    if anomaly_count > 0 and anomaly_percentage >= anomaly_threshold:
        return [{
            "type": "anomaly",
            "severity": "warning",
            "message": (
                f"{anomaly_count} anomalies detected "
                f"({anomaly_percentage}% of records)."
            )
        }]

    return [{
        "type": "status",
        "severity": "info",
        "message": "No anomaly alert triggered."
    }]


def get_refresh_status(refresh_result):
    if not isinstance(refresh_result, dict):
        raise TypeError("Refresh result must be a dictionary.")

    return {
        "status": refresh_result.get("status", "unknown"),
        "refreshed_at": refresh_result.get("refreshed_at"),
        "record_count": refresh_result.get("record_count", 0)
    }


def run_refresh_pipeline(file_path, contamination=0.05):
    # M1: Ingestion and schema standardization
    refresh_result = refresh_data(file_path)

    # M2: Clean and validate standardized data
    cleaned_data, cleaning_report = clean_data(
        refresh_result["data"]
    )

    # M3: Calculate KPIs
    kpis = calculate_all_kpis(cleaned_data)

    if "monthly_revenue" not in kpis:
        raise ValueError("Monthly revenue KPI is required.")

    # M4: Analyze trend and seasonality
    trend_results = analyze_trend_seasonality(
        kpis["monthly_revenue"]
    )

    # M5: Detect and summarize anomalies
    anomaly_results = detect_anomalies(
        cleaned_data,
        contamination=contamination
    )

    anomaly_summary = generate_anomaly_summary(
        anomaly_results
    )

    # M6: Aggregate module outputs
    module_outputs = aggregate_module_outputs(
        kpis,
        trend_results,
        anomaly_summary
    )

    # M9: Generate alerts
    alerts = generate_alerts(anomaly_summary)

    return {
        "status": "success",
        "refreshed_at": refresh_result["refreshed_at"],
        "record_count": len(cleaned_data),
        "cleaning_report": cleaning_report,
        "kpis": kpis,
        "trend_results": trend_results,
        "anomaly_summary": anomaly_summary,
        "module_outputs": module_outputs,
        "alerts": alerts
    }
