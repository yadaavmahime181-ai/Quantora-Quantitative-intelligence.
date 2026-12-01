"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import API from "@/config/api";
import AuthCard from "@/components/q/AuthCard";

function ResetForm() {
  const token = useSearchParams().get("token") || "";
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr("Use at least 8 characters with a letter and a number.");
    if (pw !== pw2) return setErr("Passwords don't match.");
    setBusy(true); setErr("");
    try {
      const r = await API.post("/auth/reset-password", { token, password: pw });
      setOk(r.data.message);
      setTimeout(() => router.push("/login"), 1800);
    } catch (ex) {
      setErr(ex.response?.data?.message || "Could not reset password.");
    } finally { setBusy(false); }
  };
  if (!token) return <div className="q-alert q-alert-danger">This reset link is incomplete. <Link href="/forgot-password">Request a new one</Link>.</div>;
  if (ok) return <div className="q-alert q-alert-success">{ok} Redirecting to sign in…</div>;
  return (
    <form onSubmit={submit} noValidate>
      <div className="q-form-group" style={{ marginBottom: 12 }}>
        <label className="q-label" htmlFor="pw">New password</label>
        <input id="pw" type="password" autoComplete="new-password" className="q-input" value={pw} onChange={(e) => setPw(e.target.value)} />
      </div>
      <div className="q-form-group">
        <label className="q-label" htmlFor="pw2">Confirm password</label>
        <input id="pw2" type="password" autoComplete="new-password" className="q-input" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </div>
      {err && <div className="q-form-error" role="alert">{err}</div>}
      <button className="q-btn q-btn-primary" type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Saving…" : "Set new password"}</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" subtitle="Reset links are single-use and expire after 30 minutes.">
      <Suspense fallback={null}><ResetForm /></Suspense>
      <p style={{ fontSize: "0.85rem", marginTop: 18, textAlign: "center" }}><Link href="/login">Back to sign in</Link></p>
    </AuthCard>
  );
}
