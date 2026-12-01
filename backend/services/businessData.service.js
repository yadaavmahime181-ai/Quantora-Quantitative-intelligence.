/**
 * businessData.service.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Historical data accumulation for existing businesses.
 *
 *  parseUploadRows()   → raw rows from CSV/XLSX
 *  normalizeRows()     → map arbitrary column names to canonical fields
 *  importRecords()     → dedupe + upsert into business_records, log import
 *  exportHistoryCsv()  → write ALL accumulated records as a canonical CSV
 *                        that the FastAPI ML pipeline can consume directly
 *
 * Dedupe strategy
 * ────────────────
 * Each normalized line gets a dedupeKey:
 *   with order_id    → orderId | productKey | lineSeq
 *                      (lineSeq = nth occurrence of that product within the
 *                       order in this file — keeps multi-line orders intact
 *                       and lets corrected re-uploads update in place)
 *   without order_id → sha1 of the full normalized row (identical rows are
 *                      duplicates; changed rows are treated as new records)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import csv from "csv-parser";
import * as XLSX from "xlsx";
import BusinessRecord from "../models/businessRecord.model.js";
import BusinessImport from "../models/businessImport.model.js";

// ── Column alias map (canonical field → accepted source names, normalized) ────
// normalize() lowercases, trims, and collapses [_\-\s]+ → single space.
const ALIASES = {
  orderId: ["order id", "order_id", "order number", "order_number", "order no", "invoice id", "invoice_id", "transaction id", "transaction_id", "bill no", "receipt no", "orderid"],
  orderDate: ["order date", "order_date", "date", "sale date", "sales date", "transaction date", "booking date", "created at", "date of sale"],
  orderTime: ["order time", "order_time", "time", "order_time_", "transaction time", "time of order"],
  customerId: ["customer id", "customer_id", "customer", "client id", "client_id", "member id", "member_id", "customer name", "customer_name", "client name", "client_name", "guest id", "walk_in", "buyer id"],
  productId: ["product id", "product_id", "sku", "item id", "item_id", "product code", "product_code", "code", "item code", "item_code", "menu item id"],
  productName: ["product name", "product_name", "item name", "item_name", "menu item", "menu_item", "product", "item", "dish", "menu item name", "item description", "product description", "product / service name", "service name"],
  category: ["category", "product category", "product_category", "category name", "food category", "menu category", "item category", "type", "product type", "product_type"],
  subCategory: ["sub category", "sub-category", "subcategory", "sub_category", "product sub category"],
  quantity: ["quantity", "qty", "units", "units sold", "qty sold", "quantity sold", "no of units", "number of units", "portion", "portions"],
  unitPrice: ["unit price", "unit_price", "price", "rate", "unit rate", "mrp", "selling price", "price per unit"],
  sales: ["sales", "sale amount", "sale_amount", "amount", "total", "total amount", "total_amount", "line total", "line_total", "revenue", "sales amount", "sales_amount", "net sales", "extended price", "extended_price", "grand total", "order value", "value", "revenue / sale amount", "total revenue", "total sales"],
  cost: ["cost", "cost amount", "cost_amount", "cogs", "cost of goods sold", "purchase cost", "total cost", "total_cost", "cost / expense amount", "expense amount", "line cost"],
  unitCost: ["unit cost", "unit_cost", "cost price", "cost per unit", "purchase price", "buying price"],
  profit: ["profit", "gross profit", "gross_profit", "net profit", "net_profit", "profit amount", "profit_amount", "margin amount"],
  paymentMethod: ["payment method", "payment_method", "payment", "payment mode", "payment_mode", "payment type", "pay mode"],
  orderType: ["order type", "order_type", "order source", "order_source", "channel", "sales channel", "sales_channel", "fulfilment", "fulfillment", "service type", "order_mode", "dine in", "takeaway", "delivery", "ship mode", "shipping mode", "delivery mode"],
  orderStatus: ["order status", "order_status", "status", "payment status", "payment_status", "fulfilment status", "delivery status"],
  city: ["region", "region / location", "city", "town", "branch", "location", "store", "outlet", "restaurant", "venue", "area", "territory", "zone", "state"],
  marketingChannel: ["marketing channel", "marketing_channel", "acquisition channel", "traffic source", "lead source", "utm source", "source"],
  marketingSpend: ["marketing spend", "marketing_spend", "ad spend", "ad_spend", "advertising spend", "campaign spend", "marketing cost"],
  employeeCount: ["employee / staff count", "employee count", "employee_count", "staff count", "staff_count", "employees", "staff", "headcount"],
  stockQuantity: ["stock", "stock quantity", "stock_quantity", "stock on hand", "inventory", "inventory level", "on hand", "closing stock", "units in stock"],
  currency: ["currency", "currency code", "ccy"],
  discount: ["discount", "discount amount", "discount_amount", "discount %", "discount_percent"],
  tax: ["tax", "tax amount", "tax_amount", "gst", "vat"],
};

const norm = (s) =>
  String(s ?? "").trim().toLowerCase().replace(/[_\-/()]+/g, " ").replace(/\s+/g, " ").trim();

// Build normalized alias → canonical lookup once
const ALIAS_LOOKUP = {};
for (const [canon, names] of Object.entries(ALIASES)) {
  for (const n of names) ALIAS_LOOKUP[norm(n)] = canon;
}

// ── Parsing ──────────────────────────────────────────────────────────────────

export function parseUploadRows(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".csv") {
    // Sniff the separator from the header line (comma, semicolon or tab)
    const head = fs.readFileSync(filePath, "utf8").slice(0, 4096).split(/\r?\n/)[0] || "";
    const separator = [",", ";", "\t"].reduce((best, sep) =>
      head.split(sep).length > head.split(best).length ? sep : best, ",");
    return new Promise((resolve, reject) => {
      const rows = [];
      fs.createReadStream(filePath)
        .pipe(csv({ separator, mapHeaders: ({ header }) => header.replace(/^\uFEFF/, "").trim() }))
        .on("data", (r) => rows.push(r))
        .on("end", () => resolve(rows))
        .on("error", reject);
    });
  }
  if (ext === ".xlsx" || ext === ".xls") {
    const wb = XLSX.read(fs.readFileSync(filePath), { type: "buffer" }); // dates stay as serial numbers (exact)
    // Pick the sheet that looks most like transactions (date + sales + ids),
    // so multi-sheet workbooks (README, Products, Expenses…) work.
    let best = null;
    let catalogue = null;
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" });
      if (!rows.length) continue;
      const canon = new Set(Object.keys(rows[0]).map((c) => ALIAS_LOOKUP[norm(c)]).filter(Boolean));
      let score = (canon.has("orderDate") ? 3 : 0) + (canon.has("sales") ? 3 : 0) + (canon.has("orderId") ? 1 : 0)
        + (canon.has("productName") || canon.has("productId") ? 1 : 0) + (canon.has("customerId") ? 1 : 0) + (canon.has("quantity") ? 1 : 0);
      if (/kpi|summary/i.test(name)) score -= 3;
      // Product catalogue sheet: id + name, no sales → used to fill names
      const keys = Object.keys(rows[0]);
      const idCol = keys.find((c) => ["product id", "sku", "item id", "product code"].includes(norm(c)));
      const nameCol = keys.find((c) => ["product name", "item name", "name"].includes(norm(c)));
      if (idCol && nameCol && !canon.has("sales")) {
        const catCol = keys.find((c) => ["category", "product category"].includes(norm(c)));
        catalogue = new Map(rows.map((r) => [String(r[idCol]).trim(), { name: r[nameCol], category: catCol ? r[catCol] : null }]));
      }
      if (!best || score > best.score || (score === best.score && rows.length > best.rows.length)) best = { score, rows };
    }
    if (!best) return [];
    if (catalogue) {
      const keys = Object.keys(best.rows[0]);
      const idCol = keys.find((c) => ALIAS_LOOKUP[norm(c)] === "productId");
      const hasName = keys.some((c) => ALIAS_LOOKUP[norm(c)] === "productName");
      const hasCat = keys.some((c) => ALIAS_LOOKUP[norm(c)] === "category");
      if (idCol && (!hasName || !hasCat)) {
        for (const r of best.rows) {
          const hit = catalogue.get(String(r[idCol]).trim());
          if (!hit) continue;
          if (!hasName) r["Product Name"] = hit.name;
          if (!hasCat && hit.category) r["Category"] = hit.category;
        }
      }
    }
    return best.rows;
  }
  throw new Error(`Unsupported file type: ${ext}`);
}

// ── Normalization ────────────────────────────────────────────────────────────

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[,₹$€£\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function txt(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" || s.toLowerCase() === "nan" || s.toLowerCase() === "null" ? null : s;
}

const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Normalise to YYYY-MM-DD without timezone shifts: ISO strings are taken
 * literally, Date objects (Excel cells) use their local calendar date, and
 * dd/mm/yyyy is assumed when the first part can't be a month.
 */
