# 1. Import Libraries
import pandas as pd

from Module_1.data_validation import (
    check_missing_values,
    check_duplicate_rows,
    check_invalid_dates,
    check_data_entry_errors,
    check_outliers
)


# 2. Missing Value Cleaning

def get_missing_value_info(data):
    missing_values = check_missing_values(data)
    return missing_values


def handle_missing_values(data, missing_values):
    cleaned_data = data.copy()

    missing_percentage = (
        missing_values / len(data) * 100
    ).round(2)

    deletion_threshold = 5

    required_fields = [
        "date",
        "sales"
    ]

    required_missing = missing_percentage[
        required_fields
    ]

    if required_missing.sum() > 0:
        if required_missing.max() <= deletion_threshold:
            cleaned_data = cleaned_data.dropna(
                subset=required_fields
            )

    optional_missing = missing_percentage.drop(
        labels=required_fields,
        errors="ignore"
    )

    low_missing_optional = optional_missing[
        optional_missing <= deletion_threshold
    ]

    categorical_columns = cleaned_data.select_dtypes(
        include=[
            "object",
            "string",
            "category"
        ]
    ).columns

    for column in low_missing_optional.index:

        if (
            column in categorical_columns
            and column not in {"order_id", "customer", "time"}
        ):
            mode_value = cleaned_data[column].mode()

            if not mode_value.empty:
                cleaned_data[column] = (
                    cleaned_data[column]
                    .fillna(mode_value.iloc[0])
                )

    return cleaned_data


def verify_missing_values(cleaned_data):
    missing_values_after = check_missing_values(
        cleaned_data
    )
    return missing_values_after


# 3. Duplicate Data Cleaning

def get_duplicate_info(data):
    duplicate_values = check_duplicate_rows(data)
    return duplicate_values


def handle_duplicate_records(data, duplicate_values):
    cleaned_data = data.copy()

    if duplicate_values > 0:
        cleaned_data = cleaned_data.drop_duplicates()

    return cleaned_data


def verify_duplicates(cleaned_data):
    duplicate_values_after = check_duplicate_rows(
        cleaned_data
    )
    return duplicate_values_after


# 4. Inconsistent Data Cleaning

def identify_inconsistent_values(data):
    inconsistent_values = {}

    categorical_columns = data.select_dtypes(
        include=[
            "object",
            "string",
            "category"
        ]
    ).columns

    for column in categorical_columns:
        inconsistent_values[column] = (
            data[column]
            .dropna()
            .value_counts()
        )

    return inconsistent_values


def clean_text_categorical_values(data):
    return data.copy()


def clean_date_values(data):
    cleaned_data = data.copy()

    if "date" not in cleaned_data.columns:
        return cleaned_data

    date_values = cleaned_data["date"].dt.strftime(
        "%Y-%m-%d"
    )

    date_pattern = r"^\d{4}-\d{2}-\d{2}$"

    valid_date_mask = date_values.str.match(
        date_pattern,
        na=False
    )

    invalid_date_mask = (
        ~valid_date_mask
        &
        cleaned_data["date"].notna()
    )

    if invalid_date_mask.any():
        cleaned_data = cleaned_data[
            ~invalid_date_mask
        ].copy()

    cleaned_data = cleaned_data.dropna(
        subset=["date"]
    )

    return cleaned_data


def verify_data_consistency(cleaned_data):
    verification_results = {}

    date_pattern = r"^\d{4}-\d{2}-\d{2}$"

    if "date" in cleaned_data.columns:

        date_values = cleaned_data["date"].dt.strftime(
            "%Y-%m-%d"
        )

        invalid_date_pattern = (
            ~date_values.str.match(
                date_pattern,
                na=False
            )
        ).sum()

        verification_results["invalid_date_pattern"] = (
            invalid_date_pattern
        )

        verification_results["invalid_dates"] = (
            check_invalid_dates(cleaned_data)
        )

    else:
        verification_results["invalid_date_pattern"] = 0
        verification_results["invalid_dates"] = 0

    return verification_results


# 5. Invalid Data Cleaning

def get_invalid_data_info(data):
    invalid_values = check_data_entry_errors(data)
    return invalid_values


def handle_invalid_numerical_values(
    data,
    invalid_values
):
    cleaned_data = data.copy()

    if invalid_values["invalid_sales"] > 0:
        cleaned_data = cleaned_data.dropna(
            subset=["sales"]
        )

    return cleaned_data


def handle_invalid_categorical_values(data):
    cleaned_data = data.copy()
    return cleaned_data


def verify_invalid_values(cleaned_data):
    invalid_values_after = check_data_entry_errors(
        cleaned_data
    )
    return invalid_values_after


# 6. Outlier Handling

def identify_outliers(data):
    outlier_info = check_outliers(data)
    return outlier_info


def decide_outlier_treatment(outlier_info):
    outlier_count = outlier_info["outlier_count"]

    if outlier_count == 0:
        return "No Treatment Required"

    return "Review Required"


def handle_outliers(data, outlier_info):
    cleaned_data = data.copy()
    return cleaned_data


def verify_outlier_treatment(cleaned_data):
    outlier_info_after = check_outliers(
        cleaned_data
    )
    return outlier_info_after


# 7. Data Quality Verification

def verify_missing_data(cleaned_data):
    missing_values = check_missing_values(
        cleaned_data
    )
    return missing_values


def verify_duplicate_data(cleaned_data):
    duplicate_values = check_duplicate_rows(
        cleaned_data
    )
    return duplicate_values


def verify_invalid_data(cleaned_data):
    invalid_values = check_data_entry_errors(
        cleaned_data
    )
    return invalid_values


def verify_consistency(cleaned_data):
    consistency_results = verify_data_consistency(
        cleaned_data
    )
    return consistency_results


def verify_outlier_status(cleaned_data):
    outlier_results = check_outliers(
        cleaned_data
    )
    return outlier_results


# 8. Cleaned Data Output

def create_cleaned_dataset(data):
    cleaned_data = data.copy()
    return cleaned_data


def return_cleaned_data(cleaned_data):
    return cleaned_data


# 9. Complete Data Cleaning Pipeline

def clean_data(data):

    missing_values = get_missing_value_info(
        data
    )

    data = handle_missing_values(
        data,
        missing_values
    )

    duplicate_values = get_duplicate_info(
        data
    )

    data = handle_duplicate_records(
        data,
        duplicate_values
    )

    data = clean_text_categorical_values(
        data
    )

    data = clean_date_values(
        data
    )

    invalid_values = get_invalid_data_info(
        data
    )

    data = handle_invalid_numerical_values(
        data,
        invalid_values
    )

    data = handle_invalid_categorical_values(
        data
    )

    outlier_info = identify_outliers(
        data
    )

    outlier_treatment = decide_outlier_treatment(
        outlier_info
    )

    data = handle_outliers(
        data,
        outlier_info
    )

    verification_results = {
        "missing_values": verify_missing_data(data),
        "duplicate_rows": verify_duplicate_data(data),
        "invalid_values": verify_invalid_data(data),
        "consistency": verify_consistency(data),
        "outliers": verify_outlier_status(data),
        "outlier_treatment": outlier_treatment
    }

    cleaned_data = create_cleaned_dataset(
        data
    )

    cleaned_data = return_cleaned_data(
        cleaned_data
    )

    return cleaned_data, verification_results