"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Bell, Search, ChevronDown, Building2, Plus, Check, Menu } from "lucide-react";
import { useSelector } from "react-redux";
import API from "@/config/api";

const BREADCRUMBS = {
  "/dashboard": ["Dashboard"],
  "/growth": ["Modules", "Growth & Optimization"],
  "/analytics/ml": ["Modules", "Data Analytics & Visualization"],
  "/ideas": ["Modules", "New Business Analysis", "Saved projects"],
  "/businesses": ["Business", "Businesses"],
  "/idea-flow": ["Modules", "New Business Analysis"],
  "/analytics": ["Intelligence", "Analytics"],
  "/analytics/revenue": ["Intelligence", "Analytics", "Revenue"],
  "/analytics/customers": ["Intelligence", "Analytics", "Customers"],
  "/ai-doctor": ["AI Business Analyst"],
  "/actions": ["Intelligence", "Next Best Actions"],
  "/predictions": ["Intelligence", "Predictions"],
  "/risks": ["Intelligence", "Risk Radar"],
  "/opportunities": ["Intelligence", "Opportunity Radar"],
  "/simulator": ["Intelligence", "Decision Simulator"],
  "/customers": ["Customers", "Customers"],
  "/products": ["Customers", "Products"],
  "/goals": ["Strategy", "Goals"],
  "/market": ["Strategy", "Market Intelligence"],
  "/investor-readiness": ["Strategy", "Investor Readiness"],
  "/reports": ["Reporting", "Reports"],
  "/notifications": ["Notifications"],
  "/profile": ["Profile"],
  "/settings": ["Settings"],
};

const SEARCH_ITEMS = [
  { label: "Dashboard", icon: "🏠", path: "/dashboard", keywords: "home overview" },
  { label: "New Business Analysis", icon: "💡", path: "/idea-flow", keywords: "idea startup feasibility market location competitor break even roi" },
  { label: "Saved Business Ideas", icon: "🗂️", path: "/ideas", keywords: "projects reports feasibility" },
  { label: "Reports", icon: "📄", path: "/reports", keywords: "pdf print download business report risk customer" },
  { label: "Goals", icon: "🎯", path: "/goals", keywords: "targets progress" },
  { label: "Business check-up", icon: "🩺", path: "/growth", keywords: "modules cash flow retention operational efficiency" },
  { label: "Customers", icon: "👥", path: "/customers", keywords: "rfm segments churn" },
  { label: "Products", icon: "📦", path: "/products", keywords: "items menu inventory" },
  { label: "Market Intelligence", icon: "🌍", path: "/market", keywords: "competitors nearby location" },
  { label: "Growth & Optimization", icon: "📈", path: "/growth", keywords: "health score risk inventory expenses action plan forecast" },
  { label: "Data Analytics & Visualization", icon: "📊", path: "/analytics/ml", keywords: "upload dataset csv excel charts data quality kpi" },
  { label: "AI Business Analyst", icon: "🤖", path: "/ai-doctor", keywords: "chat ask question assistant doctor" },
  { label: "Sales Analytics", icon: "🧾", path: "/analytics", keywords: "sales revenue" },
  { label: "Risk Radar", icon: "⚠️", path: "/risks", keywords: "risk" },
  { label: "Predictions", icon: "🔮", path: "/predictions", keywords: "forecast" },
  { label: "Decision Simulator", icon: "🔀", path: "/simulator", keywords: "what if scenario price" },
  { label: "Businesses", icon: "🏢", path: "/businesses", keywords: "company switch" },
  { label: "Profile", icon: "👤", path: "/profile", keywords: "account" },
  { label: "Settings", icon: "⚙️", path: "/settings", keywords: "preferences" },
];

