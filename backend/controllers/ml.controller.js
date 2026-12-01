/**
 * ml.controller.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles ML-related routes for /api/businesses/:id/ml-*
 *
 * Endpoints:
 *   POST  /api/businesses/:id/ml-upload     Upload file → trigger ML pipeline → save results
 *   GET   /api/businesses/:id/ml-analytics  Retrieve latest ML results for the business
 *   POST  /api/businesses/:id/ml-filter     Re-run with filters on last uploaded dataset
 *   GET   /api/businesses/:id/ml-uploads    List all dataset uploads for a business
 *   GET   /api/ml/health                    Check if ML service is alive
 * ─────────────────────────────────────────────────────────────────────────────
 */

import path from "path";
import fs from "fs";
import Business from "../models/business.model.js";
import DatasetUpload from "../models/datasetUpload.model.js";
import MlResult from "../models/mlResult.model.js";
import BusinessRecord from "../models/businessRecord.model.js";
import BusinessImport from "../models/businessImport.model.js";
import BusinessKpi from "../models/businessKpi.model.js";
import { runMLPipeline, runMLFilter, checkMLServiceHealth } from "../services/fastapi.service.js";
import { parseFile } from "../services/fileParser.service.js";
import { normalizeUpload } from "../services/uploadNormalize.js";
import {
  importRecords,
  exportHistoryCsv,
  getRecordStats,
} from "../services/businessData.service.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

const ok = (res, data, status = 200) =>
  res.status(status).json({ success: true, ...data });

const fail = (res, message, status = 400) =>
  res.status(status).json({ success: false, message });

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((err) => {
    console.error(`[ML Error] ${req.method} ${req.originalUrl}:`, err.message);
    return fail(res, err.message || "Internal server error.", 500);
  });

/** Ensure business belongs to user */
const findOwnedBusiness = async (businessId, userId) =>
  Business.findOne({ where: { id: businessId, userId } });

const num = (v) => (v == null || isNaN(Number(v)) ? null : Number(v));

const WORKBOOK_EXTS = [".xlsx", ".xls"];

/** Latest uploaded Excel workbook (its Expenses/Marketing/Products sheets enrich analysis). */
const latestWorkbook = async (businessId, userId) => {
  const ups = await DatasetUpload.findAll({ where: { businessId, userId }, order: [["createdAt", "DESC"]], limit: 20 });
  // filePath carries the real extension (e.g. a workbook unzipped from a .zip)
  const wb = ups.find((u) => u.filePath && WORKBOOK_EXTS.includes(path.extname(u.filePath).toLowerCase()) && fs.existsSync(u.filePath));
  return wb ? { path: wb.filePath, name: wb.originalName } : null;
};

/** Turn an ML-service error into { status, message } the UI can show. */
const mlError = (err) => {
  const status = err.response?.status;
  const detail = err.response?.data?.detail;
  if (status === 422 && detail) return { status: 422, message: typeof detail === "string" ? detail : JSON.stringify(detail) };
  if (err.code === "ECONNREFUSED" || err.code === "ECONNRESET" || !err.response) {
    return { status: 503, message: "The analytics engine is not reachable. Start the Python ML service (ml_service, port 8001) and try again." };
  }
  return { status: 502, message: `Analytics engine error: ${typeof detail === "string" ? detail : err.message}` };
};

/**
 * Persist headline metrics as real columns in business_kpis.
 * Called after every successful ML run so dashboards/reports can read
 * revenue, orders, customers, churn-adjacent and quality metrics directly.
 */
