
# Module 2: Data Cleaning
# 2.1 Find Missing Information | 2.2 Remove Duplicate Entries
# 2.3 Fix Format Mistakes

import pandas as pd


# 2.1 Find Missing Information
def check_missing_values(data):
    return data.isnull().sum()


def flag_missing_critical_fields(data):
    """Flags rows where a required-for-analysis box was left empty,
    e.g. a date with no revenue amount written next to it."""
    critical_fields = [f for f in ("date", "revenue") if f in data.columns]

    if not critical_fields:
        return pd.Series(dtype="int64")

    return data[critical_fields].isnull().sum()


def handle_missing_values(data):
    cleaned_data = data.copy()
    missing_before = check_missing_values(cleaned_data)

    # Required fields: a row missing its date or revenue can't be
    # analysed, so it's dropped rather than guessed at.
    required_present = [c for c in ("date", "revenue") if c in cleaned_data.columns]
    if required_present:
        cleaned_data = cleaned_data.dropna(subset=required_present)

    # Optional categorical fields: fill small gaps with the most
    # common value rather than losing the whole row.
    categorical_columns = [
        c for c in ("customer_id", "product_name", "category",
                    "region", "marketing_channel")
        if c in cleaned_data.columns
    ]

    for column in categorical_columns:
        missing_pct = cleaned_data[column].isna().mean() * 100
        if 0 < missing_pct <= 5:
            mode_value = cleaned_data[column].mode()
            if not mode_value.empty:
                cleaned_data[column] = cleaned_data[column].fillna(mode_value.iloc[0])

    missing_after = check_missing_values(cleaned_data)

    return cleaned_data, {
        "missing_before": missing_before,
        "missing_after": missing_after
    }


# 2.2 Remove Duplicate Entries
def check_duplicate_rows(data):
    return int(data.duplicated().sum())


def handle_duplicate_records(data):
    cleaned_data = data.copy()
    duplicate_count = check_duplicate_rows(cleaned_data)

    if duplicate_count > 0:
        cleaned_data = cleaned_data.drop_duplicates()

    return cleaned_data, duplicate_count


# 2.3 Fix Format Mistakes
def fix_date_format(data):
    cleaned_data = data.copy()

    if "date" not in cleaned_data.columns:
        return cleaned_data, 0

    before_na = cleaned_data["date"].isna().sum()
    cleaned_data["date"] = pd.to_datetime(
        cleaned_data["date"], format="mixed", errors="coerce"
    )
    invalid_dates = int(cleaned_data["date"].isna().sum() - before_na)
    cleaned_data = cleaned_data.dropna(subset=["date"])

    return cleaned_data, max(invalid_dates, 0)


def fix_numeric_format(data):
    """Makes sure amounts are proper numbers, not mixed with text
    (currency symbols, commas, stray spaces)."""
    cleaned_data = data.copy()
    fixed_columns = []

    for column in ("revenue", "cost", "quantity", "marketing_spend",
                    "employee_count"):
        if column not in cleaned_data.columns:
            continue

        if not pd.api.types.is_numeric_dtype(cleaned_data[column]):
            values = cleaned_data[column].astype("string").str.strip()
            values = values.str.replace(",", "", regex=False)
            for symbol in ("₹", "$", "£", "€"):
                values = values.str.replace(symbol, "", regex=False)
            cleaned_data[column] = pd.to_numeric(values, errors="coerce")
            fixed_columns.append(column)

    return cleaned_data, fixed_columns


def standardize_text_case(data):
    """Normalizes casing on category-like text so 'electronics' and
    'Electronics' are treated as the same group."""
    cleaned_data = data.copy()

    for column in ("category", "region", "marketing_channel"):
        if column in cleaned_data.columns:
            cleaned_data[column] = (
                cleaned_data[column].astype("string").str.strip().str.title()
            )

    return cleaned_data


# Complete Data Cleaning Pipeline (Module 2 end to end)
def clean_data(data):
    data, missing_report = handle_missing_values(data)
    data, duplicate_count = handle_duplicate_records(data)
    data, invalid_date_count = fix_date_format(data)
    data, numeric_fixed_columns = fix_numeric_format(data)
    data = standardize_text_case(data)

    cleaning_report = {
        "missing_before": missing_report["missing_before"],
        "missing_after": missing_report["missing_after"],
        "duplicate_rows_removed": duplicate_count,
        "invalid_dates_removed": invalid_date_count,
        "numeric_columns_fixed": numeric_fixed_columns,
        "rows_remaining": len(data)
    }

    return data, cleaning_report
