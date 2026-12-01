# 1. Missing Value Validation
def check_missing_values(data):
    missing_values = data.isnull().sum()
    return missing_values


# 2. Duplicate Row Validation
def check_duplicate_rows(data):
    duplicate_values = data.duplicated().sum()
    return duplicate_values


# 3. Invalid Date Validation
def check_invalid_dates(data):
    if "date" in data.columns:
        invalid_dates = data["date"].isna().sum()
    else:
        invalid_dates = 0

    return invalid_dates


# 4. Data Entry Error Validation
def check_data_entry_errors(data):

    data_entry_errors = {}

    if "sales" in data.columns:
        invalid_sales = data["sales"].isna().sum()
    else:
        invalid_sales = 0

    data_entry_errors["invalid_sales"] = invalid_sales

    if "profit" in data.columns:
        invalid_profit = data["profit"].isna().sum()
    else:
        invalid_profit = 0

    data_entry_errors["invalid_profit"] = invalid_profit

    if "order_id" in data.columns:
        invalid_order_id = data["order_id"].isna().sum()
    else:
        invalid_order_id = 0

    data_entry_errors["invalid_order_id"] = invalid_order_id

    return data_entry_errors


# 5. Potential Outlier Detection
def check_outliers(data):

    if "sales" not in data.columns:
        return {
            "lower_bound": None,
            "upper_bound": None,
            "outlier_count": 0
        }

    Q1 = data["sales"].quantile(0.25)
    Q3 = data["sales"].quantile(0.75)
    IQR = Q3 - Q1

    lower_bound = Q1 - 1.5 * IQR
    upper_bound = Q3 + 1.5 * IQR

    outliers = data[
        (data["sales"] < lower_bound)
        |
        (data["sales"] > upper_bound)
    ]

    return {
        "lower_bound": lower_bound,
        "upper_bound": upper_bound,
        "outlier_count": len(outliers)
    }


# 6. Collect Validation Results
def collect_validation_results(data):

    validation_results = {
        "missing_values": check_missing_values(data),
        "duplicate_rows": check_duplicate_rows(data),
        "invalid_dates": check_invalid_dates(data),
        "data_entry_errors": check_data_entry_errors(data),
        "outliers": check_outliers(data)
    }

    return validation_results


# 7. Determine Validation Status
def determine_validation_status(validation_results):

    has_critical_issues = False

    missing_values = validation_results["missing_values"]

    if (
        missing_values.get("date", 0) > 0
        or
        missing_values.get("sales", 0) > 0
    ):
        has_critical_issues = True

    if validation_results["invalid_dates"] > 0:
        has_critical_issues = True

    if (
        validation_results["data_entry_errors"]["invalid_sales"] > 0
    ):
        has_critical_issues = True

    if validation_results["duplicate_rows"] > 0:
        has_critical_issues = True

    if has_critical_issues:
        return "Needs Review"

    return "Validated"


# 8. Create Validation Output
def create_validation_output(data, validation_results):

    validation_status = determine_validation_status(
        validation_results
    )

    validation_output = {
        "data": data,
        "validation_status": validation_status,
        "validation_results": validation_results
    }

    return validation_output


# 9. Complete Data Validation Pipeline
def validate_data(data):

    validation_results = collect_validation_results(
        data
    )

    validation_output = create_validation_output(
        data,
        validation_results
    )

    return validation_output