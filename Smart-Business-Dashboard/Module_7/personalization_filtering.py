
import pandas as pd


def filter_data(
    data,
    region=None,
    category=None,
    start_date=None,
    end_date=None
):
    if not isinstance(data, pd.DataFrame):
        raise TypeError("Data must be a pandas DataFrame.")

    if data.empty:
        raise ValueError("Input data is empty.")

    filtered_data = data.copy()

    if region is not None:
        if "region" not in filtered_data.columns:
            raise ValueError("Region column is not available.")

        filtered_data = filtered_data[
            filtered_data["region"].astype(str).str.strip().str.casefold()
            == str(region).strip().casefold()
        ]

    if category is not None:
        if "category" not in filtered_data.columns:
            raise ValueError("Category column is not available.")

        filtered_data = filtered_data[
            filtered_data["category"].astype(str).str.strip().str.casefold()
            == str(category).strip().casefold()
        ]

    if start_date is not None or end_date is not None:
        date_column = (
            "order_date" if "order_date" in filtered_data.columns else "date"
        )

        if date_column not in filtered_data.columns:
            raise ValueError("Date column is not available.")

        filtered_data[date_column] = pd.to_datetime(
            filtered_data[date_column], errors="coerce"
        )

        if filtered_data[date_column].isna().any():
            raise ValueError("Date column contains missing or invalid values.")

        parsed_start = (
            pd.to_datetime(start_date, errors="raise")
            if start_date is not None else None
        )
        parsed_end = (
            pd.to_datetime(end_date, errors="raise")
            if end_date is not None else None
        )

        if parsed_start is not None and parsed_end is not None:
            if parsed_start > parsed_end:
                raise ValueError("Start date cannot be after end date.")

        if parsed_start is not None:
            filtered_data = filtered_data[
                filtered_data[date_column] >= parsed_start
            ]

        if parsed_end is not None:
            filtered_data = filtered_data[
                filtered_data[date_column] < parsed_end + pd.Timedelta(days=1)
            ]

    return filtered_data.reset_index(drop=True)


def get_filter_options(data):
    if not isinstance(data, pd.DataFrame):
        raise TypeError("Data must be a pandas DataFrame.")

    options = {}

    for column in ["region", "category"]:
        if column in data.columns:
            options[column] = sorted(
                data[column].dropna().astype(str).unique().tolist()
            )

    date_column = (
        "order_date" if "order_date" in data.columns else "date"
    )

    if date_column in data.columns:
        dates = pd.to_datetime(data[date_column], errors="coerce").dropna()

        options["date_range"] = {
            "start_date": (
                dates.min().strftime("%Y-%m-%d") if not dates.empty else None
            ),
            "end_date": (
                dates.max().strftime("%Y-%m-%d") if not dates.empty else None
            )
        }

    return options
