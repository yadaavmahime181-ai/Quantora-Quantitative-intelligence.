"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import API from "@/config/api";
import { useBusiness } from "@/context/BusinessContext";
import {
  User, Mail, Phone, Building2, Globe, Edit3, Lock, Shield,
  Camera, Star, CreditCard, Calendar, CheckCircle, TrendingUp,
  Loader2, CheckCircle2, AlertCircle,
} from "lucide-react";

const EMPTY_FORM = {
  name: "", email: "", phone: "", company: "", website: "", bio: "", timezone: "",
};

export default function ProfilePage() {
  const router = useRouter();
  const { businesses } = useBusiness();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [user, setUser] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await API.get("/auth/me");
      const u = res.data?.user || {};
      setUser(u);
      setForm({
        name: u.name || "",
        email: u.email || "",
        phone: u.phone || "",
        company: u.company || "",
        website: u.website || "",
        bio: u.bio || "",
        timezone: u.timezone || "",
      });
    } catch {
      setMsg({ ok: false, text: "Could not load your profile. Please log in again." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const initials = (form.name || user?.email || "?")
    .split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
    : null;
  const daysActive = user?.createdAt
    ? Math.max(1, Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000) + 1)
    : null;

  // Real activity derived from the user's actual businesses
  const activity = (businesses || [])
    .map((b) => ({
      action: `Business "${b.businessName || b.name}" ${b.uploadedFile ? "has uploaded data" : "created"}`,
      time: b.createdAt ? new Date(b.createdAt).toLocaleDateString() : "",
      icon: "🏢",
    }))
    .slice(0, 5);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await API.put("/users/profile", {
        name: form.name,
        phone: form.phone,
        company: form.company,
        website: form.website,
        bio: form.bio,
        timezone: form.timezone,
      });
      setMsg({ ok: true, text: "Profile updated." });
      setEditing(false);
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.message || "Could not save profile." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="q-page-shell" style={{ display: "flex", justifyContent: "center", paddingTop: 80 }}>
        <Loader2 size={28} className="q-spin" style={{ color: "var(--q-text-4)" }} />
      </div>
    );
  }

  const plan = user?.subscriptionType || "Free";

  return (
    <div className="q-page-shell">
      <div className="q-page-header">
        <h1 className="q-page-title">My Profile</h1>
        <p className="q-page-subtitle">Manage your personal information and account preferences</p>
      </div>

      {msg && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 10, marginBottom: 18,
          background: msg.ok ? "#ECFDF5" : "#FEF2F2", border: `1px solid ${msg.ok ? "#A7F3D0" : "#FCA5A5"}`,
          color: msg.ok ? "#065F46" : "#991B1B", fontSize: "0.85rem",
        }}>
          {msg.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />} {msg.text}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 24 }}>
        {/* ── Left: Avatar + Plan + Activity ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Avatar Card */}
          <div className="q-card" style={{ padding: 28, textAlign: "center" }}>
            <div style={{ position: "relative", display: "inline-block", marginBottom: 18 }}>
              <div className="q-avatar" style={{ width: 88, height: 88, fontSize: "2rem", margin: "0 auto", background: "linear-gradient(135deg, #8B1A1A, #C0392B)" }}>
                {initials}
              </div>
            </div>
            <h2 style={{ fontWeight: 700, fontSize: "1.125rem", marginBottom: 4 }}>{user?.name || "—"}</h2>
            <p style={{ fontSize: "0.875rem", color: "var(--q-text-3)", marginBottom: 6 }}>{user?.email}</p>
            <p style={{ fontSize: "0.8125rem", color: "var(--q-text-4)", marginBottom: 18 }}>
              {user?.role === "admin" ? "Administrator" : "Business Owner"}
            </p>

            <div style={{ display: "flex", justifyContent: "center", gap: 16, marginBottom: 20 }}>
              {[
                { n: String(businesses?.length ?? 0), l: "Businesses" },
                { n: String((businesses || []).filter((b) => b.uploadedFile).length), l: "With Data" },
                { n: user?.isVerified ? "Yes" : "No", l: "Verified" },
              ].map(s => (
                <div key={s.l} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--q-text-1)" }}>{s.n}</div>
                  <div style={{ fontSize: "0.72rem", color: "var(--q-text-4)" }}>{s.l}</div>
                </div>
              ))}
            </div>

            <button
              onClick={() => setEditing(!editing)}
              className={`q-btn q-btn-sm ${editing ? "q-btn-outline" : "q-btn-primary"}`}
              style={{ width: "100%", gap: 6 }}
            >
              <Edit3 size={14} /> {editing ? "Cancel Edit" : "Edit Profile"}
            </button>
          </div>

          {/* Subscription Card */}
          <div className="q-card" style={{ padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#FDF2F2", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <CreditCard size={16} color="#8B1A1A" />
              </div>
              <h3 style={{ fontWeight: 700, fontSize: "0.9375rem" }}>Subscription</h3>
            </div>

            <div style={{ padding: "14px 16px", background: "linear-gradient(135deg, #8B1A1A, #8B1A1A)", borderRadius: 10, color: "#fff", marginBottom: 14 }}>
              <div style={{ fontSize: "0.75rem", opacity: 0.8, marginBottom: 4 }}>Current Plan</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, marginBottom: 8 }}>{plan.toUpperCase()}</div>
              <div style={{ fontSize: "0.8125rem", opacity: 0.9 }}>
                {plan === "Free" ? "Free plan — upgrade for more businesses and reports" : `${plan} plan`}
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: "0.8125rem", color: "var(--q-text-3)" }}>Businesses</span>
                <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--q-text-1)" }}>
                  {businesses?.length ?? 0} created
                </span>
              </div>
            </div>

            <button className="q-btn q-btn-outline q-btn-sm" style={{ width: "100%", gap: 6, marginTop: 6 }} onClick={() => router.push("/upgrade")}>
              <TrendingUp size={13} /> Upgrade Plan
            </button>
          </div>

          {/* Recent Activity — real businesses */}
          <div className="q-card" style={{ padding: 22 }}>
            <h3 style={{ fontWeight: 700, fontSize: "0.9375rem", marginBottom: 16 }}>Your Businesses</h3>
            {activity.length === 0 ? (
              <p style={{ fontSize: "0.85rem", color: "var(--q-text-4)" }}>
                No businesses yet — <button onClick={() => router.push("/businesses/new")} style={{ background: "none", border: "none", color: "#8B1A1A", cursor: "pointer", fontWeight: 600, fontFamily: "inherit" }}>add one</button>.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {activity.map((a, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <span style={{ fontSize: "1rem", flexShrink: 0 }}>{a.icon}</span>
                    <div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--q-text-1)", fontWeight: 500 }}>{a.action}</div>
                      <div style={{ fontSize: "0.75rem", color: "var(--q-text-4)", marginTop: 2 }}>{a.time}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── Right: Profile Form ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Personal Info */}
          <div className="q-card" style={{ padding: 28 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
              <h3 style={{ fontWeight: 700, fontSize: "1rem" }}>Personal Information</h3>
              {editing ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="q-btn q-btn-outline q-btn-sm" onClick={() => { setEditing(false); load(); }} disabled={saving}>Cancel</button>
                  <button className="q-btn q-btn-primary q-btn-sm" onClick={save} style={{ gap: 5 }} disabled={saving}>
                    {saving ? <Loader2 size={13} className="q-spin" /> : <CheckCircle size={13} />} Save Changes
                  </button>
                </div>
              ) : (
                <button className="q-btn q-btn-ghost q-btn-sm" onClick={() => setEditing(true)} style={{ gap: 5 }}>
                  <Edit3 size={13} /> Edit
                </button>
              )}
            </div>

            <form onSubmit={save}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                {[
                  { label: "Full Name", key: "name", icon: User, type: "text", disabled: false },
                  { label: "Email", key: "email", icon: Mail, type: "email", disabled: true, hint: "Email cannot be changed here" },
                  { label: "Phone", key: "phone", icon: Phone, type: "tel", disabled: false },
                  { label: "Company", key: "company", icon: Building2, type: "text", disabled: false },
                  { label: "Website", key: "website", icon: Globe, type: "url", disabled: false },
                  { label: "Timezone", key: "timezone", icon: Star, type: "text", disabled: false },
                ].map(({ label, key, icon: Icon, type, disabled, hint }) => (
                  <div key={key} className="q-form-group">
                    <label className="q-label">
                      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Icon size={13} style={{ color: "var(--q-text-4)" }} /> {label}
                      </span>
                    </label>
                    {editing && !disabled ? (
                      <input
                        type={type}
                        className="q-input"
                        value={form[key]}
                        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                        placeholder={`Enter ${label.toLowerCase()}`}
                      />
                    ) : (
                      <div style={{ fontSize: "0.9375rem", color: "var(--q-text-1)", fontWeight: 500, padding: "9px 0", borderBottom: "1px solid var(--q-border-subtle)" }}>
                        {form[key] || <span style={{ color: "var(--q-text-4)", fontWeight: 400 }}>Not set</span>}
                        {hint && <span style={{ display: "block", fontSize: "0.72rem", color: "var(--q-text-4)", fontWeight: 400, marginTop: 2 }}>{hint}</span>}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Bio */}
              <div className="q-form-group" style={{ marginTop: 20 }}>
                <label className="q-label">Bio</label>
                {editing ? (
                  <textarea
                    className="q-input"
                    rows={3}
                    value={form.bio}
                    onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                    placeholder="Tell us about yourself"
                    style={{ resize: "vertical" }}
                  />
                ) : (
                  <p style={{ fontSize: "0.9375rem", color: form.bio ? "var(--q-text-2)" : "var(--q-text-4)", lineHeight: 1.7 }}>
                    {form.bio || "No bio added yet."}
                  </p>
                )}
              </div>

              {/* Member Since */}
              <div style={{ marginTop: 24, padding: "14px 16px", background: "var(--q-surface-2)", borderRadius: 10, display: "flex", gap: 12, alignItems: "center" }}>
                <Calendar size={16} color="var(--q-text-4)" />
                <span style={{ fontSize: "0.875rem", color: "var(--q-text-3)" }}>
                  {memberSince
                    ? <>Member since <strong style={{ color: "var(--q-text-1)" }}>{memberSince}</strong>{daysActive ? ` · ${daysActive} day${daysActive === 1 ? "" : "s"} active` : ""}</>
                    : "Member since —"}
                </span>
              </div>
            </form>
          </div>

          {/* Security Card */}
          <div className="q-card" style={{ padding: 28 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22 }}>
              <div style={{ width: 34, height: 34, borderRadius: 8, background: "#ECFDF5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Shield size={16} color="#059669" />
              </div>
              <h3 style={{ fontWeight: 700, fontSize: "1rem" }}>Security</h3>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {[
                { label: "Password", value: "Change your account password", icon: Lock, action: "Change Password" },
                { label: "Account Status", value: user?.isVerified ? "Email verified" : "Email not verified", icon: CheckCircle, action: "Verify Email" },
              ].map(sec => (
                <div key={sec.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", background: "var(--q-surface-2)", borderRadius: 10 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <sec.icon size={15} style={{ color: "var(--q-text-3)", flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--q-text-1)" }}>{sec.label}</div>
                      <div style={{ fontSize: "0.8125rem", color: "var(--q-text-4)", marginTop: 2 }}>{sec.value}</div>
                    </div>
                  </div>
                  <button className="q-btn q-btn-outline q-btn-sm" onClick={() => router.push("/settings")}>
                    {sec.action}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
