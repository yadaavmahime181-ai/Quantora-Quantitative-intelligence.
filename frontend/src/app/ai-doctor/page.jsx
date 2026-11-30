"use client";
/**
 * AI Business Analyst — chat grounded on the selected business's analysis.
 * Answers come from the Quantora engine output (and are optionally phrased by
 * Claude/Groq when an API key is configured on the server). Each answer is
 * tagged as data, prediction or estimate.
 */
import { Fragment, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Send, User, Sparkles, RotateCcw, Database } from "lucide-react";
import API from "@/config/api";
import { useBusiness } from "@/context/BusinessContext";
import { PageHeader, Card, KindTag, Empty } from "@/components/q/ui";

const STARTERS = [
  "How is my business doing overall?",
  "Why are my sales declining?",
  "Which product generates the highest profit?",
  "What is my biggest business risk?",
  "Where can I reduce expenses?",
  "What are my predicted sales for next month?",
  "How can I optimize my inventory?",
  "Which category should I focus on?",
  "What is the best strategy to increase my ROI?",
  "Which customers are at risk?",
];

/** Minimal, safe markdown: **bold**, *italic*, "- " bullets, line breaks. No HTML injection. */
function Markdown({ text }) {
  const inline = (s, k) => s.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <em key={`${k}-${i}`}>{part.slice(1, -1)}</em>
        : <Fragment key={`${k}-${i}`}>{part}</Fragment>);
  const blocks = [];
  let list = [];
  String(text || "").split("\n").forEach((line, i) => {
    const m = line.match(/^\s*(?:[-•]|\d+\.)\s+(.*)$/);
    if (m) { list.push(<li key={i}>{inline(m[1], i)}</li>); return; }
    if (list.length) { blocks.push(<ul key={`u${i}`}>{list}</ul>); list = []; }
    if (line.trim()) blocks.push(<p key={i}>{inline(line, i)}</p>);
  });
  if (list.length) blocks.push(<ul key="u-end">{list}</ul>);
  return <div className="q-md">{blocks}</div>;
}

export default function AIAnalystPage() {
  const router = useRouter();
  const { selected, hasMLData } = useBusiness();
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null);
  const endRef = useRef(null);
  const storeKey = selected?.id ? `q_chat_${selected.id}` : null;

  useEffect(() => { API.get("/assistant/status").then((r) => setMode(r.data)).catch(() => { }); }, []);
  useEffect(() => {
    if (!storeKey) return;
    try { setMsgs(JSON.parse(sessionStorage.getItem(storeKey) || "[]")); } catch { setMsgs([]); }
  }, [storeKey]);
  useEffect(() => {
    if (storeKey) { try { sessionStorage.setItem(storeKey, JSON.stringify(msgs.slice(-40))); } catch { /* storage unavailable */ } }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, storeKey]);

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

  if (!selected) {
    return <div className="q-page-shell"><PageHeader icon={Bot} title="AI Business Analyst" /><Empty icon={Bot} title="Select or add a business" desc="The analyst answers questions about a specific business's data." action={<button className="q-btn q-btn-primary q-btn-sm" onClick={() => router.push("/businesses/new")}>Add business</button>} /></div>;
  }

  const last = msgs[msgs.length - 1];
  const suggestions = last?.role === "assistant" && last.suggestions?.length ? last.suggestions : STARTERS.slice(0, msgs.length ? 4 : 10);

  return (
    <div className="q-page-shell" style={{ maxWidth: 980 }}>
      <PageHeader icon={Bot} title="AI Business Analyst" subtitle={`${selected.businessName} · answers come from your analysed data, never invented`}
        actions={msgs.length > 0 && <button className="q-btn q-btn-outline q-btn-sm" onClick={() => setMsgs([])}><RotateCcw size={14} /> New conversation</button>} />
      {mode && <div style={{ fontSize: "0.78rem", color: "var(--q-text-3)", display: "flex", gap: 6, alignItems: "center", marginTop: -14, marginBottom: 14 }}><Database size={13} />{mode.description}</div>}
      {!hasMLData && (
        <div className="q-alert q-alert-warning" style={{ marginBottom: 14, fontSize: "0.86rem" }}>
          No analysed data for this business yet. <button className="q-btn q-btn-sm q-btn-outline" style={{ marginLeft: 8 }} onClick={() => router.push("/analytics/ml")}>Upload data</button>
        </div>
      )}
      <Card pad={0} style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 240px)", minHeight: 420 }}>
        <div style={{ flex: 1, overflowY: "auto", padding: 20 }} aria-live="polite">
          {msgs.length === 0 && (
            <div style={{ textAlign: "center", padding: "30px 10px" }}>
              <Sparkles size={30} color="var(--q-accent)" style={{ marginBottom: 10 }} />
              <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>Ask anything about your business</h2>
              <p style={{ color: "var(--q-text-3)", fontSize: "0.88rem", maxWidth: 520, margin: "6px auto 0" }}>Sales trends, profit, products, costs, customers, inventory, risks or forecasts. You can also ask about a specific product, category or region by name.</p>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} style={{ display: "flex", gap: 10, marginBottom: 16, flexDirection: m.role === "user" ? "row-reverse" : "row" }}>
              <div style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: m.role === "user" ? "var(--q-blue)" : "var(--q-accent-subtle)" }}>
                {m.role === "user" ? <User size={15} color="#fff" /> : <Bot size={15} color="var(--q-accent)" />}
              </div>
              <div className={`q-chat-bubble ${m.role === "user" ? "q-chat-user" : "q-chat-ai"}`} style={{ maxWidth: "80%", fontSize: "0.88rem", lineHeight: 1.6, padding: "10px 14px" }}>
                {m.role === "user" ? m.content : <Markdown text={m.content} />}
                {m.role === "assistant" && !m.error && <div style={{ marginTop: 6, display: "flex", gap: 6, alignItems: "center" }}><KindTag kind={m.kind} />{m.mode && m.mode !== "grounded" && <span style={{ fontSize: "0.68rem", color: "var(--q-text-4)" }}>phrased by {m.mode}</span>}</div>}
              </div>
            </div>
          ))}
          {busy && <div style={{ display: "flex", gap: 10, alignItems: "center", color: "var(--q-text-3)", fontSize: "0.85rem" }}><span className="q-spinner" style={{ width: 16, height: 16, borderWidth: 2 }} /> Analysing your data…</div>}
          <div ref={endRef} />
        </div>
        <div style={{ borderTop: "1px solid var(--q-border)", padding: 12 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            {suggestions.map((s) => <button key={s} className="q-btn q-btn-outline q-btn-sm" style={{ fontSize: "0.76rem", padding: "4px 10px" }} disabled={busy} onClick={() => ask(s)}>{s}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(); }} style={{ display: "flex", gap: 8 }}>
            <input className="q-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask a question about your business…" maxLength={2000} aria-label="Your question" disabled={busy} />
            <button className="q-btn q-btn-primary" type="submit" disabled={busy || !input.trim()} aria-label="Send"><Send size={15} /></button>
          </form>
        </div>
      </Card>
    </div>
  );
}