function dateOnly(v, monthFirst = false) {
  if (v instanceof Date) return isNaN(v) ? null : ymd(v);
  // Excel serial date (days since 1899-12-30) — convert exactly, no timezone
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  const t = txt(v);
  if (!t) return null;
  let m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  }
  m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
    // Column-level order (see detectMonthFirst); otherwise day-first unless impossible
    let dd = a, mm = b;
    if ((monthFirst && b <= 12) || (b > 12 && a <= 12)) { dd = b; mm = a; }
    const d2 = new Date(y, mm - 1, dd);
    return isNaN(d2) || d2.getMonth() !== mm - 1 ? null : ymd(d2);
  }
  const d = new Date(t);
  return isNaN(d) ? null : ymd(d);
}

function timeOnly(v) {
  const t = txt(v);
  if (!t) return null;
  const m = t.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/);
  if (!m) return null;
  const h = +m[1], mi = +m[2], s = +(m[3] || 0);
  if (h > 23 || mi > 59 || s > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Decide whether a column of a/b/yyyy dates is month-first (US style).
 * Any value whose second part exceeds 12 proves month-first; any whose first
 * part exceeds 12 proves day-first. Ties keep the day-first default.
 */
export function detectMonthFirst(values) {
  let monthFirst = 0, dayFirst = 0;
  for (const v of values) {
    const m = typeof v === "string" && v.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.]\d{2,4}/);
    if (!m) continue;
    if (+m[2] > 12) monthFirst++;
    else if (+m[1] > 12) dayFirst++;
  }
  return monthFirst > dayFirst;
}

