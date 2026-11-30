
# Module 5: Marketing Performance
# 5.1 Channel-Wise Spend | 5.2 Return on Marketing

import pandas as pd


def _requires_marketing_fields(data):
    missing = [f for f in ("marketing_channel", "marketing_spend")
               if f not in data.columns]
    if missing:
        raise ValueError(
            f"Marketing performance analysis needs: {', '.join(missing)}."
        )


# 5.1 Channel-Wise Spend
def calculate_spend_by_channel(data):
    """Lists how much was spent on each marketing channel separately."""
    _requires_marketing_fields(data)

    spend_by_channel = (
        data.groupby("marketing_channel")["marketing_spend"]
        .sum()
        .sort_values(ascending=False)
    )
    return spend_by_channel


def calculate_revenue_by_channel(data):
    _requires_marketing_fields(data)

    revenue_by_channel = (
        data.groupby("marketing_channel")["revenue"]
        .sum()
        .sort_values(ascending=False)
    )
    return revenue_by_channel


# 5.2 Return on Marketing
def calculate_roi_by_channel(data):
    """Compares money spent on marketing to money earned because of
    it, to see if it was worth it. ROI (%) = (revenue - spend) / spend * 100."""
    spend_by_channel = calculate_spend_by_channel(data)
    revenue_by_channel = calculate_revenue_by_channel(data)

    combined = pd.DataFrame({
        "spend": spend_by_channel,
        "revenue": revenue_by_channel
    }).fillna(0)

    combined["roi_pct"] = combined.apply(
        lambda row: round(((row["revenue"] - row["spend"]) / row["spend"]) * 100, 2)
        if row["spend"] > 0 else None,
        axis=1
    )

    return combined.sort_values("roi_pct", ascending=False, na_position="last")


def identify_best_worst_channel(data):
    roi_table = calculate_roi_by_channel(data)
    ranked = roi_table.dropna(subset=["roi_pct"])

    if ranked.empty:
        return {"best_channel": None, "worst_channel": None}

    return {
        "best_channel": {
            "channel": ranked["roi_pct"].idxmax(),
            "roi_pct": float(ranked["roi_pct"].max())
        },
        "worst_channel": {
            "channel": ranked["roi_pct"].idxmin(),
            "roi_pct": float(ranked["roi_pct"].min())
        }
    }


# Complete Marketing Performance Analysis (Module 5 end to end)
def analyze_marketing_performance(data):
    return {
        "spend_by_channel": calculate_spend_by_channel(data),
        "revenue_by_channel": calculate_revenue_by_channel(data),
        "roi_by_channel": calculate_roi_by_channel(data),
        "best_worst_channel": identify_best_worst_channel(data)
    }
