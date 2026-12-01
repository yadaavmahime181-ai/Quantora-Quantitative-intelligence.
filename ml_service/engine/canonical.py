"""
Canonical schema mapping for any uploaded business dataset.

Every engine in Quantora works on one canonical DataFrame. This module maps
arbitrary column headers (POS exports, ERP extracts, spreadsheets) onto that
schema, fixes numeric/date formats, and derives missing-but-computable fields
(e.g. profit = sales - cost). Every derivation is recorded so the UI can tell
the user exactly what was measured and what was computed.
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

# canonical field -> accepted header spellings (normalised: lower-case, single spaces)
ALIASES: dict[str, list[str]] = {
    "date": [
        "date", "order date", "transaction date", "sale date", "sales date", "invoice date",
        "bill date", "booking date", "created at", "date of sale", "order datetime", "timestamp",
        "txn date", "posting date",
    ],
    "order_id": [
        "order id", "order number", "order no", "invoice id", "invoice no", "invoice number",
        "transaction id", "txn id", "bill no", "bill number", "receipt no", "receipt number", "orderid",
    ],
    "customer": [
        "customer id", "customer", "customer name", "client id", "client", "client name",
        "member id", "guest id", "buyer", "buyer id", "account id", "customer code",
    ],
    "product": [
        "product name", "product service name", "product", "item name", "item", "menu item",
        "menu item name", "service name", "dish", "sku name", "item description", "product description",
        "product title", "description",
    ],
    "product_id": ["product id", "sku", "item id", "product code", "item code", "sku id"],
    "category": [
        "category", "product category", "category name", "item category", "menu category",
        "food category", "product type", "department", "product group",
    ],
    "sub_category": ["sub category", "subcategory", "product sub category", "sub category name"],
    "region": [
        "region", "region location", "location", "city", "branch", "store", "outlet", "area",
        "territory", "state", "zone", "market", "sales region", "country",
    ],
    "sales": [
        "sales", "revenue", "revenue sale amount", "sale amount", "sales amount", "amount",
        "total", "total amount", "line total", "total revenue", "revenue amount", "net sales",
        "gross sales", "extended price", "grand total", "order value", "sales value", "turnover",
        "total sales", "net amount", "value",
    ],
    "unit_price": ["unit price", "price", "rate", "unit rate", "mrp", "selling price", "price per unit"],
    "quantity": [
        "quantity", "qty", "quantity sold", "units", "units sold", "qty sold", "no of units",
        "number of units", "volume", "pieces", "portions",
    ],
    "cost": [
        "cost", "cost expense amount", "expense amount", "expense", "expenses", "cost amount",
        "total cost", "cogs", "cost of goods sold", "cost of sales", "landed cost",
    ],
    "unit_cost": ["unit cost", "cost price", "cost per unit", "purchase price", "buying price"],
    "profit": [
        "profit", "gross profit", "net profit", "profit amount", "margin amount", "earnings",
    ],
    "discount": ["discount", "discount amount"],
    "marketing_channel": [
        "marketing channel", "channel", "acquisition channel", "source", "traffic source",
        "lead source", "utm source", "campaign channel",
    ],
    "marketing_spend": ["marketing spend", "ad spend", "advertising spend", "spend", "campaign spend", "marketing cost"],
    "employee_count": ["employee staff count", "employee count", "staff count", "employees", "staff", "headcount"],
    "stock_quantity": [
        "stock", "stock quantity", "stock on hand", "inventory", "inventory level", "on hand",
        "closing stock", "stock level", "qty on hand", "units in stock",
    ],
    "expense_category": ["expense category", "expense type", "cost category", "cost type"],
    "order_type": ["order type", "order source", "sales channel", "fulfilment", "fulfillment", "service type"],
    "payment_method": ["payment method", "payment mode", "payment type"],
    "currency": ["currency", "currency code", "ccy"],
}

NUMERIC_FIELDS = [
    "sales", "unit_price", "quantity", "cost", "unit_cost", "profit", "discount",
    "marketing_spend", "employee_count", "stock_quantity",
]
TEXT_FIELDS = [
    "order_id", "customer", "product", "product_id", "category", "sub_category", "region",
    "marketing_channel", "expense_category", "order_type", "payment_method", "currency",
]

FIELD_LABELS = {
    "date": "Date", "order_id": "Order ID", "customer": "Customer", "product": "Product",
    "product_id": "Product ID / SKU", "category": "Category", "sub_category": "Sub-category",
    "region": "Region / Location", "sales": "Sales / Revenue", "unit_price": "Unit price",
    "quantity": "Quantity", "cost": "Cost", "unit_cost": "Unit cost", "profit": "Profit",
    "discount": "Discount", "marketing_channel": "Marketing channel",
    "marketing_spend": "Marketing spend", "employee_count": "Staff count",
    "stock_quantity": "Stock on hand", "expense_category": "Expense category",
    "order_type": "Order type", "payment_method": "Payment method", "currency": "Currency",
}


def _norm(name) -> str:
    s = str(name).strip().lower()
    s = re.sub(r"[_\-/\\|().%#:]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


_LOOKUP: dict[str, str] = {}
for _canon, _names in ALIASES.items():
    for _n in _names:
        _LOOKUP.setdefault(_norm(_n), _canon)


class DatasetError(ValueError):
    """Raised with a user-readable message when a dataset can't be analysed."""