/**
 * Map raw file rows → canonical record objects.
 * Returns { records, mapping, unmappedColumns }.
 */
export function normalizeRows(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { records: [], mapping: {}, unmappedColumns: [] };
  }

  const columns = Object.keys(rawRows[0]);
  const colToCanon = {};
  const mapping = {};
  const unmapped = [];

  for (const col of columns) {
    const canon = ALIAS_LOOKUP[norm(col)];
    if (canon) {
      colToCanon[col] = canon;
      mapping[col] = canon;
    } else {
      unmapped.push(col);
    }
  }

  const dateCol = Object.keys(colToCanon).find((c) => colToCanon[c] === "orderDate");
  const monthFirst = dateCol ? detectMonthFirst(rawRows.map((r) => r[dateCol])) : false;

  const records = [];
  for (const raw of rawRows) {
    const rec = {};
    for (const [col, canon] of Object.entries(colToCanon)) {
      if (rec[canon] !== undefined && rec[canon] !== null) continue; // first match wins
      rec[canon] = raw[col];
    }

    // Canonical cleaning
    const orderId = txt(rec.orderId);
    const productName = txt(rec.productName);
    const productId = txt(rec.productId);
    const sales = num(rec.sales);
    const quantity = num(rec.quantity);

    // Skip completely empty rows
    if (!orderId && !productName && sales == null && quantity == null) continue;

    records.push({
      orderId,
      orderDate: dateOnly(rec.orderDate, monthFirst),
      orderTime: timeOnly(rec.orderTime),
      customerId: txt(rec.customerId),
      productId,
      productName,
      category: txt(rec.category),
      quantity,
      unitPrice: num(rec.unitPrice),
      sales: sales ?? (num(rec.unitPrice) != null && quantity != null ? num(rec.unitPrice) * quantity : null),
      // Line cost: prefer a total-cost column; otherwise unit cost × quantity
      cost: num(rec.cost) ?? (num(rec.unitCost) != null ? num(rec.unitCost) * (quantity ?? 1) : null),
      profit: num(rec.profit),
      paymentMethod: txt(rec.paymentMethod),
      orderType: txt(rec.orderType),
      orderStatus: txt(rec.orderStatus),
      city: txt(rec.city),
      currency: txt(rec.currency),
      discount: num(rec.discount),
      tax: num(rec.tax),
      subCategory: txt(rec.subCategory),
      marketingChannel: txt(rec.marketingChannel),
      marketingSpend: num(rec.marketingSpend),
      employeeCount: num(rec.employeeCount),
      stockQuantity: num(rec.stockQuantity),
      raw: raw,
    });
  }

  return { records, mapping, unmappedColumns: unmapped };
}

