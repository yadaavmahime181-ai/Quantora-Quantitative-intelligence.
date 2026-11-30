/**
 * fastapi.service.js — thin client for the Python ML service.
 */
import axios from "axios";
import FormData from "form-data";
import fs from "fs";

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:8001";
const ML_TIMEOUT_MS = parseInt(process.env.ML_TIMEOUT_MS || "180000", 10);

const post = (path, form) =>
  axios.post(`${ML_SERVICE_URL}${path}`, form, {
    headers: { ...form.getHeaders() },
    timeout: ML_TIMEOUT_MS,
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
  });

/**
 * Run the full pipeline (legacy dashboard modules + Quantora engine).
 * `supplementary` = { path, name } of an original workbook whose Expenses /
 * Marketing / Products sheets enrich the analysis.
 */
export async function runMLPipeline(filePath, filename, businessId = "", userId = "", options = {}) {
  const form = new FormData();
  form.append("file", fs.createReadStream(filePath), { filename });
  if (options.supplementary?.path && fs.existsSync(options.supplementary.path)) {
    form.append("supplementary", fs.createReadStream(options.supplementary.path), { filename: options.supplementary.name });
  }
  form.append("currency", String(options.currency || "INR"));
  form.append("business_id", String(businessId));
  form.append("user_id", String(userId));
  const response = await post("/process", form);
  return response.data;
}

export async function runMLFilter(filePath, filename, filters = {}) {
  const form = new FormData();
  form.append("file", fs.createReadStream(filePath), { filename });
  for (const k of ["region", "category", "start_date", "end_date"]) if (filters[k]) form.append(k, filters[k]);
  const response = await post("/filter", form);
  return response.data;
}

export async function runFeasibility(payload) {
  const response = await axios.post(`${ML_SERVICE_URL}/feasibility`, payload, { timeout: ML_TIMEOUT_MS });
  return response.data;
}

export async function checkMLServiceHealth() {
  try {
    const res = await axios.get(`${ML_SERVICE_URL}/health`, { timeout: 5000 });
    return res.data?.status === "ok";
  } catch {
    return false;
  }
}
