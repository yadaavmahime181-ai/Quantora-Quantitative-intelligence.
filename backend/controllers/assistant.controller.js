/**
 * assistant.controller.js — AI business analyst chat.
 *   POST /api/businesses/:id/chat      { message, history? }
 *   GET  /api/assistant/status         which answer mode is active
 */
import Business from "../models/business.model.js";
import MlResult from "../models/mlResult.model.js";
import { chat, llmProvider, ASSISTANT_SUGGESTIONS } from "../services/assistant.service.js";

const SYMBOLS = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SAR: "SAR ", PKR: "Rs " };

export const assistantStatus = (_req, res) => {
  const provider = llmProvider();
  res.json({
    success: true,
    mode: provider || "grounded",
    description: provider
      ? `Answers are computed from your data and phrased by ${provider === "claude" ? "Claude" : "Groq"}.`
      : "Answers are computed directly from your analysed data (no external AI key configured).",
    suggestions: ASSISTANT_SUGGESTIONS,
  });
};

export const businessChat = async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    if (!message) return res.status(400).json({ success: false, message: "Please type a question." });
    if (message.length > 2000) return res.status(400).json({ success: false, message: "Question is too long (max 2000 characters)." });
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];

    const business = await Business.findOne({ where: { id: req.params.id, userId: req.user.id } });
    if (!business) return res.status(404).json({ success: false, message: "Business not found." });

    const latest = await MlResult.findOne({
      where: { businessId: business.id, userId: req.user.id },
      order: [["processedAt", "DESC"]],
    });
    const engine = latest?.results?.engine || null;
    const reply = await chat({
      question: message,
      history,
      engine,
      business,
      currencySymbol: SYMBOLS[(business.currency || "INR").toUpperCase()] ?? "",
    });
    return res.json({ success: true, ...reply, analysedAt: latest?.processedAt || null });
  } catch (err) {
    console.error("[assistant]", err);
    return res.status(500).json({ success: false, message: "The assistant could not answer right now." });
  }
};
