"use client";
import { useState, useEffect, useMemo } from "react";
import { Bell, AlertTriangle, TrendingUp, Lightbulb, FileText, Check, Settings, Database, Bot } from "lucide-react";
import { useRouter } from "next/navigation";
import API from "@/config/api";
import { useBusiness } from "@/context/BusinessContext";

const TYPE_STYLE = {
  risk: { icon: AlertTriangle, color: "#DC2626", bg: "#FEF2F2", border: "#FECACA" },
  opportunity: { icon: Lightbulb, color: "#8B1A1A", bg: "#FDF2F2", border: "#F5D0CC" },
  revenue: { icon: TrendingUp, color: "#D97706", bg: "#FFFBEB", border: "#FDE68A" },
  ai: { icon: Bot, color: "#059669", bg: "#ECFDF5", border: "#A7F3D0" },
  data: { icon: Database, color: "#475569", bg: "#F8FAFC", border: "#E2E8F0" },
  report: { icon: FileText, color: "#8B1A1A", bg: "#ECFEFF", border: "#A5F3FC" },
};

const FILTERS = ["All", "Risk", "Opportunity", "Revenue", "AI", "Data"];

function timeAgo(iso) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export default function NotificationsPage() {
  const router = useRouter();
  const { selected, hasMLData, mlAnalytics, businesses } = useBusiness();
  const [readIds, setReadIds] = useState(() => new Set());
  const [filter, setFilter] = useState("All");
  const [imports, setImports] = useState([]);

  // Latest import history for the selected business
  useEffect(() => {
    if (!selected?.id) { setImports([]); return; }
    API.get(`/businesses/${selected.id}/imports`)
      .then((res) => setImports(res.data?.imports || []))
      .catch(() => setImports([]));
  }, [selected?.id]);

  // Build notifications strictly from real ML outputs + real import history
  const notifs = useMemo(() => {
    const list = [];
    let n = 0;
    const push = (type, title, body, iso) =>
      list.push({ id: `n${n++}`, type, title, body, time: timeAgo(iso), iso });

    const results = mlAnalytics?.mlResults || {};
    const ins = results.insights || {};
    const analyzedAt = mlAnalytics?.processedAt || results.processed_at || null;

    (ins.risks || []).slice(0, 4).forEach((r) =>
      push("risk", r.title || "Risk detected",
        r.detail || r.body || r.message || "", analyzedAt));

    (ins.opportunities || []).slice(0, 3).forEach((o) =>
      push("opportunity", o.title || "Opportunity detected",
        o.detail || o.body || o.message || "", analyzedAt));

    (results.alerts || []).slice(0, 4).forEach((a) => {
      const t = (a.type || a.severity || "").toLowerCase();
      const type = t.includes("anomal") || t.includes("risk") ? "risk"
        : t.includes("revenue") || t.includes("sale") ? "revenue" : "ai";
      push(type, a.title || "ML Alert", a.body || a.message || "", analyzedAt);
    });

    // Forecast confidence as an AI insight
    const fc = ins.demand_forecast;
    if (fc?.evaluation?.confidence) {
      push("ai", "Forecast updated",
        `Demand forecast confidence: ${fc.evaluation.confidence} (MAPE ${fc.evaluation.mape_pct}%). Based on ${fc.evaluation.fitted_points} periods of your accumulated history.`,
        analyzedAt);
    }

    // Real import history
    imports.slice(0, 4).forEach((im) => {
      if (im.status !== "completed") return;
      push("data", `Data import completed — ${im.fileName || "file"}`,
        `${im.newRows ?? 0} new · ${im.updatedRows ?? 0} updated · ${im.duplicateRows ?? 0} duplicates${im.dateRangeStart ? ` · ${im.dateRangeStart} → ${im.dateRangeEnd}` : ""}`,
        im.createdAt);
    });

    // Business created events (only if nothing else — they're real but old)
    if (list.length === 0) {
      (businesses || []).slice(0, 5).forEach((b) =>
        push("report", `Business added — ${b.businessName || b.name}`,
          b.uploadedFile ? "Sales data uploaded — run ML analytics to generate insights." : "Add a CSV/Excel sales file to start generating insights.",
          b.createdAt));
    }

    return list.sort((a, b) => new Date(b.iso || 0) - new Date(a.iso || 0));
  }, [mlAnalytics, imports, businesses]);

  const unread = notifs.filter((n) => !readIds.has(n.id)).length;
  const filtered = filter === "All" ? notifs : notifs.filter((n) => n.type === filter.toLowerCase());
  const bizName = selected?.businessName || selected?.name || "your business";

  return (
    <div className="q-page-shell" style={{ maxWidth: 800 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <h1 className="q-page-title">Notifications</h1>
            {unread > 0 && <span className="q-badge q-badge-danger">{unread} new</span>}
          </div>
          <p className="q-page-subtitle">Alerts and insights generated from {bizName}&apos;s real data</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {unread > 0 && (
            <button onClick={() => setReadIds(new Set(notifs.map((n) => n.id)))} className="q-btn q-btn-outline q-btn-sm" style={{ gap: 5 }}>
              <Check size={14} /> Mark all read
            </button>
          )}
          <button onClick={() => router.push("/settings")} className="q-btn q-btn-ghost q-btn-sm" style={{ gap: 5 }}>
            <Settings size={14} /> Preferences
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`q-btn q-btn-sm ${filter === f ? "q-btn-blue" : "q-btn-outline"}`}>{f}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="q-card" style={{ padding: "48px 24px", textAlign: "center" }}>
          <Bell size={32} style={{ color: "var(--q-text-4)", marginBottom: 12 }} />
          <div style={{ fontWeight: 600, color: "var(--q-text-2)", marginBottom: 6 }}>No notifications yet</div>
          <p style={{ fontSize: "0.875rem", color: "var(--q-text-4)", maxWidth: 380, margin: "0 auto" }}>
            {hasMLData
              ? "No active risks, opportunities or alerts in the latest analysis."
              : "Upload sales data for this business — risks, opportunities and import events will appear here."}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filtered.map((notif) => {
            const style = TYPE_STYLE[notif.type] || TYPE_STYLE.ai;
            const Icon = style.icon;
            const read = readIds.has(notif.id);
            return (
              <div
                key={notif.id}
                style={{
                  padding: "16px 20px", borderRadius: 12, border: `1px solid ${read ? "var(--q-border)" : style.border}`,
                  background: read ? "var(--q-surface)" : style.bg, cursor: "pointer", transition: "all 0.2s",
                  display: "flex", gap: 14, alignItems: "flex-start", position: "relative",
                }}
                onClick={() => setReadIds((prev) => new Set(prev).add(notif.id))}
              >
                {!read && <div style={{ position: "absolute", top: 18, right: 18, width: 8, height: 8, borderRadius: "50%", background: "#DC2626" }} />}
                <div style={{ width: 36, height: 36, borderRadius: 8, background: style.color + (read ? "15" : "25"), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon size={17} style={{ color: style.color }} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: read ? 500 : 700, fontSize: "0.9375rem", color: "var(--q-text-1)", marginBottom: 5 }}>{notif.title}</div>
                  <p style={{ fontSize: "0.875rem", color: "var(--q-text-3)", lineHeight: 1.6, marginBottom: 6 }}>{notif.body}</p>
                  <span style={{ fontSize: "0.75rem", color: "var(--q-text-4)" }}>{notif.time}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