# ── Loading ───────────────────────────────────────────────────────────────────

def load_bytes(raw: bytes, filename: str) -> pd.DataFrame:
    ext = Path(filename or "upload.csv").suffix.lower()
    if raw[:2] == b"PK" and ext == ".csv":
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            members = [m for m in zf.namelist() if m.lower().endswith(".csv") and not m.startswith("__MACOSX")]
            if not members:
                raise DatasetError("The ZIP file does not contain a CSV.")
            raw = zf.read(members[0])
    try:
        if ext in (".csv", ".txt", ""):
            last = None
            for enc in ("utf-8-sig", "utf-8", "cp1252", "latin1"):
                try:
                    return pd.read_csv(io.BytesIO(raw), encoding=enc, sep=None, engine="python")
                except (UnicodeDecodeError, pd.errors.ParserError) as exc:
                    last = exc
            raise DatasetError(f"Could not parse the CSV file ({last}).")
        if ext in (".xlsx", ".xls"):
            return pd.read_excel(io.BytesIO(raw))
        if ext == ".json":
            return pd.read_json(io.BytesIO(raw))
        if ext == ".parquet":
            return pd.read_parquet(io.BytesIO(raw))
    except DatasetError:
        raise
    except Exception as exc:  # pragma: no cover - library specific messages
        raise DatasetError(f"Could not read the file: {exc}") from exc
    raise DatasetError(f"Unsupported file type '{ext}'. Upload CSV, Excel (.xlsx/.xls), JSON or Parquet.")


# ── Mapping ───────────────────────────────────────────────────────────────────

def match_columns(columns) -> dict[str, str]:
    """Return {canonical_field: original_column}.

    Priority follows the alias order, so a file with both "Country" and
    "Region" maps region -> "Region" regardless of column order.
    """
    by_norm: dict[str, str] = {}
    for col in columns:
        by_norm.setdefault(_norm(col), col)
    mapping: dict[str, str] = {}
    used: set[str] = set()
    for canon, names in ALIASES.items():
        for n in names:
            col = by_norm.get(_norm(n))
            if col is not None and col not in used:
                mapping[canon] = col
                used.add(col)
                break
    # Fuzzy pass: headers like "Total Sales (INR)" or "Revenue_2024"
    for col in columns:
        if col in used:
            continue
        n = _norm(col)
        for canon, keywords in (
            ("sales", ("revenue", "sales", "turnover")),
            ("profit", ("profit",)),
            ("quantity", ("quantity", "qty", "units")),
            ("date", ("date",)),
        ):
            if canon not in mapping and any(k in n.split() for k in keywords):
                if canon == "sales" and any(w in n for w in ("cost", "profit", "id", "tax")):
                    continue
                mapping[canon] = col
                used.add(col)
                break
    return mapping


def _to_number(series: pd.Series) -> pd.Series:
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    s = series.astype("string").str.strip()
    s = s.str.replace(r"^\((.*)\)$", r"-\1", regex=True)          # (123) -> -123
    s = s.str.replace(r"[₹$€£¥,\s]|Rs\.?|INR|USD|AED", "", regex=True)
    s = s.str.replace(r"%$", "", regex=True)
    return pd.to_numeric(s, errors="coerce")


