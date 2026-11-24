// scripts/test-audit.mjs
// Run with the dev server on:  node scripts/test-audit.mjs
// Audits all 3 samples through /api/audit and compares with the answer key.

import { readFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DIR = "public/samples";
const key = JSON.parse(await readFile(path.join(DIR, "answer_key.json"), "utf8"));

const pdf = async (name) => new Blob([await readFile(path.join(DIR, name))], { type: "application/pdf" });
const near = (a, b) => Math.abs(a - b) <= 1;

let failures = 0;
for (const s of key.samples) {
  const form = new FormData();
  const find = (suffix) => s.files.find((f) => f.endsWith(suffix));
  form.append("invoice", await pdf(find("_Invoice.pdf")), find("_Invoice.pdf"));
  form.append("po", await pdf(find("_PO.pdf")), find("_PO.pdf"));
  if (find("_RateContract.pdf")) form.append("contract", await pdf(find("_RateContract.pdf")), find("_RateContract.pdf"));

  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/audit`, { method: "POST", body: form });
  const text = await res.text();
  const secs = ((Date.now() - t0) / 1000).toFixed(1);

  let body;
  try { body = JSON.parse(text); } catch {
    failures++;
    console.log(`FAIL  ${s.id}  HTTP ${res.status}: server sent a web page, not JSON. Check the npm run dev terminal.`);
    continue;
  }
  if (!res.ok) {
    failures++;
    console.log(`FAIL  ${s.id}  (${secs}s)  ${body.error}  ${body.detail ?? ""}`);
    continue;
  }

  const r = body.result;
  const wantTypes = s.flags.map((f) => f.type).sort().join(", ") || "none";
  const gotTypes = r.flags.map((f) => f.type).sort().join(", ") || "none";
  const checks = {
    verdict: r.verdict === s.verdict,
    rupees: near(r.rupeesAtRisk, s.rupeesAtRisk),
    itc: near(r.itcAtRisk, s.itcAtRisk),
    flags: wantTypes === gotTypes,
  };
  const ok = Object.values(checks).every(Boolean);
  if (!ok) failures++;

  console.log(`\n${ok ? "PASS" : "FAIL"}  ${s.id}  (${secs}s)`);
  console.log(`      verdict ${r.verdict}${checks.verdict ? "" : `  (expected ${s.verdict})`}`);
  console.log(`      ₹ at risk ${r.rupeesAtRisk}${checks.rupees ? "" : `  (expected ${s.rupeesAtRisk})`} | ITC at risk ${r.itcAtRisk}${checks.itc ? "" : `  (expected ${s.itcAtRisk})`}`);
  console.log(`      flags: ${gotTypes}${checks.flags ? "" : `  (expected ${wantTypes})`}`);
  for (const f of r.flags) console.log(`        [${f.severity}] line ${f.line ?? "-"} · ${f.title}: ${f.detail}`);
}

console.log(failures ? `\n${failures} sample(s) failed. Send me the output.` : "\nAll 3 samples match the answer key. Day 3 done!");
process.exit(failures ? 1 : 0);
