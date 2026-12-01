
# 1. Import Libraries
import pandas as pd
from sklearn.ensemble import IsolationForest


# 2. Isolation Forest Anomaly Detection
def detect_anomalies(data, contamination=0.05):
    if "sales" not in data.columns:
        raise ValueError("Sales column is required.")

    result = data.copy()

    sales_data = result[["sales"]].copy()

    if sales_data["sales"].isna().any():
        raise ValueError("Sales contains missing values.")

    if not pd.api.types.is_numeric_dtype(sales_data["sales"]):
        raise ValueError("Sales must be numeric.")

    if len(sales_data) < 2:
        raise ValueError("At least 2 records are required.")

    model = IsolationForest(
        contamination=contamination,
        random_state=42
    )

    predictions = model.fit_predict(sales_data)

    result["anomaly"] = predictions == -1
    result["anomaly_score"] = model.decision_function(
        sales_data
    )

    return result


# 3. Z-Score Fallback Method
def detect_anomalies_zscore(data, threshold=3):
    if "sales" not in data.columns:
        raise ValueError("Sales column is required.")

    result = data.copy()
    sales = pd.to_numeric(result["sales"], errors="coerce")

    if sales.isna().any():
        raise ValueError("Sales contains missing or invalid values.")

    standard_deviation = sales.std()

    if pd.isna(standard_deviation) or standard_deviation == 0:
        result["anomaly"] = False
        result["z_score"] = 0.0
        return result

    z_score = (sales - sales.mean()) / standard_deviation

    result["z_score"] = z_score
    result["anomaly"] = z_score.abs() > threshold

    return result


# 4. Anomaly Summary
def generate_anomaly_summary(data):
    if "anomaly" not in data.columns:
        raise ValueError("Anomaly column is required.")

    total_records = len(data)
    anomaly_count = int(data["anomaly"].sum())
    normal_count = total_records - anomaly_count

    anomaly_percentage = (
        (anomaly_count / total_records) * 100
        if total_records > 0 else 0
    )

    summary = {
        "total_records": total_records,
        "normal_records": normal_count,
        "anomaly_count": anomaly_count,
        "anomaly_percentage": round(anomaly_percentage, 2)
    }

    return summary