export default function TopBar({ onMenu }) {
  const router = useRouter();
  const pathname = usePathname();
  const [showSearch, setShowSearch] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);

  const crumbs = BREADCRUMBS[pathname]
    || (pathname?.startsWith("/ideas/") ? ["Modules", "New Business Analysis", "Report"] : null)
    || (pathname?.startsWith("/reports/") ? ["Reporting", "Reports", "Report"] : null)
    || [(pathname?.replace("/", "") || "Dashboard").replace(/[-/]/g, " ").replace(/^\w/, (c) => c.toUpperCase())];

  // Real logged-in user — redux auth state first, /auth/me as fallback
  const authUser = useSelector((s) => s?.auth?.user);
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (authUser?.name || authUser?.email) return;
    let alive = true;
    API.get("/auth/me")
      .then((res) => { if (alive) setMe(res.data?.user || null); })
      .catch(() => { });
    return () => { alive = false; };
  }, [authUser?.name, authUser?.email]);

  const userName = authUser?.name || me?.name || "";
  const userEmail = authUser?.email || me?.email || "";
  const displayName = userName ? userName.split(/\s+/)[0] : (userEmail ? userEmail.split("@")[0] : "Account");
  const initials = ((userName || userEmail || "?").split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();

  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setShowSearch(true);
        setTimeout(() => searchRef.current?.focus(), 50);
      }
      if (e.key === "Escape") setShowSearch(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <header className="q-topbar">
      {/* Mobile menu */}
      <button className="q-menu-btn" onClick={onMenu} aria-label="Open menu"><Menu size={20} /></button>
      {/* Breadcrumb */}
      <nav style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1, overflow: "hidden" }}>
        {crumbs.map((c, i) => (
          <span key={i} className={i < crumbs.length - 1 ? "q-crumb-prefix" : undefined} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            {i > 0 && <span className="q-crumb-prefix" style={{ color: "var(--q-text-4)", fontSize: "0.875rem" }}>/</span>}
            <span style={{
              fontSize: "0.875rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              fontWeight: i === crumbs.length - 1 ? 600 : 400,
              color: i === crumbs.length - 1 ? "var(--q-text-1)" : "var(--q-text-4)",
            }}>{c}</span>
          </span>
        ))}
      </nav>

      {/* Right actions */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {/* Search trigger */}
        <button
          onClick={() => { setShowSearch(true); setTimeout(() => searchRef.current?.focus(), 50); }}
          style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "6px 12px", borderRadius: 8,
            border: "1px solid var(--q-border)", background: "var(--q-surface-2)",
            color: "var(--q-text-4)", cursor: "pointer", fontSize: "0.8125rem",
            fontFamily: "inherit",
          }}
        >
          <Search size={14} />
          <span className="q-hide-mobile">Search...</span>
          <span className="q-hide-mobile" style={{
            fontSize: "0.6875rem", fontWeight: 600, color: "var(--q-text-4)",
            background: "var(--q-surface-3)", padding: "1px 5px", borderRadius: 4,
          }}>⌘K</span>
        </button>

        {/* Notifications */}
        <button
          onClick={() => router.push("/notifications")}
          style={{
            position: "relative", width: 36, height: 36, borderRadius: 8,
            border: "1px solid var(--q-border)", background: "var(--q-surface)",
            display: "flex", alignItems: "center", justifyContent: "center",
            cursor: "pointer", color: "var(--q-text-3)",
          }}
        >
          <Bell size={17} />
          <span style={{
            position: "absolute", top: 4, right: 4,
            width: 8, height: 8, borderRadius: "50%",
            background: "#DC2626", border: "2px solid var(--q-surface)",
          }} />
        </button>

        {/* User menu */}
        <button
          onClick={() => router.push("/profile")}
          style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "4px 10px 4px 4px", borderRadius: 10,
            border: "1px solid var(--q-border)", background: "var(--q-surface)",
            cursor: "pointer", fontFamily: "inherit",
          }}
        >
          <div style={{
            width: 28, height: 28, borderRadius: 6,
            background: "linear-gradient(135deg,#8B1A1A,#C0392B)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "0.8125rem", fontWeight: 700, color: "#fff",
          }}
          >{initials}</div>
          <span className="q-hide-mobile" style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--q-text-1)" }}>{displayName}</span>
          <ChevronDown size={13} style={{ color: "var(--q-text-4)" }} />
        </button>
      </div>

      {/* Search Modal */}
      {showSearch && (
        <div
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000,
            display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 120,
          }}
          onClick={() => setShowSearch(false)}
        >
          <div
            style={{
              background: "var(--q-surface)", borderRadius: 16, width: 580, maxWidth: "90vw",
              boxShadow: "0 25px 50px rgba(0,0,0,0.25)", border: "1px solid var(--q-border)", overflow: "hidden",
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderBottom: "1px solid var(--q-border)" }}>
              <Search size={18} style={{ color: "var(--q-text-4)", flexShrink: 0 }} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const hit = SEARCH_ITEMS.find((it) => `${it.label} ${it.keywords}`.toLowerCase().includes(query.toLowerCase()));
                    if (hit) { router.push(hit.path); setShowSearch(false); setQuery(""); }
                  }
                }}
                aria-label="Search pages"
                placeholder="Search pages, features, actions..."
                style={{
                  flex: 1, border: "none", outline: "none", fontSize: "1rem",
                  color: "var(--q-text-1)", background: "transparent", fontFamily: "inherit",
                }}
              />
              <kbd style={{ fontSize: "0.75rem", color: "var(--q-text-4)", background: "var(--q-surface-2)", padding: "2px 6px", borderRadius: 4 }}>Esc</kbd>
            </div>
            <div style={{ padding: "8px 0", maxHeight: 360, overflowY: "auto" }}>
              {SEARCH_ITEMS.filter((it) => !query || `${it.label} ${it.keywords}`.toLowerCase().includes(query.toLowerCase())).map(item => (
                <button
                  key={item.path}
                  onClick={() => { router.push(item.path); setShowSearch(false); }}
                  style={{
                    width: "100%", display: "flex", alignItems: "center", gap: 12,
                    padding: "10px 18px", border: "none", background: "none",
                    cursor: "pointer", fontFamily: "inherit", textAlign: "left",
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = "var(--q-surface-2)"}
                  onMouseLeave={e => e.currentTarget.style.background = "none"}
                >
                  <span style={{ fontSize: "1rem" }}>{item.icon}</span>
                  <span style={{ fontSize: "0.9375rem", color: "var(--q-text-1)" }}>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
