# 1. Import Libraries
import pandas as pd 
from Module_1.data_ingestion import ingest_data
from Module_1.data_validation import validate_data
from Module_2.data_cleaning import clean_data
from Module_3.kpi_calculation import calculate_all_kpis
from Module_4.trend_seasonality import analyze_trend_seasonality
from Module_5.anomaly_detection import (
    detect_anomalies,
    detect_anomalies_zscore,
    generate_anomaly_summary
)
from Module_6.cross_module_aggregator import (
    aggregate_module_outputs,
    normalize_module_kpis
)

from Module_7.personalization_filtering import filter_data, get_filter_options
from Module_8.visualization_rendering import prepare_visualization_data

from Module_9.live_refresh_alerting import (
    refresh_data,
    generate_alerts,
    get_refresh_status
)
# 2. Dataset Path
file = "dataset/train.csv"


# 3. Module 1 - Data Ingestion
data = ingest_data(file)

print("\nModule 1 - Data Ingestion")
print(data.head())
print(data.columns.tolist())


# 4. Module 1 - Data Validation
validation_output = validate_data(data)

print("\nModule 1 - Data Validation")
print(validation_output["validation_status"])
print(validation_output["validation_results"])


# 5. Module 2 - Data Cleaning
cleaned_data, cleaning_results = clean_data(data)

print("\nModule 2 - Data Cleaning")
print(cleaned_data.head())
print(cleaning_results)


# 6. Module 3 - KPI Aggregation
kpis = calculate_all_kpis(cleaned_data)

print("\nModule 3 - KPI Aggregation")

print("\nTotal Revenue:")
print(kpis["total_revenue"])

print("\nSales by Category:")
print(kpis["sales_by_category"])

print("\nSales by Region:")
print(kpis["sales_by_region"])

print("\nCustomer Count:")
print(kpis["customer_count"])

print("\nProfit Margin:")
print(kpis["profit_margin"])

print("\nAverage Order Value:")
print(kpis["average_order_value"])

print("\nMonthly Revenue:")
print(kpis["monthly_revenue"])

print("\nMoM Growth:")
print(kpis["mom_growth"])

print("\nYoY Growth:")
print(kpis["yoy_growth"])

print("\nRolling Average:")
print(kpis["rolling_average"])
# 13. Module 4 - Trend and Seasonality Analysis
monthly_revenue = kpis["monthly_revenue"]

trend_results = analyze_trend_seasonality(
    monthly_revenue
)

print("\nModule 4 - Trend and Seasonality Analysis")



# 14. Module 4 - Result Validation
print("\nModule 4 - Result Validation")

print("\nTotal Months:")
print(len(trend_results))

print("\nMissing Values:")
print(trend_results.isnull().sum())

print("\nContinuous Monthly Dates:")
expected_months = pd.date_range(
    start=trend_results.index.min(),
    periods=len(trend_results),
    freq="MS"
)
print(trend_results.index.equals(expected_months))

print("\nDecomposition Check:")
reconstructed_revenue = (
    trend_results["trend"]
    + trend_results["seasonal"]
    + trend_results["residual"]
)

difference = (
    trend_results["actual_revenue"]
    - reconstructed_revenue
).abs()

print("Maximum Difference:", difference.max())
print("Decomposition Valid:", difference.max() < 0.01)



# 15. Module 5 - Anomaly Detection
anomaly_results = detect_anomalies(cleaned_data)

print("\nModule 5 - Anomaly Detection")
print("\nAnomaly Summary:")
print(generate_anomaly_summary(anomaly_results))

print("\nAnomaly Records:")
print(
    anomaly_results.loc[
        anomaly_results["anomaly"],
        ["date", "sales", "anomaly_score"]
    ].head(10).to_string(index=False)
)

# 16. Z-Score Fallback
zscore_results = detect_anomalies_zscore(cleaned_data)

print("\nZ-Score Anomaly Count:")
print(int(zscore_results["anomaly"].sum()))



# 17. Module 6 - Cross-Module Aggregation
module_outputs = aggregate_module_outputs(
    kpis,
    trend_results,
    generate_anomaly_summary(anomaly_results)
)

print("\nModule 6 - Cross-Module Aggregation")
print("\nAggregated Outputs:")
print(module_outputs)

