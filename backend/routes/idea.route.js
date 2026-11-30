import express from "express";
import { protect } from "../middleware/auth.middleware.js";
import { createIdea, listIdeas, getIdea, updateIdea, deleteIdea } from "../controllers/idea.controller.js";

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.post("/", protect, wrap(createIdea));
router.get("/", protect, wrap(listIdeas));
router.get("/:id", protect, wrap(getIdea));
router.put("/:id", protect, wrap(updateIdea));
router.delete("/:id", protect, wrap(deleteIdea));

export default router;
