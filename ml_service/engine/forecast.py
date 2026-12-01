"""
Time-series forecasting with honest model selection.

Candidate models are compared on a hold-out backtest (the most recent months
are hidden, each model forecasts them, and the lowest error wins). The chosen
model is refit on all complete months. Prediction intervals come from the
model's residual spread and widen with the horizon.
"""

from __future__ import annotations

import warnings

import numpy as np
import pandas as pd

from .common import f, period_label

warnings.filterwarnings("ignore")

MODEL_LABELS = {
    "linear": "Linear trend regression",
    "holt": "Holt exponential smoothing (damped trend)",
    "holt_winters": "Holt-Winters (trend + 12-month seasonality)",
    "seasonal_naive": "Seasonal naive (same month last year, growth-adjusted)",
    "mean": "Recent average",
}


def _fit_predict(name: str, y: np.ndarray, h: int):
    n = len(y)
    if name == "mean":
        k = min(3, n)
        fc = np.repeat(y[-k:].mean(), h)
        fitted = pd.Series(y).rolling(k, min_periods=1).mean().shift(1).bfill().values
        return fc, fitted
    if name == "linear":
        t = np.arange(n)
        slope, intercept = np.polyfit(t, y, 1)
        fitted = intercept + slope * t
        fc = intercept + slope * np.arange(n, n + h)
        return fc, fitted
    if name == "seasonal_naive":
        if n < 13:
            raise ValueError("needs 13+ months")
        last12 = y[-12:]
        prev12 = y[-24:-12] if n >= 24 else None
        adj = 1.0
        if prev12 is not None and prev12.sum() > 0:
            adj = float(np.clip(last12.sum() / prev12.sum(), 0.5, 1.5))
        fc = np.array([last12[k % 12] * adj for k in range(h)])
        fitted = np.concatenate([y[:12], y[:-12]])
        return fc, fitted
    from statsmodels.tsa.holtwinters import ExponentialSmoothing
    if name == "holt":
        if n < 6:
            raise ValueError("needs 6+ months")
        model = ExponentialSmoothing(y, trend="add", damped_trend=True, initialization_method="estimated").fit()
    elif name == "holt_winters":
        if n < 24:
            raise ValueError("needs 24+ months")
        model = ExponentialSmoothing(
            y, trend="add", damped_trend=True, seasonal="add", seasonal_periods=12,
            initialization_method="estimated",
        ).fit()
    else:
        raise ValueError(name)
    return np.asarray(model.forecast(h)), np.asarray(model.fittedvalues)


def _mape(actual: np.ndarray, pred: np.ndarray):
    mask = actual != 0
    if not mask.any():
        return None
    return float(np.mean(np.abs((actual[mask] - pred[mask]) / actual[mask])) * 100)


