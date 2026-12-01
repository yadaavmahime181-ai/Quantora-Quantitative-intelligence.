import jwt from "jsonwebtoken";
import JWT_SECRET from "../config/jwt.secret.js";
import JWT_REFRESH_SECRET from "../config/jwt.refresh.secret.js";

// ── Access token (short-lived) ────────────────────────────────────────────────
export const generateAccessToken = (id) => {
  return jwt.sign({ id }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRATION || "15m",
  });
};

// ── Refresh token (long-lived) ────────────────────────────────────────────────
export const generateRefreshToken = (id) => {
  return jwt.sign({ id }, JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRATION || "7d",
  });
};

// ── Default export kept for backward-compatibility (user.controller.js) ───────
const generateToken = (id) => generateAccessToken(id);
export default generateToken;
