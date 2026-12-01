"""Shared helpers for the Quantora analysis engine."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

WALK_IN_PATTERN = r"walk[\s_-]?in|guest|anonymous|cash customer|unknown"


def f(v, nd: int | None = 2):
    """JSON-safe float (None for NaN/inf)."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(x) or math.isinf(x):
        return None
    return round(x, nd) if nd is not None else x


def i(v):
    try:
        x = float(v)
        return None if math.isnan(x) else int(round(x))
    except (TypeError, ValueError):
        return None


def pct(part, whole, nd=1):
    try:
        if whole in (None, 0) or part is None:
            return None
        return f(float(part) / float(whole) * 100, nd)
    except ZeroDivisionError:
        return None


def growth(new, old, nd=1):
    if new is None or old in (None, 0):
        return None
    return f((float(new) - float(old)) / abs(float(old)) * 100, nd)


def interp(x, xs, ys):
    if x is None:
        return None
    return float(np.interp(x, xs, ys))


def has(df: pd.DataFrame, col: str, min_share: float = 0.05) -> bool:
    return col in df.columns and df[col].notna().mean() >= min_share


def money_fmt(v, sym=""):
    if v is None:
        return "—"
    a = abs(v)
    sign = "-" if v < 0 else ""
    if a >= 1e7:
        return f"{sign}{sym}{a/1e7:.2f} Cr"
    if a >= 1e5:
        return f"{sign}{sym}{a/1e5:.2f} L"
    if a >= 1e3:
        return f"{sign}{sym}{a:,.0f}"
    return f"{sign}{sym}{a:,.2f}"


def order_key(df: pd.DataFrame) -> pd.Series:
    """Identifier for an order: order_id when present, else the row itself."""
    if has(df, "order_id", 0.5):
        return df["order_id"].fillna(pd.Series(df.index.astype(str), index=df.index))
    return pd.Series(df.index.astype(str), index=df.index)


def identified_customers(df: pd.DataFrame) -> pd.Series:
    """Customer ids with walk-in / anonymous placeholders removed."""
    if "customer" not in df.columns:
        return pd.Series(dtype="string")
    c = df["customer"].dropna()
    return c[~c.astype(str).str.contains(WALK_IN_PATTERN, case=False, regex=True)]


def monthly_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Monthly aggregates with partial-month flags.

    A month is "partial" when the data only covers part of it (first or last
    month of the dataset). Partial months are kept for display but excluded
    from growth rates and model training so an incomplete month is never
    misreported as a sales collapse.
    """
    d = df.copy()
    d["_m"] = d["date"].dt.to_period("M")
    d["_ok"] = order_key(d)
    agg = {"revenue": ("sales", "sum"), "orders": ("_ok", "nunique"), "rows": ("sales", "size")}
    if "cost" in d.columns:
        agg["cost"] = ("cost", "sum")
    if "profit" in d.columns:
        agg["profit"] = ("profit", "sum")
    if "quantity" in d.columns:
        agg["quantity"] = ("quantity", "sum")
    if "marketing_spend" in d.columns:
        agg["marketing_spend"] = ("marketing_spend", "sum")
    if "customer" in d.columns:
        agg["customers"] = ("customer", "nunique")
    m = d.groupby("_m").agg(**agg)

    # Fill gaps so missing months show as zero rather than disappearing
    full = pd.period_range(m.index.min(), m.index.max(), freq="M")
    m = m.reindex(full)
    for c in m.columns:
        m[c] = m[c].fillna(0)

    first, last = df["date"].min(), df["date"].max()
    m["days_covered"] = m.index.days_in_month
    m["partial"] = False
    if len(m) > 0:
        first_cov = (first.days_in_month - first.day + 1) / first.days_in_month
        last_cov = last.day / last.days_in_month
        if first_cov < 0.8:
            m.iloc[0, m.columns.get_loc("partial")] = True
            m.iloc[0, m.columns.get_loc("days_covered")] = first.days_in_month - first.day + 1
        if last_cov < 0.8:
            m.iloc[-1, m.columns.get_loc("partial")] = True
            m.iloc[-1, m.columns.get_loc("days_covered")] = last.day
    if "profit" in m.columns:
        m["margin_pct"] = np.where(m["revenue"] != 0, m["profit"] / m["revenue"] * 100, np.nan)
    return m


def complete_months(m: pd.DataFrame) -> pd.DataFrame:
    return m[~m["partial"]]


def window_growth(series: pd.Series, k: int = 3):
    """Growth of the last k periods vs the k periods before them."""
    s = series.dropna()
    if len(s) < 2 * k:
        if len(s) >= 2:
            return growth(s.iloc[-1], s.iloc[-2])
        return None
    return growth(s.iloc[-k:].sum(), s.iloc[-2 * k:-k].sum())


def period_label(p) -> str:
    try:
        return p.strftime("%b %Y")
    except AttributeError:
        return str(p)


def cv(series: pd.Series):
    s = series.dropna()
    if len(s) < 3 or s.mean() == 0:
        return None
    return float(s.std() / s.mean())


def to_records(df: pd.DataFrame, nd=2) -> list[dict]:
    out = []
    for row in df.to_dict(orient="records"):
        clean = {}
        for k, v in row.items():
            if isinstance(v, (float, np.floating)):
                clean[k] = f(v, nd)
            elif isinstance(v, (np.integer,)):
                clean[k] = int(v)
            elif isinstance(v, (pd.Timestamp, pd.Period)):
                clean[k] = str(v)
            elif v is pd.NA or (isinstance(v, float) and math.isnan(v)):
                clean[k] = None
            else:
                clean[k] = v
        out.append(clean)
    return out
