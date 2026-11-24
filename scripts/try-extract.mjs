// scripts/try-extract.mjs
// Run with the dev server on:  node scripts/try-extract.mjs
// Sends every sample PDF to /api/extract and compares totals with the answer key.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DIR = "public/samples";
const key = JSON.parse(await readFile(path.join(DIR, "answer_key.json"), "utf8"));

const expectedTotal = {};
for (const s of key.samples) {
  const invoice = s.files.find((f) => f.endsWith("_Invoice.pdf"));
  expectedTotal[invoice] = s.invoiceTotals.grandTotal;
}

let failures = 0;
for (const name of (await readdir(DIR)).filter((f) => f.endsWith(".pdf")).sort()) {
  const form = new FormData();
  form.append("file", new Blob([await readFile(path.join(DIR, name))], { type: "application/pdf" }), name);

  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/extract`, { method: "POST", body: form });
  const text = await res.text();
let body;
try {
  body = JSON.parse(text);
} catch {
  failures++;
  console.log(`FAIL  ${name}  HTTP ${res.status}: server sent a web page, not JSON. Check the npm run dev terminal for the real error.`);
  continue;
}
  const secs = ((Date.now() - t0) / 1000).toFixed(1);

  if (!res.ok) {
    failures++;
    console.log(`FAIL  ${name}  (${secs}s)  ${body.error}  ${body.detail ?? ""}`);
    continue;
  }

  const d = body.doc;
  const want = expectedTotal[name];
  const totalOk = want === undefined || d.grandTotal === want;
  if (!totalOk) failures++;

  console.log(`${totalOk ? "OK  " : "FAIL"}  ${name}  (${secs}s, ${body.attempts} attempt)`);
  console.log(`      ${d.docType} ${d.docNumber} | supplier GSTIN ${d.supplierGstin} | buyer GSTIN ${d.buyerGstin}`);
  console.log(`      ${d.items.length} lines | taxable ${d.taxableValue} | CGST ${d.cgst} SGST ${d.sgst} IGST ${d.igst} | total ${d.grandTotal}` +
    (want !== undefined ? `  (expected ${want})` : ""));
  for (const it of d.items) console.log(`        ${it.lineNo}. ${it.description} | ${it.qty} ${it.unit} @ ${it.rate} = ${it.amount}`);
}

console.log(failures ? `\n${failures} problem(s). Check the lines marked FAIL.` : "\nAll documents extracted.");
process.exit(failures ? 1 : 0);
