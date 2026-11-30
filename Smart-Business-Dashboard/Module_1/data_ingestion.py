# 1. Import Libraries
import pandas as pd
from pathlib import Path


SUPPORTED_FILE_TYPES = {
    ".csv",
    ".xlsx",
    ".xls",
    ".json",
    ".parquet"
}


# 2. Check File Exists
def check_file_exists(file):
    file_path = Path(file)

    if not file_path.exists():
        raise FileNotFoundError("File Does Not Exist.")

    if not file_path.is_file():
        raise ValueError("The provided path is not a file.")

    return file_path


# 3. Check File Type
def check_file_type(file_path):
    file_extension = file_path.suffix.lower()

    if file_extension not in SUPPORTED_FILE_TYPES:
        raise ValueError(
            f"Unsupported file type: {file_extension}"
        )

    return file_extension


# 4. Load Data
def load_data(file_path, file_extension):
    try:

        if file_extension == ".csv":
            data = pd.read_csv(file_path)

        elif file_extension in [".xlsx", ".xls"]:
            data = pd.read_excel(file_path)

        elif file_extension == ".json":
            data = pd.read_json(file_path)

        elif file_extension == ".parquet":
            data = pd.read_parquet(file_path)

        return data

    except Exception as e:
        raise ValueError(
            f"Unable to load the file: {e}"
        )


# 5. Standard Business Fields
STANDARD_FIELDS = {
    "date",
    "sales",
    "profit",
    "order_id",
    "customer",
    "product",
    "category",
    "sub_category",
    "region"
}


# 6. Column Mapping
COLUMN_MAPPING = {

    "date": [
        "Order Date",
        "Transaction Date",
        "Date",
        "Sale Date",
        "Sales Date",
        "Transaction_Date",
        "Order_Date"
    ],

    "sales": [
        "Sales",
        "Revenue",
        "Sales Amount",
        "Revenue Amount",
        "Total Sales",
        "Total Revenue",
        "Amount",
        "Sales_value",
        "Revenue_value"
    ],

    "profit": [
        "Profit",
        "Profit Amount",
        "Profit_Amount",
        "Net Profit",
        "Net_Profit",
        "Profit Value",
        "Profit_Value"
    ],

    "order_id": [
        "Order ID",
        "Order_ID",
        "Order Id",
        "Order Number",
        "Order_Number",
        "Transaction ID",
        "Transaction_ID",
        "Invoice ID",
        "Invoice_ID"
    ],

    "customer": [
        "Customer ID",
        "Customer Name",
        "Customer_ID",
        "Client ID",
        "Client Name",
        "Client_ID",
        "Client_Name",
        "Customer",
        "Client",
        "Customer_Name"
    ],

    "product": [
        "Product ID",
        "Product Name",
        "Product_ID",
        "Product_Name",
        "Item ID",
        "Item Name",
        "Item_ID",
        "Item_Name",
        "Product",
        "Item"
    ],

    "category": [
        "Category",
        "Product Category",
        "Product_Category",
        "Category Name",
        "Category_Name",
        "Product Type",
        "Product_Type",
        "Type"
    ],

    "sub_category": [
        "Sub-Category",
        "Sub Category",
        "Sub_Category",
        "Product Sub-Category",
        "Product Sub Category",
        "Product_Sub-Category",
        "Product_Sub_Category",
        "Subcategory",
        "Subcategory Name",
        "Subcategory_Name"
    ],

    "region": [
        "Region",
        "Sales Region",
        "Sales_Region",
        "Geographical Region",
        "Geographic Region",
        "Area",
        "Territory",
        "Location"
    ]
}


# 7. Required Fields
REQUIRED_FIELDS = {
    "date",
    "sales"
}


# 8. Optional Fields
OPTIONAL_FIELDS = {
    "profit",
    "order_id",
    "customer",
    "product",
    "category",
    "sub_category",
    "region"
}


# 9. Get Dataset Columns
def get_dataset_columns(data):
    return list(data.columns)


# 10. Normalize Column Name
def normalize_column_name(column):
    return (
        str(column)
        .strip()
        .lower()
        .replace("_", " ")
        .replace("-", " ")
    )


# 11. Find Matching Fields
def find_matching_fields(data):
    dataset_columns = get_dataset_columns(data)
    matched_fields = {}

    for standard_field, possible_names in COLUMN_MAPPING.items():

        normalized_possible_names = [
            normalize_column_name(name)
            for name in possible_names
        ]

        for column in dataset_columns:

            normalized_column = normalize_column_name(
                column
            )

            if normalized_column in normalized_possible_names:

                matched_fields[standard_field] = column
                break

    return matched_fields


# 12. Validate Required Fields
def validate_required_fields(matched_fields):
    missing_fields = (
        REQUIRED_FIELDS
        - set(matched_fields.keys())
    )

    if missing_fields:
        raise ValueError(
            f"Missing required fields: {missing_fields}"
        )

    return matched_fields


# 13. Check Optional Fields
def check_optional_fields(matched_fields):
    missing_optional_fields = (
        OPTIONAL_FIELDS
        - set(matched_fields.keys())
    )

    available_optional_fields = (
        OPTIONAL_FIELDS
        - missing_optional_fields
    )

    return (
        available_optional_fields,
        missing_optional_fields
    )


# 14. Validate Schema
def validate_schema(data):
    matched_fields = find_matching_fields(data)

    validate_required_fields(
        matched_fields
    )

    (
        available_optional_fields,
        missing_optional_fields
    ) = check_optional_fields(
        matched_fields
    )

    validation_result = {
        "matched_fields": matched_fields,
        "available_optional_fields": available_optional_fields,
        "missing_optional_fields": missing_optional_fields
    }

    return validation_result


# 15. Standardize Column Names
def standardize_column_names(data, matched_fields):
    rename_mapping = {}

    for standard_field, original_column in matched_fields.items():
        rename_mapping[original_column] = standard_field

    data = data.rename(
        columns=rename_mapping
    )

    return data


# 16. Standardize Data Types
def standardize_data_types(data):

    if "date" in data.columns:
        data["date"] = pd.to_datetime(
            data["date"],
            format="mixed",
            errors="coerce"
        )

    if "sales" in data.columns:
        data["sales"] = pd.to_numeric(
            data["sales"],
            errors="coerce"
        )

    if "profit" in data.columns:
        data["profit"] = pd.to_numeric(
            data["profit"],
            errors="coerce"
        )

    if "order_id" in data.columns:
        data["order_id"] = (
            data["order_id"]
            .astype("string")
            .str.strip()
        )

    text_fields = [
        "customer",
        "product",
        "category",
        "sub_category",
        "region"
    ]

    for field in text_fields:

        if field in data.columns:
            data[field] = (
                data[field]
                .astype("string")
                .str.strip()
                .str.lower()
            )

    return data


# 17. Ingest Data
def ingest_data(file):

    file_path = check_file_exists(file)

    file_extension = check_file_type(
        file_path
    )

    data = load_data(
        file_path,
        file_extension
    )

    schema_validation = validate_schema(
        data
    )

    data = standardize_column_names(
        data,
        schema_validation["matched_fields"]
    )

    data = standardize_data_types(
        data
    )

    return data