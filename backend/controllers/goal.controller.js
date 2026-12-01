import Business from "../models/business.model.js";
import BusinessGoal, { GOAL_METRICS } from "../models/businessGoal.model.js";

const owned = (id, userId) => Business.findOne({ where: { id, userId } });

export const listGoals = async (req, res) => {
  if (!(await owned(req.params.id, req.user.id))) return res.status(404).json({ success: false, message: "Business not found." });
  const goals = await BusinessGoal.findAll({ where: { businessId: req.params.id, userId: req.user.id }, order: [["createdAt", "ASC"]] });
  res.json({ success: true, goals });
};

export const createGoal = async (req, res) => {
  if (!(await owned(req.params.id, req.user.id))) return res.status(404).json({ success: false, message: "Business not found." });
  const { metric, target, deadline, baseline, note } = req.body || {};
  if (!GOAL_METRICS.includes(metric)) return res.status(400).json({ success: false, message: "Choose a metric for the goal." });
  const t = Number(target);
  if (!Number.isFinite(t) || t < 0) return res.status(400).json({ success: false, message: "Target must be a positive number." });
  if (/pct$|score$/.test(metric) && t > 100) return res.status(400).json({ success: false, message: "Percentages and scores can't exceed 100." });
  if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline)))) {
    return res.status(400).json({ success: false, message: "Deadline must be a valid date." });
  }
  const b = Number(baseline);
  const goal = await BusinessGoal.create({
    businessId: req.params.id, userId: req.user.id, metric, target: t,
    baseline: Number.isFinite(b) ? b : null, deadline: deadline || null, note: note ? String(note).slice(0, 300) : null,
  });
  res.status(201).json({ success: true, goal });
};

export const deleteGoal = async (req, res) => {
  const n = await BusinessGoal.destroy({ where: { id: req.params.goalId, businessId: req.params.id, userId: req.user.id } });
  if (!n) return res.status(404).json({ success: false, message: "Goal not found." });
  res.json({ success: true });
};
