"use client";
import { useState } from "react";
import Link from "next/link";
import API from "@/config/api";
import AuthCard from "@/components/q/AuthCard";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("Enter a valid email address.");
    setBusy(true); setErr("");
    try {
      const r = await API.post("/auth/forgot-password", { email });
      setDone(r.data);
    } catch (ex) {
      setErr(ex.response?.data?.message || "Something went wrong. Try again.");
    } finally { setBusy(false); }
  };
  return (
    <AuthCard title="Forgot your password?" subtitle="Enter your account email and we'll send you a reset link.">
      {done ? (
        <div>
          <div className="q-alert q-alert-success" style={{ fontSize: "0.88rem" }}>{done.message}</div>
          {done.devResetUrl && (
            <div className="q-alert q-alert-info" style={{ fontSize: "0.8rem", marginTop: 10, wordBreak: "break-all" }}>
              Development mode (no email server configured): <a href={done.devResetUrl}>open the reset link</a>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="q-form-group">
            <label className="q-label" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" className="q-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {err && <div className="q-form-error" role="alert">{err}</div>}
          <button className="q-btn q-btn-primary" type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
      <p style={{ fontSize: "0.85rem", marginTop: 18, textAlign: "center" }}><Link href="/login">Back to sign in</Link></p>
    </AuthCard>
  );
}