// ── Dedupe keys ───────────────────────────────────────────────────────────────

function sha1(s) {
  return crypto.createHash("sha1").update(s).digest("hex");
}

/**
 * Assign dedupeKeys. For order-based data, key = orderId|productKey|lineSeq
 * so corrected re-uploads update the same line. Without orderId, key = hash
 * of the full row content.
 */
export function assignDedupeKeys(records) {
  const seqCounter = new Map(); // orderId|productKey → next seq

  return records.map((r) => {
    const productKey = r.productId || r.productName || "item";
    let key;
    if (r.orderId) {
      const base = `${r.orderId}|${productKey}`;
      const seq = seqCounter.get(base) || 0;
      seqCounter.set(base, seq + 1);
      key = `${base}|${seq}`;
    } else {
      key = "row|" + sha1(JSON.stringify([
        r.orderDate, r.orderTime, r.customerId, productKey, r.category,
        r.quantity, r.unitPrice, r.sales, r.cost, r.profit,
      ]));
    }
    return { ...r, dedupeKey: key };
  });
}

// ── Import ───────────────────────────────────────────────────────────────────

const INSERT_CHUNK = 500;

/**
 * Parse + normalize + upsert records for a business.
 * Returns BusinessImport stats. Never deletes existing history.
 */
export async function importRecords({
  businessId,
  userId,
  datasetUploadId = null,
  filePath,
  fileName = null,
}) {
  const ext = path.extname(filePath || "").toLowerCase();
  const rawRows = await parseUploadRows(filePath);
  const { records, mapping, unmappedColumns } = normalizeRows(rawRows);

  const imp = await BusinessImport.create({
    businessId,
    userId,
    datasetUploadId,
    fileName: fileName || path.basename(filePath || ""),
    fileType: ext.replace(".", ""),
    totalRows: rawRows.length,
    newRows: 0,
    updatedRows: 0,
    duplicateRows: 0,
    status: "completed",
    errorMessage: null,
  });
  if (records.length === 0) {
    await imp.update({ status: "failed", errorMessage: "No recognizable columns/rows after normalization." });
    return { import: imp, stats: { totalRows: rawRows.length, newRows: 0, updatedRows: 0, duplicateRows: 0, mapped: false } };
  }

  const keyed = assignDedupeKeys(records);

  // Which keys already exist for this business?
  const keys = keyed.map((r) => r.dedupeKey);
  const existing = await BusinessRecord.findAll({
    where: { businessId, dedupeKey: keys },
    attributes: ["dedupeKey"],
    raw: true,
  });
  const existingKeys = new Set(existing.map((e) => e.dedupeKey));

  const toInsert = [];
  const toUpdate = [];
  let duplicateRows = 0;

  // Group incoming by key — last occurrence in file wins (latest correction)
  const byKey = new Map();
  for (const r of keyed) byKey.set(r.dedupeKey, r);

  for (const [key, r] of byKey) {
    const payload = {
      businessId,
      userId,
      importId: imp.id,
      orderId: r.orderId,
      orderDate: r.orderDate,
      orderTime: r.orderTime,
      customerId: r.customerId,
      productId: r.productId,
      productName: r.productName,
      category: r.category,
      quantity: r.quantity,
      unitPrice: r.unitPrice,
      sales: r.sales,
      cost: r.cost,
      profit: r.profit,
      paymentMethod: r.paymentMethod,
      orderType: r.orderType,
      orderStatus: r.orderStatus,
      city: r.city || null,
      currency: r.currency || null,
      subCategory: r.subCategory,
      marketingChannel: r.marketingChannel,
      marketingSpend: r.marketingSpend,
      employeeCount: r.employeeCount,
      stockQuantity: r.stockQuantity,
      rawData: r.raw || null,
    };

    if (existingKeys.has(key)) {
      toUpdate.push(BusinessRecord.update(payload, { where: { businessId, dedupeKey: key } }));
    } else {
      toInsert.push({ ...payload, dedupeKey: key });
    }
  }

  // Rows beyond the first occurrence of a key inside this file are duplicates
  duplicateRows = keyed.length - byKey.size;

  // Bulk insert in chunks
  for (let i = 0; i < toInsert.length; i += INSERT_CHUNK) {
    await BusinessRecord.bulkCreate(toInsert.slice(i, i + INSERT_CHUNK), {
      ignoreDuplicates: true,
    });
  }

  // Apply updates (corrections) — run sequentially per key to stay simple
  let updatedRows = 0;
  for (const p of toUpdate) {
    const [count] = await p;
    updatedRows += count || 0;
  }

  // Recount true duplicates skipped by ignoreDuplicates (race-safe)
  const actualNew = toInsert.length > 0
    ? await BusinessRecord.count({
      where: {
        businessId,
        dedupeKey: toInsert.map((r) => r.dedupeKey),
        importId: imp.id,
      },
    })
    : 0;

  const dates = keyed.map((r) => r.orderDate).filter(Boolean).sort();
  await imp.update({
    newRows: actualNew,
    updatedRows,
    duplicateRows: duplicateRows + Math.max(0, toInsert.length - actualNew),
    dateRangeStart: dates[0] || null,
    dateRangeEnd: dates[dates.length - 1] || null,
  });

  return {
    import: imp,
    stats: {
      totalRows: rawRows.length,
      normalizedRows: records.length,
      newRows: actualNew,
      updatedRows,
      duplicateRows: imp.duplicateRows,
      dateRangeStart: imp.dateRangeStart,
      dateRangeEnd: imp.dateRangeEnd,
      mapped: true,
      mapping,
      unmappedColumns,
    },
  };
}

