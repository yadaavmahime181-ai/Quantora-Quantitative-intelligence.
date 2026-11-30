
import csv
import io
import zipfile
from pathlib import Path

import pandas as pd


SUPPORTED_FILE_TYPES = {
    ".csv", ".xlsx", ".xls", ".json", ".parquet"
}

STANDARD_FIELDS = {
    "date", "sales", "profit", "order_id", "customer",
    "product", "category", "sub_category", "region"
}

COLUMN_MAPPING = {
    "date": [
        "Order Date", "Transaction Date", "Date", "Sale Date",
        "Sales Date", "Transaction_Date", "Order_Date"
    ],
    "sales": [
        "Sales", "Revenue", "Sales Amount", "Revenue Amount",
        "Total Sales", "Total Revenue", "Amount",
        "Sales_value", "Revenue_value"
    ],
    "profit": [
        "Profit", "Profit Amount", "Profit_Amount", "Net Profit",
        "Net_Profit", "Profit Value", "Profit_Value"
    ],
    "order_id": [
        "Order ID", "Order_ID", "Order Id", "Order Number",
        "Order_Number", "Transaction ID", "Transaction_ID",
        "Invoice ID", "Invoice_ID"
    ],
    "customer": [
        "Customer ID", "Customer Name", "Customer_ID",
        "Client ID", "Client Name", "Client_ID", "Client_Name",
        "Customer", "Client", "Customer_Name"
    ],
    "product": [
        "Product ID", "Product Name", "Product_ID", "Product_Name",
        "Item ID", "Item Name", "Item_ID", "Item_Name",
        "Product", "Item"
    ],
    "category": [
        "Category", "Product Category", "Product_Category",
        "Category Name", "Category_Name", "Product Type",
        "Product_Type", "Type"
    ],
    "sub_category": [
        "Sub-Category", "Sub Category", "Sub_Category",
        "Product Sub-Category", "Product Sub Category",
        "Product_Sub-Category", "Product_Sub_Category",
        "Subcategory", "Subcategory Name", "Subcategory_Name"
    ],
    "region": [
        "Region", "Sales Region", "Sales_Region",
        "Geographical Region", "Geographic Region",
        "Area", "Territory", "Location"
    ]
}

REQUIRED_FIELDS = {"date", "sales"}

OPTIONAL_FIELDS = {
    "profit", "order_id", "customer", "product",
    "category", "sub_category", "region"
}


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


# 2. Robust CSV reader
def read_csv_robust(file_path):
    encodings = ("utf-8-sig", "utf-8", "cp1252", "latin1")
    delimiters = (",", ";", "\\t", "|")

    last_error = None
    csv_bytes = None

    # Detect a ZIP archive even if the filename ends in .csv
    with open(file_path, "rb") as file:
        signature = file.read(4)

    if signature.startswith(b"PK"):
        try:
            with zipfile.ZipFile(file_path, "r") as archive:
                csv_members = [
                    name for name in archive.namelist()
                    if name.lower().endswith(".csv")
                    and not name.startswith("__MACOSX/")
                ]

                if not csv_members:
                    raise ValueError(
                        "The uploaded ZIP archive contains no CSV file."
                    )

                csv_bytes = archive.read(csv_members[0])
        except zipfile.BadZipFile as error:
            raise ValueError(
                "The file starts with a ZIP signature but is not a valid ZIP archive."
            ) from error
    else:
        csv_bytes = Path(file_path).read_bytes()

    best_data = None
    best_score = -1

    for encoding in encodings:
        for delimiter in delimiters:
            try:
                data = pd.read_csv(
                    io.BytesIO(csv_bytes),
                    encoding=encoding,
                    sep=delimiter,
                    engine="python"
                )

                score = len(data.columns)

                if score > best_score:
                    best_data = data
                    best_score = score

            except (
                UnicodeDecodeError,
                pd.errors.ParserError,
                csv.Error,
                ValueError
            ) as error:
                last_error = error

    if best_data is not None and best_score > 1:
        return best_data

    raise ValueError(
        "Could not parse the uploaded file as CSV. "
        "Check its format, delimiter, and header row. "
        f"Last error: {last_error}"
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

        if file_extension == ".parquet":
            return pd.read_parquet(file_path)

        raise ValueError(f"Unsupported file type: {file_extension}")

    except Exception as error:
        raise ValueError(
            f"Unable to load the file: {error}"
        ) from error


# 4. Column helpers
def get_dataset_columns(data):
    return list(data.columns)


def normalize_column_name(column):
    return (
        str(column)
        .strip()
        .lower()
        .replace("_", " ")
        .replace("-", " ")
    )


def find_matching_fields(data):
    matched_fields = {}
    dataset_columns = get_dataset_columns(data)

    for standard_field, possible_names in COLUMN_MAPPING.items():
        normalized_names = {
            normalize_column_name(name)
            for name in possible_names
        }

        for column in dataset_columns:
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
            "The file must contain recognizable date and sales columns. "
            "Check the header row and file format."
        )

    return matched_fields


def check_optional_fields(matched_fields):
    available = OPTIONAL_FIELDS.intersection(matched_fields)
    missing = OPTIONAL_FIELDS - available
    return available, missing


def validate_schema(data):
    matched_fields = find_matching_fields(data)
    validate_required_fields(matched_fields)

    available, missing = check_optional_fields(matched_fields)

    return {
        "matched_fields": matched_fields,
        "available_optional_fields": available,
        "missing_optional_fields": missing
    }


# 6. Standardize columns
def standardize_column_names(data, matched_fields):
    rename_mapping = {
        original: standard
        for standard, original in matched_fields.items()
    }
    return data.rename(columns=rename_mapping)


# 7. Standardize data types
def standardize_data_types(data):
    data = data.copy()

    if "date" in data.columns:
        data["date"] = pd.to_datetime(
            data["date"], format="mixed", errors="coerce"
        )

    for column in ("sales", "profit"):
        if column in data.columns:
            # Handle common currency and thousands separators.
            values = data[column].astype("string").str.strip()
            values = values.str.replace(",", "", regex=False)
            values = values.str.replace("₹", "", regex=False)
            values = values.str.replace("$", "", regex=False)
            values = values.str.replace("£", "", regex=False)
            values = values.str.replace("€", "", regex=False)
            values = values.str.replace(r"^\((.*)\)$", r"-\1", regex=True)
            data[column] = pd.to_numeric(values, errors="coerce")

    if "order_id" in data.columns:
        data["order_id"] = (
            data["order_id"].astype("string").str.strip()
        )

    text_fields = [
        "customer", "product", "category",
        "sub_category", "region"
    ]

    for column in text_fields:
        if column in data.columns:
            data[column] = (
                data[column].astype("string").str.strip().str.lower()
            )

    return data


# 8. Main ingestion function
def ingest_data(file):
    file_path = check_file_exists(file)
    extension = check_file_type(file_path)

    data = load_data(file_path, extension)

    if data.empty:
        raise ValueError("The uploaded dataset is empty.")

    schema_validation = validate_schema(data)

    data = standardize_column_names(
        data,
        schema_validation["matched_fields"]
    )

    data = standardize_data_types(data)

    return data
