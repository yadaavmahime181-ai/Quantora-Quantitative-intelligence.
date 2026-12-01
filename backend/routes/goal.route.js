import express from "express";
import { protect } from "../middleware/auth.middleware.js";
import { listGoals, createGoal, deleteGoal } from "../controllers/goal.controller.js";

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get("/:id/goals", protect, wrap(listGoals));
router.post("/:id/goals", protect, wrap(createGoal));
router.delete("/:id/goals/:goalId", protect, wrap(deleteGoal));

export default router;
