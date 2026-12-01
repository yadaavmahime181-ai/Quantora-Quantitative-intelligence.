# 1. Import Libraries
import pandas as pd


# 2. Min-Max Normalization
def min_max_normalize(data):
    data = pd.Series(data, dtype="float64")

    if data.empty:
        raise ValueError("Data is empty.")

    if data.isna().any():
        raise ValueError("Data contains missing values.")

    minimum = data.min()
    maximum = data.max()

    if maximum == minimum:
        return pd.Series(0.0, index=data.index, name=data.name)

    return (data - minimum) / (maximum - minimum)


# 3. Aggregate KPI Metrics
def aggregate_metrics(metrics):
    if not metrics:
        raise ValueError("Metrics dictionary is empty.")

    numeric_metrics = {}

    for name, value in metrics.items():
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            numeric_metrics[name] = value

    if not numeric_metrics:
        raise ValueError("No numeric metrics available.")

    aggregated_data = pd.Series(numeric_metrics, dtype="float64")

    return pd.DataFrame({
        "original_value": aggregated_data,
        "normalized_value": min_max_normalize(aggregated_data)
    })


# 4. Aggregate Module Outputs
def aggregate_module_outputs(kpis, trend_results, anomaly_summary):
    if not isinstance(kpis, dict):
        raise TypeError("KPIs must be a dictionary.")

    if not isinstance(trend_results, pd.DataFrame):
        raise TypeError("Trend results must be a DataFrame.")

    if not isinstance(anomaly_summary, dict):
        raise TypeError("Anomaly summary must be a dictionary.")

    module_outputs = {
        "kpis": {},
        "trend": {},
        "anomalies": {}
    }

    for name, value in kpis.items():
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            module_outputs["kpis"][name] = value

    if "actual_revenue" in trend_results.columns:
        module_outputs["trend"]["latest_actual_revenue"] = (
            trend_results["actual_revenue"].iloc[-1]
            if not trend_results.empty else None
        )

    if "trend" in trend_results.columns:
        module_outputs["trend"]["latest_trend"] = (
            trend_results["trend"].iloc[-1]
            if not trend_results.empty else None
        )

    for name, value in anomaly_summary.items():
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            module_outputs["anomalies"][name] = value

    return module_outputs


# 5. Normalize KPI Metrics
def normalize_module_kpis(module_outputs):
    kpis = module_outputs.get("kpis", {})

    if not kpis:
        return pd.DataFrame(columns=["original_value", "normalized_value"])

    return aggregate_metrics(kpis)
