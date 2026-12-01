
# Module 6: Product Performance
# 6.1 Best-Selling Products | 6.2 Slow-Moving Products

import pandas as pd


def _requires_product_name(data):
    if "product_name" not in data.columns:
        raise ValueError(
            "Product / Service Name column is required for product "
            "performance analysis."
        )


# 6.1 Best-Selling Products
def calculate_revenue_by_product(data):
    _requires_product_name(data)

    revenue_by_product = (
        data.groupby("product_name")["revenue"]
        .sum()
        .sort_values(ascending=False)
    )
    return revenue_by_product


def calculate_units_sold_by_product(data):
    _requires_product_name(data)

    if "quantity" not in data.columns:
        return data.groupby("product_name").size().sort_values(ascending=False)

    return (
        data.groupby("product_name")["quantity"]
        .sum()
        .sort_values(ascending=False)
    )


def get_best_selling_products(data, top_n=5):
    """Lists the products or services that are selling the most."""
    return calculate_revenue_by_product(data).head(top_n)


# 6.2 Slow-Moving Products
def get_slow_moving_products(data, bottom_n=5):
    """Lists the products that are barely selling, so the owner
    knows what to fix or stop making."""
    return calculate_revenue_by_product(data).sort_values().head(bottom_n)


def calculate_revenue_by_category(data):
    if "category" not in data.columns:
        return None

    return (
        data.groupby("category")["revenue"]
        .sum()
        .sort_values(ascending=False)
    )


# Complete Product Performance Analysis (Module 6 end to end)
def analyze_product_performance(data, top_n=5, bottom_n=5):
    return {
        "revenue_by_product": calculate_revenue_by_product(data),
        "units_sold_by_product": calculate_units_sold_by_product(data),
        "best_selling_products": get_best_selling_products(data, top_n),
        "slow_moving_products": get_slow_moving_products(data, bottom_n),
        "revenue_by_category": calculate_revenue_by_category(data)
    }