print("\nNormalized KPIs:")
normalized_kpis = normalize_module_kpis(module_outputs)
print(normalized_kpis)

# 18. Module 6 - Result Validation
print("\nModule 6 - Result Validation")
print("KPI Count:", len(normalized_kpis))
print(
    "Normalized Values Within Range:",
    normalized_kpis["normalized_value"].between(0, 1).all()
)
print("Missing Normalized Values:", normalized_kpis["normalized_value"].isna().sum())

# Module 7 - Personalization and Filtering
print("\nModule 7 - Personalization and Filtering")

filter_options = get_filter_options(cleaned_data)
print("\nAvailable Filter Options:")
print(filter_options)

filtered_data = filter_data(cleaned_data, region="West")
print("\nWest Region Filter Results:")
print("Total Records:", len(filtered_data))
print("All Records Match Region:", filtered_data["region"].str.casefold().eq("west").all())

category_data = filter_data(cleaned_data, category="Technology")
print("\nTechnology Category Filter Results:")
print("Total Records:", len(category_data))
print("All Records Match Category:", category_data["category"].str.casefold().eq("technology").all())

date_filtered_data = filter_data(
    cleaned_data,
    start_date="2018-01-01",
    end_date="2018-12-31"
)
print("\n2018 Date Filter Results:")
print("Total Records:", len(date_filtered_data))
print("All Dates Within Range:", pd.to_datetime(date_filtered_data["date"]).between("2018-01-01", "2018-12-31").all())


# Module 7 - Edge Case Validation
print("\nModule 7 - Edge Case Validation")

combined_data = filter_data(
    cleaned_data,
    region="West",
    category="Technology",
    start_date="2018-01-01",
    end_date="2018-12-31"
)

print("Combined Filter Records:", len(combined_data))
print(
    "Combined Filters Correct:",
    (
        combined_data["region"].str.casefold().eq("west").all()
        and combined_data["category"].str.casefold().eq("technology").all()
        and pd.to_datetime(combined_data["date"]).between(
            "2018-01-01", "2018-12-31"
        ).all()
    )
)

try:
    filter_data(
        cleaned_data,
        start_date="2019-12-31",
        end_date="2018-01-01"
    )
except ValueError as error:
    print("Invalid Date Range Handled:", str(error))


# Module 8 - Visualization Rendering
print("\nModule 8 - Visualization Rendering")

visualization_data = prepare_visualization_data(
    kpis,
    trend_results,
    generate_anomaly_summary(anomaly_results)
)

print("\nRevenue Chart Data Points:", len(visualization_data["revenue_chart"]["data"]))
print("Category Chart Data Points:", len(visualization_data["category_chart"]["data"]))
print("Region Chart Data Points:", len(visualization_data["region_chart"]["data"]))
print("Anomaly Chart Data Points:", len(visualization_data["anomaly_chart"]["data"]))
print("Trend Chart Data Points:", len(visualization_data["trend_chart"]["data"]))

print("\nModule 8 - Result Validation")
print("All Chart Configurations Created:", len(visualization_data) == 5)
print("Monthly Revenue Points Valid:", len(visualization_data["revenue_chart"]["data"]) == 48)
print("Category Data Valid:", len(visualization_data["category_chart"]["data"]) == 3)
print("Region Data Valid:", len(visualization_data["region_chart"]["data"]) == 4)
print("Trend Data Valid:", len(visualization_data["trend_chart"]["data"]) == 48)



# Module 9 - Live Refresh and Alerting
print("\nModule 9 - Live Refresh and Alerting")

refresh_result = refresh_data("dataset/train.csv")
refresh_status = get_refresh_status(refresh_result)

print("\nRefresh Status:")
print(refresh_status)

anomaly_summary = generate_anomaly_summary(anomaly_results)
alerts = generate_alerts(anomaly_summary)

print("\nGenerated Alerts:")
print(alerts)

print("\nModule 9 - Result Validation")
print("Refresh Successful:", refresh_result["status"] == "success")
print("Record Count Valid:", refresh_result["record_count"] == len(cleaned_data))
print("Refresh Timestamp Available:", refresh_status["refreshed_at"] is not None)
print("Alerts Generated:", len(alerts) > 0)
print("Alert Structure Valid:", all(
    {"type", "severity", "message"}.issubset(alert.keys())
    for alert in alerts
))