def _to_date(series: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(series):
        return series.dt.tz_localize(None) if getattr(series.dt, "tz", None) is not None else series
    s = series.astype("string").str.strip()
    parsed = pd.to_datetime(s, errors="coerce", format="mixed")
    # If most values failed, try day-first (common in India / UK exports)
    if parsed.notna().mean() < 0.8:
        alt = pd.to_datetime(s, errors="coerce", dayfirst=True, format="mixed")
        if alt.notna().mean() > parsed.notna().mean():
            parsed = alt
    try:
        parsed = parsed.dt.tz_localize(None)
    except (TypeError, AttributeError):
        pass
    return parsed


def to_canonical(raw: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Map a raw DataFrame onto the canonical schema.

    Returns (canonical_df, info) where info records mapping, derivations and
    row-level cleaning counts for the data-quality report.
    """
    if raw is None or raw.empty:
        raise DatasetError("The uploaded dataset is empty.")

    raw = raw.copy()
    raw.columns = [str(c).strip() for c in raw.columns]
    raw = raw.loc[:, [c for c in raw.columns if not c.lower().startswith("unnamed")]]
    mapping = match_columns(raw.columns)

    if "sales" not in mapping and "unit_price" in mapping and "quantity" in mapping:
        pass  # derived below
    elif "sales" not in mapping and "profit" not in mapping:
        cols = ", ".join(list(raw.columns)[:12])
        raise DatasetError(
            "No sales / revenue column was recognised, so this does not look like business "
            f"transaction data. Columns found: {cols}. Rename your revenue column to 'Sales' or "
            "'Revenue' (or include Unit Price and Quantity) and upload again."
        )
    if "date" not in mapping:
        raise DatasetError(
            "No date column was recognised. Add a column such as 'Order Date' or 'Transaction Date' "
            "so Quantora can analyse trends over time."
        )

    df = pd.DataFrame(index=raw.index)
    for canon, col in mapping.items():
        df[canon] = raw[col]

    derived: list[str] = []
    df["date"] = _to_date(df["date"])
    for f in NUMERIC_FIELDS:
        if f in df.columns:
            df[f] = _to_number(df[f])
    for f in TEXT_FIELDS:
        if f in df.columns:
            s = df[f].astype("string").str.strip()
            s = s.mask(s.str.lower().isin(["", "nan", "none", "null", "n/a", "na", "-"]))
            df[f] = s

    # Normalise label casing so "electronics" and "Electronics" group together
    for f in ("category", "sub_category", "region", "marketing_channel", "expense_category"):
        if f in df.columns:
            df[f] = df[f].str.replace(r"\s+", " ", regex=True).str.title()

    if "sales" not in df.columns and {"unit_price", "quantity"} <= set(df.columns):
        df["sales"] = df["unit_price"] * df["quantity"]
        derived.append("Sales computed as Unit price × Quantity.")
    if "cost" not in df.columns and "unit_cost" in df.columns:
        if "quantity" in df.columns:
            df["cost"] = df["unit_cost"] * df["quantity"].fillna(1)
            derived.append("Cost computed as Unit cost × Quantity.")
        else:
            df["cost"] = df["unit_cost"]
            derived.append("Unit cost used as line cost (no quantity column).")
    if "sales" not in df.columns and {"profit", "cost"} <= set(df.columns):
        df["sales"] = df["profit"] + df["cost"]
        derived.append("Sales computed as Profit + Cost.")
    if "profit" not in df.columns and {"sales", "cost"} <= set(df.columns):
        df["profit"] = df["sales"] - df["cost"]
        derived.append("Profit computed as Sales − Cost.")
    if "cost" not in df.columns and {"sales", "profit"} <= set(df.columns):
        df["cost"] = df["sales"] - df["profit"]
        derived.append("Cost computed as Sales − Profit.")

    info = {
        "mapping": mapping,
        "derived": derived,
        "unmapped_columns": [c for c in raw.columns if c not in mapping.values()],
        "rows_received": int(len(raw)),
    }

    # ── Row cleaning (recorded, never silent) ────────────────────────────────
    before = len(df)
    invalid_dates = int(df["date"].isna().sum())
    missing_sales = int(df["sales"].isna().sum())
    df = df.dropna(subset=["date", "sales"])
    dup_mask = df.duplicated()
    duplicates = int(dup_mask.sum())
    df = df[~dup_mask]
    # Pre-aggregate rows that only differ by nothing: keep as-is (line items are legit)
    future_cut = pd.Timestamp.now() + pd.Timedelta(days=1)
    future_rows = int((df["date"] > future_cut).sum())

    if df.empty:
        raise DatasetError(
            "No usable rows remained after removing rows without a valid date or sales amount. "
            f"{invalid_dates} rows had unreadable dates and {missing_sales} had no sales value."
        )

    df = df.sort_values("date").reset_index(drop=True)
    if "quantity" in df.columns:
        df["quantity"] = df["quantity"].where(df["quantity"].notna(), np.nan)

    info.update({
        "rows_analyzed": int(len(df)),
        "rows_dropped": int(before - len(df)),
        "invalid_dates": invalid_dates,
        "missing_sales": missing_sales,
        "duplicates_removed": duplicates,
        "future_dated_rows": future_rows,
    })
    return df, info


# ── Writers for the vendored pipelines ────────────────────────────────────────

GROWTH_HEADERS = {
    "date": "Transaction Date", "sales": "Revenue / Sale Amount", "cost": "Cost / Expense Amount",
    "customer": "Customer ID", "product": "Product / Service Name", "category": "Product Category",
    "quantity": "Quantity Sold", "region": "Region / Location", "marketing_channel": "Marketing Channel",
    "marketing_spend": "Marketing Spend", "employee_count": "Employee / Staff Count",
}

DASHBOARD_HEADERS = {
    "date": "Order Date", "order_id": "Order ID", "sales": "Sales", "profit": "Profit",
    "customer": "Customer ID", "product": "Product Name", "category": "Category",
    "sub_category": "Sub-Category", "region": "Region",
}


def to_pipeline_csv(df: pd.DataFrame, headers: dict[str, str], path: str) -> str:
    cols = [c for c in headers if c in df.columns]
    out = df[cols].rename(columns=headers).copy()
    first = headers["date"]
    out[first] = pd.to_datetime(out[first]).dt.strftime("%Y-%m-%d")
    out.to_csv(path, index=False)
    return path


# ── Multi-sheet workbooks ─────────────────────────────────────────────────────

EXPENSE_ALIASES = {
    "date": ["date", "expense date", "month", "period", "bill date", "payment date"],
    "expense_category": ["category", "expense category", "expense type", "type", "head", "account", "cost category"],
    "description": ["description", "details", "narration", "note", "memo"],
    "amount": ["amount", "expense amount", "value", "cost", "spend", "total"],
}
MARKETING_ALIASES = {
    "date": ["date", "campaign date", "month", "start date", "week"],
    "channel": ["channel", "marketing channel", "platform", "source", "medium"],
    "campaign": ["campaign name", "campaign", "campaign id"],
    "spend": ["spend", "ad spend", "cost", "budget spent", "amount spent", "marketing spend"],
    "revenue_attributed": ["revenue attributed", "attributed revenue", "revenue", "conversion value", "sales"],
    "conversions": ["conversions", "orders", "purchases", "leads"],
    "clicks": ["clicks"],
    "impressions": ["impressions", "reach"],
}


def _pick(columns, aliases: dict) -> dict:
    by_norm = {}
    for c in columns:
        by_norm.setdefault(_norm(c), c)
    out = {}
    for canon, names in aliases.items():
        for n in names:
            if _norm(n) in by_norm and by_norm[_norm(n)] not in out.values():
                out[canon] = by_norm[_norm(n)]
                break
    return out


def _promote_header(df: pd.DataFrame) -> pd.DataFrame:
    """Handle sheets whose real header row is not the first row (title rows above)."""
    if df.empty:
        return df
    best_row, best_hits = None, len(match_columns(df.columns))
    for r in range(min(15, len(df))):
        hits = len(match_columns([str(x) for x in df.iloc[r].tolist()]))
        if hits > best_hits + 1:
            best_row, best_hits = r, hits
    if best_row is None:
        return df
    new = df.iloc[best_row + 1:].copy()
    new.columns = [str(x).strip() for x in df.iloc[best_row].tolist()]
    return new.reset_index(drop=True)


def read_any(raw: bytes, filename: str) -> dict[str, pd.DataFrame]:
    """Return {sheet_name: DataFrame}. CSV/JSON produce a single 'data' sheet."""
    ext = Path(filename or "upload.csv").suffix.lower()
    if ext in (".xlsx", ".xls"):
        try:
            sheets = pd.read_excel(io.BytesIO(raw), sheet_name=None)
        except Exception as exc:
            raise DatasetError(f"Could not read the Excel file: {exc}") from exc
        return {name: _promote_header(df) for name, df in sheets.items() if df is not None and not df.empty}
    return {"data": _promote_header(load_bytes(raw, filename))}


def split_workbook(sheets: dict[str, pd.DataFrame]) -> tuple[pd.DataFrame, dict]:
    """Choose the transactions sheet and collect supporting sheets.

    Returns (transactions_df, extras) where extras may hold 'expenses',
    'marketing' (canonicalised) and 'products' (id -> name/category lookup).
    """
    scored = []
    for name, df in sheets.items():
        m = match_columns(df.columns)
        tx_score = ("date" in m) * 3 + ("sales" in m) * 3 + ("order_id" in m) + ("product" in m or "product_id" in m) + ("customer" in m) + ("quantity" in m)
        if "kpi" in name.lower() or "summary" in name.lower():
            tx_score -= 3
        scored.append((tx_score, len(df), name))
    scored.sort(reverse=True)
    if not scored or scored[0][0] < 6:
        # Fall back to the largest sheet so to_canonical can explain what is missing
        name = max(sheets, key=lambda k: len(sheets[k])) if sheets else None
        if name is None:
            raise DatasetError("The file contains no data.")
        return sheets[name], {"sheet_used": name, "sheets": list(sheets)}
    tx_name = scored[0][2]
    tx = sheets[tx_name].copy()
    extras: dict = {"sheet_used": tx_name, "sheets": list(sheets), "supporting_sheets": []}

    for name, df in sheets.items():
        if name == tx_name or df.empty:
            continue
        cols_norm = {_norm(c) for c in df.columns}
        exp_map = _pick(df.columns, EXPENSE_ALIASES)
        mkt_map = _pick(df.columns, MARKETING_ALIASES)
        is_marketing = "channel" in mkt_map and "spend" in mkt_map
        is_expense = {"date", "amount"} <= set(exp_map) and ("expense_category" in exp_map or "description" in exp_map) and not is_marketing and not ({"order_id", "customer", "quantity"} & set(match_columns(df.columns)))
        is_products = ("product id" in cols_norm or "sku" in cols_norm) and any(k in cols_norm for k in ("product name", "item name", "name"))
        if is_marketing:
            mk = pd.DataFrame({k: df[v] for k, v in mkt_map.items()})
            if "date" in mk:
                mk["date"] = _to_date(mk["date"])
            for c in ("spend", "revenue_attributed", "conversions", "clicks", "impressions"):
                if c in mk:
                    mk[c] = _to_number(mk[c])
            mk["channel"] = mk["channel"].astype("string").str.strip().str.title()
            extras["marketing"] = mk.dropna(subset=["spend"])
            extras["supporting_sheets"].append({"sheet": name, "used_as": "Marketing campaigns"})
        elif is_expense:
            ex = pd.DataFrame({k: df[v] for k, v in exp_map.items()})
            ex["date"] = _to_date(ex["date"])
            ex["amount"] = _to_number(ex["amount"])
            if "expense_category" not in ex:
                ex["expense_category"] = ex["description"]
            ex["expense_category"] = ex["expense_category"].astype("string").str.strip().str.title()
            extras["expenses"] = ex.dropna(subset=["date", "amount"])
            extras["supporting_sheets"].append({"sheet": name, "used_as": "Operating expenses"})
        elif is_products:
            pid = next(c for c in df.columns if _norm(c) in ("product id", "sku"))
            pname = next(c for c in df.columns if _norm(c) in ("product name", "item name", "name"))
            pcat = next((c for c in df.columns if _norm(c) in ("category", "product category")), None)
            extras["products"] = {"id": df[pid].astype(str).str.strip(), "name": df[pname].astype(str).str.strip(),
                                  "category": df[pcat].astype(str).str.strip() if pcat else None}
            extras["supporting_sheets"].append({"sheet": name, "used_as": "Product catalogue (names & categories)"})

    if "products" in extras:
        tx = apply_catalogue(tx, extras["products"])
    return tx, extras


def apply_catalogue(tx: pd.DataFrame, cat: dict) -> pd.DataFrame:
    """Join product names/categories onto transactions that only carry an id."""
    tx = tx.copy()
    m = match_columns(tx.columns)
    key = m.get("product_id")
    if not key:
        return tx
    ids = tx[key].astype(str).str.strip()
    if "product" not in m:
        tx["Product Name"] = ids.map(dict(zip(cat["id"], cat["name"])))
    elif tx[m["product"]].isna().mean() > 0.5:
        tx[m["product"]] = tx[m["product"]].fillna(ids.map(dict(zip(cat["id"], cat["name"]))))
    if "category" not in m and cat.get("category") is not None:
        tx["Category"] = ids.map(dict(zip(cat["id"], cat["category"])))
    return tx
