/**
 * mail.service.js — sends transactional email when SMTP is configured.
 * Without SMTP (local development) the message is logged instead.
 */
import nodemailer from "nodemailer";

let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

export const mailConfigured = () => Boolean(transporter);

export async function sendMail({ to, subject, text, html }) {
  if (!transporter) {
    console.log(`[mail] SMTP not configured — would send to ${to}: ${subject}\n${text}`);
    return false;
  }
  await transporter.sendMail({ from: process.env.MAIL_FROM || "Quantora <no-reply@quantora.local>", to, subject, text, html });
  return true;
}
