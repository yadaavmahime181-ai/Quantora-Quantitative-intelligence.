import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Op } from "sequelize";
import { sendMail, mailConfigured } from "../services/mail.service.js";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../utils/generateToken.js";
import {
  storeRefreshToken,
  validateRefreshToken,
  deleteRefreshToken,
  blacklistToken,
  isTokenBlacklisted,
} from "../config/redis.js";
import JWT_REFRESH_SECRET from "../config/jwt.refresh.secret.js";

// ── Consistent response helpers ───────────────────────────────────────────────
const ok = (res, data, status = 200) =>
  res.status(status).json({ success: true, ...data });

const fail = (res, message, status = 400) =>
  res.status(status).json({ success: false, message });

// ── Build the safe user payload (never include password) ──────────────────────
const userPayload = (user) => ({
  _id: user.id,       // keep _id alias for frontend compatibility
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  isVerified: user.isVerified,
  subscriptionType: user.subscriptionType,
  phone: user.phone || null,
  company: user.company || null,
  website: user.website || null,
  bio: user.bio || null,
  timezone: user.timezone || null,
  createdAt: user.createdAt || null,
});

// ── REGISTER ──────────────────────────────────────────────────────────────────
// POST /api/auth/register
// Body: { name, email, password }
// Returns: { success, user, accessToken, refreshToken }
export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Check duplicate email
    const existing = await User.findOne({ where: { email: email.toLowerCase().trim() } });
    if (existing) {
      return fail(res, "An account with this email already exists.", 409);
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
    });

    const accessToken = generateAccessToken(user.id);
    const refreshToken = generateRefreshToken(user.id);

    // Store refresh token in Redis
    await storeRefreshToken(user.id, refreshToken);

    return ok(res, {
      user: userPayload(user),
      accessToken,
      refreshToken,
      // Legacy field kept for older frontend code
      token: accessToken,
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    }, 201);
  } catch (error) {
    console.error("[register]", error.message);
    return fail(res, error.message, 500);
  }
};

// ── LOGIN ─────────────────────────────────────────────────────────────────────
// POST /api/auth/login
// Body: { email, password }
// Returns: { success, user, accessToken, refreshToken }
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ where: { email: email.toLowerCase().trim() } });
    if (!user) {
      return fail(res, "Invalid email or password.", 401);
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return fail(res, "Invalid email or password.", 401);
    }

    const accessToken = generateAccessToken(user.id);
    const refreshToken = generateRefreshToken(user.id);

    // Store refresh token in Redis (replaces any previous one)
    await storeRefreshToken(user.id, refreshToken);

    return ok(res, {
      user: userPayload(user),
      accessToken,
      refreshToken,
      // Legacy fields
      token: accessToken,
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    });
  } catch (error) {
    console.error("[login]", error.message);
    return fail(res, error.message, 500);
  }
};

// ── REFRESH TOKEN ─────────────────────────────────────────────────────────────
// POST /api/auth/refresh-token
// Body: { refreshToken }
// Returns: { success, accessToken, refreshToken }
export const refreshToken = async (req, res) => {
  try {
    const { refreshToken: token } = req.body;

    if (!token) {
      return fail(res, "Refresh token is required.", 401);
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_REFRESH_SECRET);
    } catch (err) {
      return fail(res, "Invalid or expired refresh token.", 401);
    }

    // Validate against Redis-stored token
    const isValid = await validateRefreshToken(decoded.id, token);
    if (!isValid) {
      return fail(res, "Refresh token reuse detected. Please login again.", 401);
    }

    const user = await User.findByPk(decoded.id, {
      attributes: { exclude: ["password"] },
    });
    if (!user) {
      return fail(res, "User not found.", 401);
    }

    const newAccessToken = generateAccessToken(user.id);
    const newRefreshToken = generateRefreshToken(user.id);

    // Rotate: store the new refresh token in Redis
    await storeRefreshToken(user.id, newRefreshToken);

    return ok(res, {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      token: newAccessToken, // legacy
    });
  } catch (error) {
    console.error("[refreshToken]", error.message);
    return fail(res, "Token refresh failed.", 401);
  }
};