export const saveBusinessKpi = async ({ businessId, userId, uploadId, mlData, recordsCount }) => {
  const kpis = mlData?.kpis || {};
  const ins = mlData?.insights || {};
  const orders = ins.orders || {};
  const cust = ins.customer_analytics || {};
  const prof = ins.profitability || {};
  const peak = ins.peak_hours || {};
  const anom = mlData?.anomaly_summary || {};
  const fc = ins.demand_forecast || {};
  const hist = fc.history || [];
  const nextFc = (fc.forecast || [])[0] || null;

  const eng = mlData?.engine || {};
  const revenue = num(eng.summary?.total_revenue ?? kpis.total_revenue ?? prof.total_revenue);
  const grossProfit = num(prof.gross_profit ?? prof.total_profit);
  const totalOrders = num(orders.total_orders);
  const identifiedCustomers = num(cust.identified_customers);
  const anomalyPct = num(anom.anomaly_percentage);

  // Composite health score (0–100): data coverage + profitability + stability.
  // Heuristic — documented so it is never mistaken for an ML model output.
  let healthScore = num(eng.health?.score);
  if (healthScore == null && (revenue != null || totalOrders != null)) {
    healthScore = 40;
    if (revenue > 0) healthScore += 15;
    if (grossProfit > 0) healthScore += 15;
    if ((identifiedCustomers ?? 0) > 0) healthScore += 10;
    if (anomalyPct != null && anomalyPct < 10) healthScore += 10;
    if (fc.available) healthScore += 10;
    healthScore = Math.min(healthScore, 100);
  }

  await BusinessKpi.create({
    businessId,
    userId,
    uploadId: uploadId ?? null,
    revenue,
    cogs: num(prof.total_cogs),
    grossProfit,
    netProfit: grossProfit, // gross-profit basis until a net-of-expense model exists
    profitMarginPct: num(prof.gross_margin_pct ?? prof.profit_margin_pct ?? kpis.profit_margin),
    totalOrders: totalOrders != null ? Math.round(totalOrders) : null,
    avgOrderValue: num(orders.avg_order_value ?? kpis.average_order_value),
    totalQuantity: num(orders.total_quantity),
    identifiedCustomers: identifiedCustomers != null ? Math.round(identifiedCustomers) : null,
    walkInOrders: num(cust.walk_in_orders),
    repeatCustomerRatePct: num(cust.repeat_customer_rate_pct),
    churnRate: null,
    peakHour: peak.peak_label ?? null,
    peakHourOrders: num(peak.peak_orders),
    bestSeller: ins.best_selling_items?.[0]?.product ?? null,
    topCategory: ins.category_performance?.[0]?.category ?? null,
    anomalyCount: num(anom.anomaly_count ?? anom.anomalies_detected),
    anomalyPct,
    healthScore,
    nextForecastRevenue: num(nextFc?.forecast),
    nextForecastPeriod: nextFc?.period ?? null,
    recordsCount: recordsCount ?? num(mlData?.meta?.total_records),
    periodStart: hist[0]?.period ?? null,
    periodEnd: hist.length ? hist[hist.length - 1].period : (fc.last_actual_period ?? null),
    processedAt: new Date(),
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/businesses/:id/ml-upload
// Upload a CSV/Excel file → call FastAPI → save results to DB
// ─────────────────────────────────────────────────────────────────────────────
export const mlUpload = asyncHandler(async (req, res) => {
  const businessId = req.params.id;
  const userId = req.user.id;

  if (!req.file) {
    return fail(res, "No file uploaded. Send multipart/form-data with field 'file'.", 422);
  }

  const business = await findOwnedBusiness(businessId, userId);
  if (!business) return fail(res, "Business not found.", 404);

  const uploadedExt = path.extname(req.file.originalname || "").toLowerCase();
  if (![".csv", ".xlsx", ".xls", ".json", ".zip", ".tsv", ".txt"].includes(uploadedExt)) {
    try { fs.unlinkSync(req.file.path); } catch (_) { }
    return fail(res, `'${uploadedExt || "This"}' files can't be analysed. Upload sales data as CSV, Excel (.xlsx/.xls), JSON or a ZIP containing one.`, 415);
  }

  // Unzip / re-encode so the importer and the engine read the real data
  let file;
  try {
    file = normalizeUpload(req.file.path, req.file.originalname);
  } catch (err) {
    try { fs.unlinkSync(req.file.path); } catch (_) { }
    return fail(res, err.message || "The file could not be read.", err.status || 422);
  }
  const ext = file.ext;

  // ── 1. Record the upload in DB ────────────────────────────────────────────
  const upload = await DatasetUpload.create({
    businessId,
    userId,
    originalName: req.file.originalname,
    storedFilename: req.file.filename,
    filePath: file.path,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    status: "processing",
  });

  // ── 2. Accumulate normalized records (historical store) ────────────────────
  // Parse → normalize → dedupe/upsert into business_records. This runs even
  // if the ML service is down so history is never lost.
  let importStats = null;
  try {
    if (ext === ".json") throw Object.assign(new Error("json"), { skip: true });
    const { stats } = await importRecords({
      businessId,
      userId,
      datasetUploadId: upload.id,
      filePath: file.path,
      fileName: file.name,
    });
    importStats = stats;
  } catch (err) {
    if (!err.skip) {
      console.error("[ML] Record import failed:", err.message);
      // Not fatal: the ML engine can still analyse the raw file directly.
    }
    importStats = { mapped: false, error: err.skip ? null : err.message };
  }

  // For non-tabular files (e.g. PDF) that can't be normalized into
  // business_records, persist the parsed content on the upload row.
  if (!importStats?.mapped) {
    try {
      const parsedData = await parseFile(file.path);
      if (parsedData != null) await upload.update({ parsedData });
    } catch (parseErr) {
      console.warn("[ML] Parsed-data capture skipped:", parseErr.message);
    }
  }

  // ── 3. Call FastAPI ML service on the FULL accumulated history ─────────────
  // When records were stored we export the complete history as a canonical
  // CSV so every metric/forecast covers all imports to date. Fall back to
  // the raw uploaded file when nothing could be normalized.
  let mlFilePath = file.path;
  let mlFileName = file.name;
  let usedHistory = false;
  if (importStats?.mapped) {
    const historyPath = await exportHistoryCsv(businessId, userId);
    if (historyPath && fs.existsSync(historyPath)) {
      mlFilePath = historyPath;
      mlFileName = `history_${businessId}.csv`;
      usedHistory = true;
    }
  }

  // Workbooks: send the original too so Expenses / Marketing / Products
  // sheets are used (the history CSV only carries transactions).
  const supplementary = WORKBOOK_EXTS.includes(ext)
    ? { path: file.path, name: file.name }
    : await latestWorkbook(businessId, userId);

  let mlData;
  try {
    mlData = await runMLPipeline(mlFilePath, mlFileName, businessId, userId, {
      supplementary,
      currency: business.currency || "INR",
    });
  } catch (err) {
    const { status, message } = mlError(err);
    await upload.update({ status: "error", errorMessage: message });
    if (status === 422 && usedHistory === false) {
      try { fs.unlinkSync(req.file.path); } catch (_) { }
      if (file.path !== req.file.path) { try { fs.unlinkSync(file.path); } catch (_) { } }
    }
    return fail(res, status === 503 ? `${message} Your records were saved and will be analysed once it is running.` : message, status);
  } finally {
    if (usedHistory) { try { fs.unlinkSync(mlFilePath); } catch (_) { } }
  }

  // ── 3. Persist ML results ─────────────────────────────────────────────────
  const kpis = mlData.kpis || {};

  // Upsert: overwrite any existing result for this upload
  const [mlResult] = await MlResult.upsert({
    uploadId: upload.id,
    businessId,
    userId,
    results: mlData,
    totalRevenue: mlData.engine?.summary?.total_revenue ?? kpis.total_revenue ?? null,
    customerCount: kpis.customer_count ?? null,
    profitMargin: kpis.profit_margin ?? null,
    averageOrderValue: kpis.average_order_value ?? null,
    anomalyCount: mlData.anomaly_summary?.anomaly_count ?? null,
    anomalyPercentage: mlData.anomaly_summary?.anomaly_percentage ?? null,
    processedAt: new Date(),
  });

  // Update upload record with final stats
  await upload.update({
    status: "done",
    totalRecords: mlData.meta?.total_records ?? null,
    cleanedRecords: mlData.meta?.cleaned_records ?? null,
  });

  // Persist headline metrics as queryable KPI columns
  await saveBusinessKpi({
    businessId, userId, uploadId: upload.id, mlData,
    recordsCount: importStats?.totalRows ?? mlData.meta?.total_records,
  });

  // Also update business record to flag it has an uploaded file
  await business.update({ uploadedFile: req.file.filename });

  return ok(res, {
    message: "File processed by ML pipeline and results saved.",
    uploadId: upload.id,
    mlResultId: mlResult.id ?? mlResult?.dataValues?.id,
    import: importStats,
    fileNotes: file.notes,
    historyRecordsUsed: usedHistory,
    summary: {
      total_records: mlData.meta?.total_records,
      cleaned_records: mlData.meta?.cleaned_records,
      kpis,
      anomaly_summary: mlData.anomaly_summary,
      alerts: mlData.alerts,
    },
    data: mlData,
  }, 201);
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/businesses/:id/ml-reprocess
// Re-run the ML pipeline on the FULL accumulated history — no file upload
// needed. Use this after the ML service was down during an import, or to
// regenerate analytics from stored records.
// ─────────────────────────────────────────────────────────────────────────────
export const mlReprocess = asyncHandler(async (req, res) => {
  const businessId = req.params.id;
  const userId = req.user.id;

  const business = await findOwnedBusiness(businessId, userId);
  if (!business) return fail(res, "Business not found.", 404);

  const stats = await getRecordStats(businessId, userId);
  if (!stats?.totalRecords) {
    return fail(res, "No stored business records to process. Upload a data file first.", 404);
  }

  const historyPath = await exportHistoryCsv(businessId, userId);
  if (!historyPath || !fs.existsSync(historyPath)) {
    return fail(res, "Could not export accumulated history for processing.", 500);
  }

  // Reuse the most recent upload row so MlResult.uploadId stays valid
  const latestUpload = await DatasetUpload.findOne({
    where: { businessId, userId },
    order: [["createdAt", "DESC"]],
  });

  let mlData;
  try {
    mlData = await runMLPipeline(historyPath, `history_${businessId}.csv`, businessId, userId, {
      supplementary: await latestWorkbook(businessId, userId),
      currency: business.currency || "INR",
    });
  } catch (err) {
    const { status, message } = mlError(err);
    return fail(res, message, status);
  } finally {
    try { fs.unlinkSync(historyPath); } catch (_) { }
  }

  if (!latestUpload) {
    return fail(res, "No dataset upload record found for this business.", 404);
  }

  const kpis = mlData.kpis || {};
  const [mlResult] = await MlResult.upsert({
    uploadId: latestUpload.id,
    businessId,
    userId,
    results: mlData,
    totalRevenue: mlData.engine?.summary?.total_revenue ?? kpis.total_revenue ?? null,
    customerCount: kpis.customer_count ?? null,
    profitMargin: kpis.profit_margin ?? null,
    averageOrderValue: kpis.average_order_value ?? null,
    anomalyCount: mlData.anomaly_summary?.anomaly_count ?? null,
    anomalyPercentage: mlData.anomaly_summary?.anomaly_percentage ?? null,
    processedAt: new Date(),
  });

  await saveBusinessKpi({
    businessId, userId, uploadId: latestUpload.id, mlData,
    recordsCount: stats.totalRecords,
  });

  return ok(res, {
    message: "ML analytics regenerated from accumulated history.",
    recordsUsed: stats.totalRecords,
    mlResultId: mlResult.id ?? mlResult?.dataValues?.id,
    summary: {
      total_records: mlData.meta?.total_records,
      cleaned_records: mlData.meta?.cleaned_records,
      kpis,
      anomaly_summary: mlData.anomaly_summary,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/businesses/:id/ml-analytics
// Return the latest saved ML results for the dashboard
// ─────────────────────────────────────────────────────────────────────────────
export const getMLAnalytics = asyncHandler(async (req, res) => {
  const businessId = req.params.id;
  const userId = req.user.id;

  const business = await findOwnedBusiness(businessId, userId);
  if (!business) return fail(res, "Business not found.", 404);

  const latestResult = await MlResult.findOne({
    where: { businessId, userId },
    order: [["processedAt", "DESC"]],
  });

  if (!latestResult) {
    // No ML results yet — not an error, just empty
    return ok(res, {
      hasMLData: false,
      mlResults: null,
      message: "No ML results yet. Upload a CSV/Excel dataset to generate analytics.",
    });
  }

  const upload = await DatasetUpload.findByPk(latestResult.uploadId);

  return ok(res, {
    hasMLData: true,
    uploadInfo: {
      id: upload?.id,
      originalName: upload?.originalName,
      uploadedAt: upload?.createdAt,
      totalRecords: upload?.totalRecords,
      cleanedRecords: upload?.cleanedRecords,
    },
    processedAt: latestResult.processedAt,
    // Flat KPIs for convenience
    kpis: {
      total_revenue: latestResult.totalRevenue ? Number(latestResult.totalRevenue) : null,
      customer_count: latestResult.customerCount,
      profit_margin: latestResult.profitMargin ? Number(latestResult.profitMargin) : null,
      average_order_value: latestResult.averageOrderValue ? Number(latestResult.averageOrderValue) : null,
      anomaly_count: latestResult.anomalyCount,
      anomaly_percentage: latestResult.anomalyPercentage ? Number(latestResult.anomalyPercentage) : null,
    },
    // Full results (charts, alerts, cleaning_report, etc.)
    mlResults: latestResult.results,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/businesses/:id/ml-filter
// Re-run with filters on the last uploaded dataset
// ─────────────────────────────────────────────────────────────────────────────
export const mlFilter = asyncHandler(async (req, res) => {
  const businessId = req.params.id;
  const userId = req.user.id;

  const business = await findOwnedBusiness(businessId, userId);
  if (!business) return fail(res, "Business not found.", 404);

  // Find the most recent completed upload
  const latestUpload = await DatasetUpload.findOne({
    where: { businessId, userId, status: "done" },
    order: [["createdAt", "DESC"]],
  });

  if (!latestUpload) {
    return fail(res, "No completed dataset upload found. Please upload a file first.", 404);
  }

  const filters = {
    region: req.body.region || "",
    category: req.body.category || "",
    start_date: req.body.start_date || "",
    end_date: req.body.end_date || "",
  };

  let filterData;
  try {
    filterData = await runMLFilter(
      latestUpload.filePath,
      latestUpload.originalName,
      filters
    );
  } catch (err) {
    const detail = err.response?.data?.detail || err.message;
    return fail(res, `Filter failed: ${detail}`, 503);
  }

  return ok(res, {
    filters,
    ...filterData,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/businesses/:id/ml-uploads
// List all dataset uploads for a business
// ─────────────────────────────────────────────────────────────────────────────
export const listMLUploads = asyncHandler(async (req, res) => {
  const businessId = req.params.id;
  const userId = req.user.id;

  const business = await findOwnedBusiness(businessId, userId);
  if (!business) return fail(res, "Business not found.", 404);

  const uploads = await DatasetUpload.findAll({
    where: { businessId, userId },
    order: [["createdAt", "DESC"]],
    attributes: [
      "id", "originalName", "status", "totalRecords", "cleanedRecords",
      "sizeBytes", "createdAt", "errorMessage",
    ],
  });

  return ok(res, { count: uploads.length, uploads });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/ml/health
// ─────────────────────────────────────────────────────────────────────────────
export const mlServiceHealth = asyncHandler(async (_req, res) => {
  const alive = await checkMLServiceHealth();
  return ok(res, {
    mlService: alive ? "online" : "offline",
    url: process.env.ML_SERVICE_URL || "http://localhost:8001",
  });
});
