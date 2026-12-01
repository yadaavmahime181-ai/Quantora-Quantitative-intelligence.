
# Module 9 (pipeline glue): runs Modules 1-8 end to end on an
# uploaded file, then hands the combined results to the AI
# Recommendation Engine (9.1 / 9.2).

from ..Module_1.data_ingestion import ingest_data
from ..Module_2.data_cleaning import clean_data
from ..Module_3.revenue_sales_analysis import analyze_revenue_and_sales
from ..Module_4.customer_retention import analyze_customer_growth_and_retention
from ..Module_5.marketing_performance import analyze_marketing_performance
from ..Module_6.product_performance import analyze_product_performance
from ..Module_7.operational_efficiency import analyze_operational_efficiency
from ..Module_8.financial_health import analyze_financial_health
from ..Module_9.recommendation_engine import generate_recommendation_report


# Runs an analysis module only if the data it needs is present,
# so one missing optional column (e.g. no marketing data) doesn't
# break the whole report.
def _run_if_possible(label, analysis_function, data):
    try:
        return analysis_function(data), None
    except ValueError as error:
        return {}, f"{label} skipped: {error}"


def run_full_analysis(file_path):
    ingestion_result = ingest_data(file_path)
    raw_data = ingestion_result["data"]

    cleaned_data, cleaning_report = clean_data(raw_data)

    module_results = {}
    skip_notes = []

    revenue_sales, note = _run_if_possible(
        "Revenue & Sales Analysis", analyze_revenue_and_sales, cleaned_data
    )
    module_results["revenue_sales"] = revenue_sales
    if note:
        skip_notes.append(note)

    customer_retention, note = _run_if_possible(
        "Customer Growth & Retention", analyze_customer_growth_and_retention, cleaned_data
    )
    module_results["customer_retention"] = customer_retention
    if note:
        skip_notes.append(note)

    marketing_performance, note = _run_if_possible(
        "Marketing Performance", analyze_marketing_performance, cleaned_data
    )
    module_results["marketing_performance"] = marketing_performance
    if note:
        skip_notes.append(note)

    product_performance, note = _run_if_possible(
        "Product Performance", analyze_product_performance, cleaned_data
    )
    module_results["product_performance"] = product_performance
    if note:
        skip_notes.append(note)

    operational_efficiency, note = _run_if_possible(
        "Operational Efficiency", analyze_operational_efficiency, cleaned_data
    )
    module_results["operational_efficiency"] = operational_efficiency
    if note:
        skip_notes.append(note)

    financial_health, note = _run_if_possible(
        "Financial Health", analyze_financial_health, cleaned_data
    )
    module_results["financial_health"] = financial_health
    if note:
        skip_notes.append(note)

    recommendation_report = generate_recommendation_report(module_results)

    return {
        "cleaned_data": cleaned_data,
        "ingestion": {
            "matched_fields": ingestion_result["matched_fields"],
            "missing_optional_fields": ingestion_result["missing_optional_fields"]
        },
        "cleaning_report": cleaning_report,
        "module_results": module_results,
        "recommendation_report": recommendation_report,
        "skip_notes": skip_notes
    }
