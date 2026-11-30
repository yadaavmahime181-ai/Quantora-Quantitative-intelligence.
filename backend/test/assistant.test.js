import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { answerGrounded, buildContext, chat, money } from "../services/assistant.service.js";

const engine = JSON.parse(fs.readFileSync(new URL("./fixtures/engine-retail.json", import.meta.url)));

test("money formats Indian lakh/crore", () => {
  assert.equal(money(4981422), "₹49.81 L");
  assert.equal(money(-12000000), "-₹1.20 Cr");
  assert.equal(money(null), "—");
});

test("no data → explains how to get started", () => {
  const r = answerGrounded("why are sales down?", null);
  assert.equal(r.kind, "info");
  assert.match(r.answer, /Upload/);
});

test("highest-profit question cites the real top product", () => {
  const r = answerGrounded("Which product is generating the highest profit?", engine);
  const top = engine.products.most_profitable[0].name;
  assert.equal(r.kind, "actual");
  assert.ok(r.answer.includes(top), `answer should name ${top}`);
});

test("forecast answers are labelled as predictions", () => {
  const r = answerGrounded("What are my predicted sales for next month?", engine);
  assert.equal(r.kind, "prediction");
  assert.match(r.answer, /Prediction/);
});

test("named product lookup", () => {
  const name = engine.products.table[0].name;
  const r = answerGrounded(`tell me about ${name}`, engine);
  assert.ok(r.answer.startsWith(`**${name}**`));
});

test("every intent returns non-empty answers without throwing", () => {
  const qs = ["hi", "why are my sales declining", "biggest risk", "reduce expenses", "optimize inventory", "which category",
    "increase sales", "promote", "low margin", "roi", "customers", "marketing channel", "best region", "what should i do", "data quality", "random"];
  for (const q of qs) assert.ok(answerGrounded(q, engine).answer.length > 10, q);
});

test("context for LLM is compact and numeric-only from engine", () => {
  const ctx = buildContext(engine, { businessName: "Test" });
  assert.ok(JSON.stringify(ctx).length < 40000);
  assert.equal(ctx.summary.total_revenue, engine.summary.total_revenue);
});

test("chat falls back to grounded mode without API keys", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GROQ_API_KEY;
  const r = await chat({ question: "biggest risk?", engine, business: {} });
  assert.equal(r.mode, "grounded");
});