// ── LOGOUT ────────────────────────────────────────────────────────────────────
// POST /api/auth/logout
// Headers: Authorization: Bearer <accessToken>
// Blacklists the access token & deletes the refresh token from Redis
export const logout = async (req, res) => {
  try {
    // Blacklist the current access token if provided
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      await blacklistToken(token);
    }

    // If a refreshToken was sent in the body, delete it from Redis
    const { refreshToken: rt, userId } = req.body || {};
    if (userId) {
      await deleteRefreshToken(userId);
    }

    return ok(res, { message: "Logged out successfully." });
  } catch (error) {
    console.error("[logout]", error.message);
    return ok(res, { message: "Logged out." }); // always succeed
  }
};

// ── GET CURRENT USER ──────────────────────────────────────────────────────────
// GET /api/auth/me  OR  GET /api/users/me
// Headers: Authorization: Bearer <accessToken>
// Returns: { success, user }
export const getMe = async (req, res) => {
  try {
    // req.user is set by protect middleware (already excludes password)
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ["password"] },
    });
    if (!user) {
      return fail(res, "User not found.", 404);
    }
    return ok(res, { user: userPayload(user) });
  } catch (error) {
    console.error("[getMe]", error.message);
    return fail(res, error.message, 500);
  }
};


// ── FORGOT PASSWORD ───────────────────────────────────────────────────────────
// POST /api/auth/forgot-password  { email }
// Always responds the same way so the endpoint can't be used to discover
// which emails have accounts. The token is single-use and valid 30 minutes.
const RESET_TTL_MIN = 30;
const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");

export const forgotPassword = async (req, res) => {
  const generic = "If an account exists for that email, a password reset link has been sent.";
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, "A valid email address is required.", 400);
    const user = await User.findOne({ where: { email } });
    if (!user) return ok(res, { message: generic });

    const token = crypto.randomBytes(32).toString("hex");
    await user.update({ resetTokenHash: hashToken(token), resetTokenExpires: new Date(Date.now() + RESET_TTL_MIN * 60000) });
    const base = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN || "http://localhost:3000").split(",")[0].replace(/\/$/, "");
    const resetUrl = `${base}/reset-password?token=${token}`;
    await sendMail({
      to: user.email,
      subject: "Reset your Quantora password",
      text: `Hi ${user.name},\n\nUse this link to set a new password (valid ${RESET_TTL_MIN} minutes):\n${resetUrl}\n\nIf you didn't request this, ignore this email.`,
      html: `<p>Hi ${user.name},</p><p><a href="${resetUrl}">Set a new password</a> (valid ${RESET_TTL_MIN} minutes).</p><p>If you didn't request this, ignore this email.</p>`,
    });
    // Local development without SMTP: return the link so the flow is testable.
    const devLink = !mailConfigured() && process.env.NODE_ENV !== "production" ? { devResetUrl: resetUrl } : {};
    return ok(res, { message: generic, ...devLink });
  } catch (error) {
    console.error("[forgotPassword]", error.message);
    return ok(res, { message: generic });
  }
};

// ── RESET PASSWORD ────────────────────────────────────────────────────────────
// POST /api/auth/reset-password  { token, password }
export const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (!token || typeof token !== "string") return fail(res, "Reset link is invalid.", 400);
    if (!password || password.length < 8) return fail(res, "Password must be at least 8 characters.", 400);
    const user = await User.findOne({
      where: { resetTokenHash: hashToken(token), resetTokenExpires: { [Op.gt]: new Date() } },
    });
    if (!user) return fail(res, "This reset link is invalid or has expired. Request a new one.", 400);
    await user.update({ password: await bcrypt.hash(password, 12), resetTokenHash: null, resetTokenExpires: null });
    await deleteRefreshToken(user.id); // sign out other sessions
    return ok(res, { message: "Password updated. You can now sign in." });
  } catch (error) {
    console.error("[resetPassword]", error.message);
    return fail(res, "Could not reset password.", 500);
  }
};