def forecast_series(series: pd.Series, horizon: int = 6, label: str = "revenue", allow_negative=False) -> dict:
    """Forecast a monthly series indexed by pandas Period."""
    s = series.dropna().astype(float)
    n = len(s)
    if n < 6:
        return {
            "available": False,
            "reason": f"Forecasting needs at least 6 complete months of {label} data; this dataset has {n}.",
        }
    y = s.values
    candidates = ["mean", "linear", "holt"]
    if n >= 13:
        candidates.append("seasonal_naive")
    if n >= 24:
        candidates.append("holt_winters")

    holdout = 3 if n >= 12 else 2
    train, test = y[:-holdout], y[-holdout:]
    scores = {}
    for name in candidates:
        try:
            if name == "seasonal_naive" and len(train) < 13:
                continue
            if name == "holt_winters" and len(train) < 24:
                continue
            if name == "holt" and len(train) < 6:
                continue
            pred, _ = _fit_predict(name, train, holdout)
            m = _mape(test, pred)
            if m is not None and np.isfinite(m):
                scores[name] = m
        except Exception:
            continue
    if not scores:
        scores = {"linear": None}
    best = min(scores, key=lambda k: scores[k] if scores[k] is not None else 1e9)

    try:
        fc, fitted = _fit_predict(best, y, horizon)
    except Exception:
        best = "linear"
        fc, fitted = _fit_predict(best, y, horizon)

    resid = y[-len(fitted):] - fitted
    if best == "seasonal_naive":
        resid = resid[12:]            # first year has no "last year" to compare to
    sigma = float(np.nanstd(resid[1:] if len(resid) > 2 else resid)) or float(np.std(y) * 0.1)
    last_period = s.index[-1]
    points = []
    for k in range(horizon):
        p = last_period + (k + 1)
        width = 1.28 * sigma * np.sqrt(k + 1)        # ~80% interval
        val = float(fc[k])
        lo, hi = val - width, val + width
        if not allow_negative:
            val, lo = max(val, 0.0), max(lo, 0.0)
        points.append({"period": str(p), "label": period_label(p), "value": f(val), "lower": f(lo), "upper": f(hi)})

    mape = scores.get(best)
    accuracy = None
    if mape is not None:
        accuracy = "High" if mape < 10 else "Moderate" if mape < 20 else "Low"
    recent = float(y[-3:].mean()) if n >= 3 else float(y.mean())
    nxt3 = float(np.mean([p["value"] or 0 for p in points[:3]]))
    trend_pct = f((nxt3 - recent) / abs(recent) * 100, 1) if recent else None

    return {
        "available": True,
        "metric": label,
        "model": best,
        "model_label": MODEL_LABELS.get(best, best),
        "models_compared": {k: f(v, 1) for k, v in scores.items()},
        "backtest_months": holdout,
        "backtest_mape": f(mape, 1),
        "accuracy": accuracy,
        "horizon_months": horizon,
        "trend_pct": trend_pct,
        "history": [{"period": str(p), "label": period_label(p), "actual": f(v)} for p, v in s.items()],
        "forecast": points,
        "assumptions": [
            f"Uses {n} complete months of history ({period_label(s.index[0])} – {period_label(s.index[-1])}).",
            "Assumes no major change in pricing, product range, competition or marketing budget.",
            "Interval shown is an ~80% range based on how far past predictions missed.",
        ],
        "limitations": [
            "Statistical projection, not a guarantee — one-off events (promotions, outages, festivals) are not modelled.",
            "Accuracy falls the further ahead you look; treat months 4–6 as directional.",
        ] + (["Fewer than 24 months of data, so yearly seasonality could not be fully learned."] if n < 24 else []),
    }


def product_demand(df: pd.DataFrame, top_n: int = 8) -> list[dict]:
    """Next-month demand estimate for top products (units if available, else revenue)."""
    if "product" not in df.columns:
        return []
    metric = "quantity" if "quantity" in df.columns and df["quantity"].notna().mean() > 0.5 else "sales"
    d = df.dropna(subset=["product"]).copy()
    d["_m"] = d["date"].dt.to_period("M")
    last = d["_m"].max()
    last_day = df["date"].max()
    partial = last_day.day / last_day.days_in_month < 0.8
    if partial:
        d = d[d["_m"] < last]
        last = last - 1
    top = d.groupby("product")["sales"].sum().sort_values(ascending=False).head(top_n).index
    months = pd.period_range(last - 11, last, freq="M")
    out = []
    for prod in top:
        s = d[d["product"] == prod].groupby("_m")[metric].sum().reindex(months, fill_value=0)
        active = s[s.index >= s[s > 0].index.min()] if (s > 0).any() else s
        if len(active) < 3:
            continue
        recent3 = float(active.iloc[-3:].mean())
        t = np.arange(len(active))
        slope = float(np.polyfit(t, active.values, 1)[0]) if len(active) >= 4 else 0.0
        est = max(recent3 + slope, 0.0)
        prev3 = float(active.iloc[-6:-3].mean()) if len(active) >= 6 else None
        trend = None
        if prev3:
            g = (recent3 - prev3) / prev3 * 100
            trend = "rising" if g > 10 else "falling" if g < -10 else "stable"
        out.append({
            "product": str(prod),
            "metric": "units" if metric == "quantity" else "revenue",
            "last_3m_avg": f(recent3, 1),
            "next_month_estimate": f(est, 1),
            "period": str(last + 1),
            "trend": trend,
            "history": [{"period": str(p), "value": f(v, 1)} for p, v in active.iloc[-12:].items()],
        })
    return out
