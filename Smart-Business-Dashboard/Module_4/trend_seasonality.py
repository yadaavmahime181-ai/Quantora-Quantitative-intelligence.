
# 1. Import Libraries
import pandas as pd
from statsmodels.tsa.seasonal import STL


# 2. Prepare Monthly Revenue
def prepare_monthly_revenue(monthly_revenue):
    monthly_revenue = pd.Series(monthly_revenue).copy()
    monthly_revenue.index = pd.PeriodIndex(
        monthly_revenue.index,
        freq="M"
    )
    monthly_revenue = monthly_revenue.sort_index()
    monthly_revenue = monthly_revenue.to_timestamp()
    monthly_revenue = monthly_revenue.asfreq("MS")
    return monthly_revenue


# 3. Check Data Requirements
def validate_monthly_revenue(monthly_revenue):
    if monthly_revenue.empty:
        raise ValueError("Monthly revenue data is empty.")

    if monthly_revenue.isna().any():
        raise ValueError(
            "Monthly revenue contains missing values. "
            "Handle missing months before STL analysis."
        )

    if len(monthly_revenue) < 12:
        raise ValueError(
            "At least 12 monthly observations are required "
            "for seasonal analysis."
        )

    return True


# 4. Perform Trend and Seasonality Analysis
def analyze_trend_seasonality(monthly_revenue):
    monthly_revenue = prepare_monthly_revenue(
        monthly_revenue
    )

    validate_monthly_revenue(
        monthly_revenue
    )

    stl_model = STL(
        monthly_revenue,
        period=12,
        robust=True
    )

    stl_result = stl_model.fit()

    results = pd.DataFrame({
        "actual_revenue": monthly_revenue,
        "trend": stl_result.trend,
        "seasonal": stl_result.seasonal,
        "residual": stl_result.resid
    })

    return results
