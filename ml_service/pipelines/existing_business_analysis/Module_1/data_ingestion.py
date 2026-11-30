
# Module 1: Data Input
# 1.1 Upload File | 1.2 Download Template | 1.3 Connect Account (future)

import io
import zipfile
from pathlib import Path

import pandas as pd


SUPPORTED_FILE_TYPES = {
    ".csv", ".xlsx", ".xls", ".json"
}

# The 11 fields from the BRD's data field table.
STANDARD_FIELDS = {
    "date", "revenue", "cost", "customer_id", "product_name",
    "category", "quantity", "region", "marketing_channel",
    "marketing_spend", "employee_count"
}

COLUMN_MAPPING = {
    "date": [
        "Transaction Date", "Date", "Order Date", "Sale Date",
        "Transaction_Date", "Order_Date"
    ],
    "revenue": [
        "Revenue", "Sale Amount", "Revenue / Sale Amount", "Sales",
        "Sales Amount", "Amount", "Total Revenue", "Revenue Amount",
        "Sale_Amount", "Revenue_Amount"
    ],
    "cost": [
        "Cost", "Expense Amount", "Cost / Expense Amount", "Expense",
        "Cost Amount", "Total Cost", "Cost_Amount", "Expense_Amount"
    ],
    "customer_id": [
        "Customer ID", "Customer_ID", "Customer Id", "Client ID",
        "Customer", "Customer Name", "Customer_Name"
    ],
    "product_name": [
        "Product / Service Name", "Product Name", "Service Name",
        "Product", "Item Name", "Product_Name", "Item_Name"
    ],
    "category": [
        "Product Category", "Category", "Category Name",
        "Product_Category", "Category_Name"
    ],
    "quantity": [
        "Quantity Sold", "Quantity", "Qty", "Units Sold",
        "Quantity_Sold", "Units_Sold"
    ],
    "region": [
        "Region / Location", "Region", "Location", "City", "Branch",
        "Area", "Region_Location"
    ],
    "marketing_channel": [
        "Marketing Channel", "Channel", "Source", "Marketing_Channel"
    ],
    "marketing_spend": [
        "Marketing Spend", "Ad Spend", "Spend", "Marketing_Spend",
        "Ad_Spend"
    ],
    "employee_count": [
        "Employee / Staff Count", "Employee Count", "Staff Count",
        "Employees", "Staff", "Employee_Count", "Staff_Count"
    ]
}

# Minimum fields to start with, as the BRD says: Transaction Date,
# Revenue Amount, Customer ID, and Product Category are enough to
# demonstrate Modules 3, 4, and 6.
REQUIRED_FIELDS = {"date", "revenue"}

OPTIONAL_FIELDS = STANDARD_FIELDS - REQUIRED_FIELDS


# 1. File checks
def check_file_exists(file):
    file_path = Path(file)

    if not file_path.exists():
        raise FileNotFoundError(f"File does not exist: {file_path}")

    if not file_path.is_file():
        raise ValueError(f"Path is not a file: {file_path}")

    return file_path


def check_file_type(file_path):
    extension = file_path.suffix.lower()

    if extension not in SUPPORTED_FILE_TYPES:
        raise ValueError(
            f"Unsupported file type: {extension}. "
            f"Supported types: {', '.join(sorted(SUPPORTED_FILE_TYPES))}"
        )

    return extension


# 2. Robust CSV reader (handles a few common encodings and a
# CSV accidentally zipped before upload)
def read_csv_robust(file_path):
    with open(file_path, "rb") as file:
        signature = file.read(4)

    if signature.startswith(b"PK"):
        with zipfile.ZipFile(file_path, "r") as archive:
            csv_members = [
                name for name in archive.namelist()
                if name.lower().endswith(".csv")
                and not name.startswith("__MACOSX/")
            ]

            if not csv_members:
                raise ValueError("The uploaded ZIP contains no CSV file.")

            csv_bytes = archive.read(csv_members[0])
    else:
        csv_bytes = Path(file_path).read_bytes()

    last_error = None

    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin1"):
        try:
            return pd.read_csv(io.BytesIO(csv_bytes), encoding=encoding)
        except (UnicodeDecodeError, pd.errors.ParserError) as error:
            last_error = error

    raise ValueError(
        f"Could not parse the uploaded CSV file. Last error: {last_error}"
    )


