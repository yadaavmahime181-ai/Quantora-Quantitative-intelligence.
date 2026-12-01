"use client";
/**
 * Floating AI analyst available on every page. It uses the same grounded
 * chat endpoint as /ai-doctor and shares its conversation (sessionStorage),
 * so a question asked here continues on the full analyst page.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Send, X, Maximize2, RotateCcw, Sparkles } from "lucide-react";
import API from "@/config/api";
import { useBusiness } from "@/context/BusinessContext";
import { KindTag } from "@/components/q/ui";
import Markdown from "@/components/q/Markdown";

const STARTERS = [
  "How is my business doing overall?",
  "What is my biggest business risk?",
  "Which product generates the highest profit?",
  "Where can I reduce expenses?",
  "What are my predicted sales for next month?",
  "How can I increase my sales?",
];

const load = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || "[]"); } catch { return []; } };

export default function ChatWidget() {
  const pathname = usePathname();
  const router = useRouter();
  const { selected, hasMLData, isDemo } = useBusiness();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  const key = selected?.id ? `q_chat_${selected.id}` : null;

  // Load the shared conversation whenever the panel opens or the business changes
  useEffect(() => { if (open && key) setMsgs(load(key)); }, [open, key]);
  useEffect(() => {
    if (!open || !key) return;
    try { sessionStorage.setItem(key, JSON.stringify(msgs.slice(-40))); } catch { /* storage unavailable */ }
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs, open, key]);
  useEffect(() => {
    const onKey = (ev) => { if (ev.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (pathname?.startsWith("/ai-doctor") || isDemo) return null;

  const ask = async (q) => {
    const question = (q ?? input).trim();
    if (!question || busy || !selected?.id) return;
    setInput("");
    const history = msgs.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: "user", content: question }]);
    setBusy(true);
    try {
      const r = await API.post(`/businesses/${selected.id}/chat`, { message: question, history }, { timeout: 90000 });
      setMsgs((m) => [...m, { role: "assistant", content: r.data.answer, kind: r.data.kind, mode: r.data.mode, suggestions: r.data.suggestions }]);
    } catch (err) {
      setMsgs((m) => [...m, { role: "assistant", content: err.response?.data?.message || "Sorry — I couldn't answer that right now. Please try again.", kind: "info", error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const last = msgs[msgs.length - 1];
  const suggestions = last?.role === "assistant" && last.suggestions?.length ? last.suggestions.slice(0, 3) : STARTERS.slice(0, msgs.length ? 3 : 6);

  return (
    <>
      {!open && (
        <button className="q-chat-fab" onClick={() => setOpen(true)} aria-label="Ask Quantora AI">
          <Bot size={20} /> <span className="q-hide-mobile">Ask Quantora AI</span>
        </button>
      )}
      {open && (
        <div className="q-chat-panel" role="dialog" aria-label="Quantora AI analyst">
          <div className="q-chat-panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <span style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,255,255,0.15)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Bot size={16} /></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>Quantora AI analyst</div>
                <div style={{ fontSize: "0.72rem", opacity: 0.8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{selected?.businessName ? `${selected.businessName} · answers from your data` : "Select a business"}</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 2 }}>
              {msgs.length > 0 && <button className="q-chat-icon-btn" onClick={() => setMsgs([])} aria-label="New conversation" title="New conversation"><RotateCcw size={15} /></button>}
              <button className="q-chat-icon-btn" onClick={() => router.push("/ai-doctor")} aria-label="Open full analyst" title="Open full analyst"><Maximize2 size={15} /></button>
              <button className="q-chat-icon-btn" onClick={() => setOpen(false)} aria-label="Close"><X size={16} /></button>
            </div>
          </div>

          <div className="q-chat-panel-body" aria-live="polite">
            {!selected?.id ? (
              <p style={{ fontSize: "0.85rem", color: "var(--q-text-3)", textAlign: "center", padding: 20 }}>Add or select a business to ask questions about its data.</p>
            ) : (
              <>
                {!hasMLData && <div className="q-alert q-alert-warning" style={{ fontSize: "0.8rem", marginBottom: 10 }}>No analysed data yet — upload a sales file on <b>Data Analytics</b> and I can answer from it.</div>}
                {msgs.length === 0 && (
                  <div style={{ textAlign: "center", padding: "14px 6px 6px" }}>
                    <Sparkles size={22} color="var(--q-accent)" />
                    <p style={{ fontSize: "0.84rem", color: "var(--q-text-3)", marginTop: 6 }}>Ask about sales, profit, products, costs, customers, inventory, risks or forecasts.</p>
                  </div>
                )}
                {msgs.map((m, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", marginBottom: 10 }}>
                    <div className={`q-chat-bubble ${m.role === "user" ? "q-chat-user" : "q-chat-ai"}`} style={{ maxWidth: "88%", fontSize: "0.84rem", lineHeight: 1.55, padding: "8px 12px" }}>
                      {m.role === "user" ? m.content : <Markdown text={m.content} />}
                      {m.role === "assistant" && !m.error && <div style={{ marginTop: 4 }}><KindTag kind={m.kind} /></div>}
                    </div>
                  </div>
                ))}
                {busy && <div style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--q-text-3)", fontSize: "0.8rem" }}><span className="q-spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Analysing your data…</div>}
                <div ref={endRef} />
              </>
            )}
          </div>

          {selected?.id && (
            <div style={{ borderTop: "1px solid var(--q-border)", padding: 10 }}>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                {suggestions.map((s) => <button key={s} className="q-btn q-btn-outline q-btn-sm" style={{ fontSize: "0.72rem", padding: "3px 8px" }} disabled={busy} onClick={() => ask(s)}>{s}</button>)}
              </div>
              <form onSubmit={(ev) => { ev.preventDefault(); ask(); }} style={{ display: "flex", gap: 6 }}>
                <input className="q-input" value={input} onChange={(ev) => setInput(ev.target.value)} placeholder="Ask about your business…" maxLength={2000} aria-label="Ask Quantora AI" disabled={busy} autoFocus />
                <button className="q-btn q-btn-primary" type="submit" disabled={busy || !input.trim()} aria-label="Send question"><Send size={14} /></button>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
}
