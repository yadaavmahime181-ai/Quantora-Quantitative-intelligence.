import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { normalizeUpload, decodeText } from "../services/uploadNormalize.js";
import { parseUploadRows, normalizeRows, detectMonthFirst } from "../services/businessData.service.js";

const fixture = new URL("./fixtures/zipped-sales.csv", import.meta.url).pathname;

test("a ZIP renamed to .csv is unzipped and Windows-1252 text is converted", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "q-up-"));
  const copy = path.join(dir, "upload.csv");
  fs.copyFileSync(fixture, copy);
  const f = normalizeUpload(copy, "Sample - Superstore.csv");
  assert.equal(f.ext, ".csv");
  assert.match(f.notes.join(" "), /Unzipped "sales.csv"/);
  assert.match(f.notes.join(" "), /windows-1252/);
  const { records } = normalizeRows(await parseUploadRows(f.path));
  assert.equal(records.length, 3);
  assert.equal(records[0].productName, "Café Chair – Black");
  // US dates detected from 12/25/2016 → month-first for the whole column
  assert.deepEqual(records.map((r) => r.orderDate), ["2016-11-08", "2016-06-12", "2016-12-25"]);
  assert.equal(records.reduce((a, r) => a + r.sales, 0), 310.5);
});

test("date order detection", () => {
  assert.equal(detectMonthFirst(["11/8/2016", "12/25/2016"]), true);
  assert.equal(detectMonthFirst(["25/12/2016", "8/11/2016"]), false);
  assert.equal(detectMonthFirst(["1/2/2016", "3/4/2016"]), false); // ambiguous → day-first default
});

test("UTF-8 text and BOM are handled", () => {
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("a,b\n₹,é", "utf8")]);
  assert.deepEqual(decodeText(bom), { text: "a,b\n₹,é", encoding: "utf-8" });
});

test("semicolon-separated CSV is parsed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "q-up-"));
  const p = path.join(dir, "semi.csv");
  fs.writeFileSync(p, "Date;Product;Sales\n2024-01-05;Tea;12.5\n");
  const { records } = normalizeRows(await parseUploadRows(p));
  assert.equal(records[0].sales, 12.5);
  assert.equal(records[0].orderDate, "2024-01-05");
});