# 3. Load data by file type
def load_data(file_path, file_extension):
    try:
        if file_extension == ".csv":
            return read_csv_robust(file_path)

        if file_extension in {".xlsx", ".xls"}:
            return pd.read_excel(file_path)

        if file_extension == ".json":
            return pd.read_json(file_path)

        raise ValueError(f"Unsupported file type: {file_extension}")

    except Exception as error:
        raise ValueError(f"Unable to load the file: {error}") from error


# 4. Column matching helpers
def normalize_column_name(column):
    return (
        str(column).strip().lower()
        .replace("_", " ").replace("-", " ").replace("/", " ")
    )


def find_matching_fields(data):
    matched_fields = {}

    for standard_field, possible_names in COLUMN_MAPPING.items():
        normalized_names = {
            normalize_column_name(name) for name in possible_names
        }

        for column in data.columns:
            if normalize_column_name(column) in normalized_names:
                matched_fields[standard_field] = column
                break

    return matched_fields


# 5. Schema validation
def validate_required_fields(matched_fields):
    missing = REQUIRED_FIELDS - set(matched_fields)

    if missing:
        raise ValueError(
            f"Missing required fields: {sorted(missing)}. "
            "At minimum, the file needs a recognizable Transaction Date "
            "and Revenue / Sale Amount column."
        )

    return matched_fields


def check_optional_fields(matched_fields):
    available = OPTIONAL_FIELDS.intersection(matched_fields)
    missing = OPTIONAL_FIELDS - available
    return available, missing


# 6. Standardize columns and data types
def standardize_column_names(data, matched_fields):
    rename_mapping = {
        original: standard for standard, original in matched_fields.items()
    }
    return data.rename(columns=rename_mapping)


def standardize_data_types(data):
    data = data.copy()

    if "date" in data.columns:
        data["date"] = pd.to_datetime(
            data["date"], format="mixed", errors="coerce"
        )

    for column in ("revenue", "cost", "quantity", "marketing_spend",
                   "employee_count"):
        if column in data.columns:
            values = data[column].astype("string").str.strip()
            values = values.str.replace(",", "", regex=False)
            for symbol in ("₹", "$", "£", "€"):
                values = values.str.replace(symbol, "", regex=False)
            values = values.str.replace(r"^\((.*)\)$", r"-\1", regex=True)
            data[column] = pd.to_numeric(values, errors="coerce")

    for column in ("customer_id", "product_name", "category",
                   "region", "marketing_channel"):
        if column in data.columns:
            data[column] = data[column].astype("string").str.strip()

    return data


# 7. Download Template (1.2) — gives the business owner a blank
# sheet with the right column names already written.
def generate_template():
    columns = [
        "Transaction Date", "Revenue / Sale Amount", "Cost / Expense Amount",
        "Customer ID", "Product / Service Name", "Product Category",
        "Quantity Sold", "Region / Location", "Marketing Channel",
        "Marketing Spend", "Employee / Staff Count"
    ]
    return pd.DataFrame(columns=columns)


def save_template(output_path):
    template = generate_template()
    template.to_csv(output_path, index=False)
    return output_path


# 8. Main ingestion function (1.1 Upload File)
def ingest_data(file):
    file_path = check_file_exists(file)
    extension = check_file_type(file_path)

    data = load_data(file_path, extension)

    if data.empty:
        raise ValueError("The uploaded dataset is empty.")

    matched_fields = find_matching_fields(data)
    validate_required_fields(matched_fields)
    available, missing = check_optional_fields(matched_fields)

    data = standardize_column_names(data, matched_fields)
    data = standardize_data_types(data)

    return {
        "data": data,
        "matched_fields": matched_fields,
        "available_optional_fields": available,
        "missing_optional_fields": missing
    }
