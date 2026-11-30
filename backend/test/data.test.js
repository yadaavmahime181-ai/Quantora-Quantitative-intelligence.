import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeRows, assignDedupeKeys } from "../services/businessData.service.js";
import { validateIdeaInput } from "../controllers/idea.controller.js";

test("dates normalise without timezone shifts", () => {
  const { records } = normalizeRows([
    { Date: "2026-01-01", Sales: "1" }, { Date: "31/01/2026", Sales: "1" }, { Date: "01/31/2026", Sales: "1" }, { Date: 46023, Sales: "1" },
  ]);
  assert.deepEqual(records.map((r) => r.orderDate), ["2026-01-01", "2026-01-31", "2026-01-31", "2026-01-01"]);
});

test("growth-template headers and unit cost map correctly", () => {
  const { records, mapping } = normalizeRows([{
    "Transaction Date": "2026-02-01", "Revenue / Sale Amount": "₹1,200", "Quantity Sold": "3", "Unit Cost": "250",
    "Marketing Channel": "Google Ads", "Marketing Spend": "40", "Region / Location": "North",
  }]);
  const r = records[0];
  assert.equal(r.sales, 1200);
  assert.equal(r.cost, 750);
  assert.equal(r.marketingChannel, "Google Ads");
  assert.equal(r.city, "North");
  assert.equal(mapping["Revenue / Sale Amount"], "sales");
});

test("dedupe keys are stable for identical rows and per-line for orders", () => {
  const rows = assignDedupeKeys([
    { orderId: "A1", productName: "X" }, { orderId: "A1", productName: "X" }, { orderDate: "2026-01-01", sales: 5 },
  ]);
  assert.equal(rows[0].dedupeKey, "A1|X|0");
  assert.equal(rows[1].dedupeKey, "A1|X|1");
  const again = assignDedupeKeys([{ orderDate: "2026-01-01", sales: 5 }]);
  assert.equal(rows[2].dedupeKey, again[0].dedupeKey);
});

test("idea validation catches missing and invalid inputs", () => {
  assert.ok(validateIdeaInput({}).length >= 3);
  assert.deepEqual(validateIdeaInput({ business_name: "Cafe One", business_type: "cafe", avg_price: 200, avg_unit_cost: 80 }), []);
  assert.ok(validateIdeaInput({ business_name: "Cafe", business_type: "cafe", avg_price: 100, avg_unit_cost: 120 }).some((e) => /lower/.test(e)));
  assert.ok(validateIdeaInput({ business_name: "Cafe", business_type: "cafe", products: [{ name: "Tea", price: 0 }] }).some((e) => /price/.test(e)));
});
