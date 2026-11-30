
# Module 9: AI Recommendation Engine
# 9.1 Problem Spotting | 9.2 Plain-Language Advice

# This module doesn't call an external LLM - it works the way the BRD
# describes: matching the numbers already produced by Modules 3-8
# against a set of known warning-sign rules, then writing the match
# up in plain, non-technical sentences. (An LLM call can be dropped
# in later by replacing generate_plain_language_advice with an API
# call that rewrites these same findings in a friendlier voice.)


# 9.1 Problem Spotting
def spot_revenue_problems(revenue_analysis):
    problems = []
    mom_growth = revenue_analysis.get("mom_growth")

    if mom_growth is not None:
        recent = mom_growth.dropna().tail(3)
        if len(recent) == 3 and (recent < 0).all():
            problems.append({
                "area": "Revenue",
                "severity": "high",
                "finding": "Sales have fallen for 3 months in a row."
            })

    return problems


def spot_customer_problems(customer_analysis):
    problems = []
    dropoff = customer_analysis.get("dropoff_alert", {})

    if dropoff.get("alert"):
        problems.append({
            "area": "Customers",
            "severity": "high",
            "finding": dropoff.get("message", "Customer drop-off detected.")
        })

    returning_rate = customer_analysis.get("returning_customer_rate")
    if returning_rate and returning_rate.get("returning_customer_rate_pct", 100) < 20:
        problems.append({
            "area": "Customers",
            "severity": "medium",
            "finding": (
                f"Only {returning_rate['returning_customer_rate_pct']:.1f}% "
                "of customers come back to buy again."
            )
        })

    return problems


def spot_marketing_problems(marketing_analysis):
    problems = []
    best_worst = marketing_analysis.get("best_worst_channel", {})
    worst = best_worst.get("worst_channel")

    if worst and worst.get("roi_pct") is not None and worst["roi_pct"] < 0:
        problems.append({
            "area": "Marketing",
            "severity": "medium",
            "finding": (
                f"The '{worst['channel']}' channel is losing money "
                f"(ROI {worst['roi_pct']:.1f}%)."
            )
        })

    return problems


def spot_operational_problems(operational_analysis):
    problems = []

    for flag in operational_analysis.get("high_cost_category_flags", []):
        problems.append({
            "area": "Operations",
            "severity": "medium",
            "finding": (
                f"'{flag['category']}' costs {flag['cost_to_revenue_pct']:.1f}% "
                "of the revenue it brings in."
            )
        })

    for month in operational_analysis.get("negative_margin_months", []):
        problems.append({
            "area": "Operations",
            "severity": "high",
            "finding": f"{month['period']} lost {month['loss']:,.2f} overall."
        })

    return problems


def spot_financial_problems(financial_analysis):
    problems = []
    margin = financial_analysis.get("overall_profit_margin_pct")

    if margin is not None and margin < 10:
        problems.append({
            "area": "Finance",
            "severity": "high" if margin < 0 else "medium",
            "finding": f"Overall profit margin is only {margin:.1f}%."
        })

    cash_flow = financial_analysis.get("cash_flow", {})
    if cash_flow.get("negative_months", 0) > cash_flow.get("positive_months", 0):
        problems.append({
            "area": "Finance",
            "severity": "high",
            "finding": "More months were cash-negative than cash-positive."
        })

    return problems


def spot_product_problems(product_analysis):
    problems = []
    slow_moving = product_analysis.get("slow_moving_products")

    if slow_moving is not None and not slow_moving.empty:
        worst_product = slow_moving.index[0]
        problems.append({
            "area": "Products",
            "severity": "low",
            "finding": f"'{worst_product}' is barely selling."
        })

    return problems


# Collects every warning sign across all modules.
def spot_all_problems(module_results):
    problems = []
    problems += spot_revenue_problems(module_results.get("revenue_sales", {}))
    problems += spot_customer_problems(module_results.get("customer_retention", {}))
    problems += spot_marketing_problems(module_results.get("marketing_performance", {}))
    problems += spot_operational_problems(module_results.get("operational_efficiency", {}))
    problems += spot_financial_problems(module_results.get("financial_health", {}))
    problems += spot_product_problems(module_results.get("product_performance", {}))

    severity_order = {"high": 0, "medium": 1, "low": 2}
    problems.sort(key=lambda p: severity_order.get(p["severity"], 3))

    return problems


# 9.2 Plain-Language Advice
ADVICE_LIBRARY = {
    "Revenue": "Look at what changed recently - pricing, a lost customer, or a slow season - and consider a short promotion to bring sales back up.",
    "Customers": "Reach out to customers who haven't bought in a while with a personal message or a small discount to win them back.",
    "Marketing": "Shift some budget away from the underperforming channel toward the ones that are actually bringing in paying customers.",
    "Operations": "Review costs in the flagged area line by line - a supplier renegotiation or cutting one wasteful step can help quickly.",
    "Finance": "Cut non-essential spending for a month and chase any overdue customer payments to steady the cash position.",
    "Products": "Consider bundling the slow-moving item with a popular one, discounting it to clear stock, or discontinuing it.",
}


def generate_plain_language_advice(problem):
    """Converts one technical finding into a simple sentence a
    non-technical owner can understand and act on."""
    advice = ADVICE_LIBRARY.get(
        problem["area"],
        "Keep an eye on this area and recheck it next month."
    )

    return f"{problem['finding']} {advice}"


def generate_recommendation_report(module_results):
    problems = spot_all_problems(module_results)

    if not problems:
        return {
            "overall_verdict": "No major red flags found. The business looks healthy on the numbers provided.",
            "recommendations": []
        }

    recommendations = [
        {
            "area": problem["area"],
            "severity": problem["severity"],
            "message": generate_plain_language_advice(problem)
        }
        for problem in problems
    ]

    high_count = sum(1 for p in problems if p["severity"] == "high")

    if high_count > 0:
        verdict = f"{high_count} urgent issue(s) found that need attention soon."
    else:
        verdict = "No urgent issues, but a few areas are worth keeping an eye on."

    return {
        "overall_verdict": verdict,
        "recommendations": recommendations
    }
