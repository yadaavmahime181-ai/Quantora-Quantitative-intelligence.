"use client";
import { Sparkles } from "lucide-react";

/** Minimal centred auth card (used by forgot / reset password). */
export default function AuthCard({ title, subtitle, children }) {
  return (
    <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "var(--q-bg)" }}>
      <div className="q-card" style={{ width: "100%", maxWidth: 420, padding: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#8B1A1A,#C0392B)", display: "flex", alignItems: "center", justifyContent: "center" }}><Sparkles size={16} color="#fff" /></div>
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>Quantora</span>
        </div>
        <h1 style={{ fontSize: "1.35rem", fontWeight: 700 }}>{title}</h1>
        {subtitle && <p style={{ color: "var(--q-text-3)", fontSize: "0.9rem", marginTop: 4, marginBottom: 18 }}>{subtitle}</p>}
        {children}
      </div>
    </main>
  );
}
