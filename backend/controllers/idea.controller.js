/**
 * idea.controller.js — New Business / New Project feasibility (Module 1).
 *   POST   /api/ideas          evaluate + save
 *   GET    /api/ideas          list my projects
 *   GET    /api/ideas/:id      one project with full report
 *   PUT    /api/ideas/:id      re-evaluate with edited inputs
 *   DELETE /api/ideas/:id
 */
import IdeaProject from "../models/ideaProject.model.js";
import { runFeasibility } from "../services/fastapi.service.js";

const TYPES = ["restaurant", "cafe", "bakery", "food_retail", "grocery", "clothing", "electronics", "pharmacy", "salon",
  "gym", "ecommerce", "saas", "services", "education", "manufacturing", "other"];

const numOrNull = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

export function validateIdeaInput(body = {}) {
  const errors = [];
  const name = String(body.business_name || "").trim();
  if (name.length < 2) errors.push("Business name is required.");
  if (!TYPES.includes(body.business_type)) errors.push("Choose a valid business type.");
  const numeric = ["investment_budget", "setup_cost", "monthly_rent", "monthly_salaries", "monthly_other_costs",
    "monthly_marketing", "avg_price", "avg_unit_cost", "expected_monthly_units", "experience_years"];
  for (const k of numeric) {
    const v = numOrNull(body[k]);
    if (body[k] !== undefined && body[k] !== "" && v === null) errors.push(`${k.replace(/_/g, " ")} must be a number.`);
    if (v !== null && v < 0) errors.push(`${k.replace(/_/g, " ")} cannot be negative.`);
  }
  const products = Array.isArray(body.products) ? body.products.filter((p) => p && String(p.name || "").trim()) : [];
  for (const p of products) {
    if (numOrNull(p.price) === null || Number(p.price) <= 0) errors.push(`Product '${p.name}' needs a price above 0.`);
    if (p.unit_cost !== undefined && p.unit_cost !== "" && numOrNull(p.unit_cost) === null) errors.push(`Product '${p.name}' cost must be a number.`);
  }
  if (!products.length && !(numOrNull(body.avg_price) > 0)) errors.push("Add at least one product with a price, or an average selling price.");
  const avgP = numOrNull(body.avg_price), avgC = numOrNull(body.avg_unit_cost);
  if (avgP && avgC && avgC >= avgP) errors.push("Average unit cost should be lower than the selling price.");
  return errors;
}

function clean(body) {
  const out = { ...body };
  for (const [k, v] of Object.entries(out)) if (typeof v === "string") out[k] = v.trim().slice(0, 2000);
  out.locations = (Array.isArray(body.locations) ? body.locations : [body.location]).filter(Boolean).map((l) => String(l).trim()).slice(0, 3);
  out.competitors = (Array.isArray(body.competitors) ? body.competitors : String(body.competitors || "").split(",")).map((c) => String(c).trim()).filter(Boolean).slice(0, 10);
  out.products = (Array.isArray(body.products) ? body.products : []).filter((p) => p && String(p.name || "").trim()).slice(0, 25);
  return out;
}

async function evaluate(inputs) {
  try {
    return { result: await runFeasibility(inputs) };
  } catch (err) {
    const detail = err.response?.data?.detail;
    if (err.response?.status === 422) return { error: { status: 422, message: String(detail) } };
    return { error: { status: 503, message: "The analysis engine is not reachable. Start the Python ML service (port 8001) and try again." } };
  }
}

export const createIdea = async (req, res) => {
  const errors = validateIdeaInput(req.body);
  if (errors.length) return res.status(400).json({ success: false, message: errors.join(" "), errors });
  const inputs = clean(req.body);
  const { result, error } = await evaluate(inputs);
  if (error) return res.status(error.status).json({ success: false, message: error.message });
  const project = await IdeaProject.create({
    userId: req.user.id,
    title: inputs.business_name,
    businessType: inputs.business_type,
    location: inputs.locations[0] || null,
    score: result.feasibility?.score ?? null,
    verdict: result.feasibility?.verdict ?? null,
    inputs,
    result,
  });
  return res.status(201).json({ success: true, project });
};

export const updateIdea = async (req, res) => {
  const project = await IdeaProject.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!project) return res.status(404).json({ success: false, message: "Project not found." });
  const errors = validateIdeaInput(req.body);
  if (errors.length) return res.status(400).json({ success: false, message: errors.join(" "), errors });
  const inputs = clean(req.body);
  const { result, error } = await evaluate(inputs);
  if (error) return res.status(error.status).json({ success: false, message: error.message });
  await project.update({
    title: inputs.business_name, businessType: inputs.business_type, location: inputs.locations[0] || null,
    score: result.feasibility?.score ?? null, verdict: result.feasibility?.verdict ?? null, inputs, result,
  });
  return res.json({ success: true, project });
};

export const listIdeas = async (req, res) => {
  const projects = await IdeaProject.findAll({
    where: { userId: req.user.id },
    order: [["updatedAt", "DESC"]],
    attributes: ["id", "title", "businessType", "location", "score", "verdict", "createdAt", "updatedAt"],
  });
  res.json({ success: true, projects });
};

export const getIdea = async (req, res) => {
  const project = await IdeaProject.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!project) return res.status(404).json({ success: false, message: "Project not found." });
  res.json({ success: true, project });
};

export const deleteIdea = async (req, res) => {
  const n = await IdeaProject.destroy({ where: { id: req.params.id, userId: req.user.id } });
  if (!n) return res.status(404).json({ success: false, message: "Project not found." });
  res.json({ success: true });
};
