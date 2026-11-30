import express from "express";
import { analyzeIdea, analyzeExistingBusiness } from "../controllers/aiControlers.js";
import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

// Primary AI analysis routes (supporting both naming conventions)
router.post("/analyze", protect, analyzeIdea);
router.post("/analyze-idea", protect, analyzeIdea);

// Existing business analysis route
router.post("/analyze-existing", protect, analyzeExistingBusiness);

export default router;