// ── Export accumulated history for ML ────────────────────────────────────────

const EXPORT_COLUMNS = [
  // canonical names the FastAPI Module_1 mapping understands
  ["order_id", "orderId"],
  ["date", "orderDate"],
  ["time", "orderTime"],
  ["customer", "customerId"],
  ["product_id", "productId"],
  ["product", "productName"],
  ["category", "category"],
  ["quantity", "quantity"],
  ["unit_price", "unitPrice"],
  ["sales", "sales"],
  ["cost", "cost"],
  ["profit", "profit"],
  ["payment_method", "paymentMethod"],
  ["order_type", "orderType"],
  ["order_status", "orderStatus"],
  ["region", "city"],
  ["currency", "currency"],
  ["sub_category", "subCategory"],
  ["marketing_channel", "marketingChannel"],
  ["marketing_spend", "marketingSpend"],
  ["employee_count", "employeeCount"],
  ["stock_quantity", "stockQuantity"],
];

function csvEscape(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Write ALL accumulated records for a business to a temp CSV using the
 * canonical column names Module_1 understands, and return the file path.
 * Returns null when the business has no records.
 */
export async function exportHistoryCsv(businessId, userId) {
  const records = await BusinessRecord.findAll({
    where: { businessId, userId },
    order: [["orderDate", "ASC"], ["id", "ASC"]],
    raw: true,
  });
  if (records.length === 0) return null;

  // Drop optional columns that are empty for every record (keeps the ML
  // column mapper from treating blank columns as present).
  const cols = EXPORT_COLUMNS.filter(([h, field]) =>
    ["date", "sales"].includes(h) || records.some((r) => r[field] !== null && r[field] !== undefined && r[field] !== ""));

  const header = cols.map(([h]) => h).join(",");
  const lines = [header];
  for (const r of records) {
    lines.push(cols.map(([, field]) => csvEscape(r[field])).join(","));
  }

  const dir = path.join(process.cwd(), "uploads", "history");
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `biz_${businessId}_history.csv`);
  fs.writeFileSync(filePath, lines.join("\n"), "utf8");
  return filePath;
}

/** Count accumulated records for a business (for UI/status). */
export async function getRecordStats(businessId, userId) {
  const [total, imports] = await Promise.all([
    BusinessRecord.count({ where: { businessId, userId } }),
    BusinessImport.findAll({
      where: { businessId, userId },
      order: [["createdAt", "DESC"]],
      attributes: ["id", "fileName", "dateRangeStart", "dateRangeEnd", "totalRows", "newRows", "updatedRows", "duplicateRows", "status", "createdAt"],
      raw: true,
    }),
  ]);
  return { totalRecords: total, imports };
}
