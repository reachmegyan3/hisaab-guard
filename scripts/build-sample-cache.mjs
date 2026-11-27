// scripts/build-sample-cache.mjs
// Run with the dev server on:  node scripts/build-sample-cache.mjs
// Reads every sample PDF through /api/extract (the live AI) and saves the result to lib/sample-cache.json,
// so the "Try a sample" buttons load instantly in the demo.
//
// Safe to run again: documents already saved are skipped, and progress is saved after every document.
// If Google is busy, it waits and retries.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const DIR = "public/samples";
const CACHE_FILE = "lib/sample-cache.json";
const TRIES = 4;
const WAIT_SECONDS = 30;

const key = JSON.parse(await readFile(path.join(DIR, "answer_key.json"), "utf8"));
let cache = {};
try { cache = JSON.parse(await readFile(CACHE_FILE, "utf8")); } catch { cache = {}; }

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const save = () => writeFile(CACHE_FILE, JSON.stringify(cache, null, 2) + "\n");

async function extractOnce(name) {
  const form = new FormData();
  form.append("file", new Blob([await readFile(path.join(DIR, name))], { type: "application/pdf" }), name);
  const res = await fetch(`${BASE}/api/extract`, { method: "POST", body: form });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { return { busy: res.status >= 500, error: `server sent a web page (HTTP ${res.status})` }; }
  if (res.ok) return { doc: body.doc };
  return { busy: res.status === 503 || res.status === 504 || res.status === 429, error: body.error };
}

async function extract(name) {
  for (let t = 1; t <= TRIES; t++) {
    const r = await extractOnce(name);
    if (r.doc) { console.log(`  read ${name}`); return r.doc; }
    console.log(`  ${name}: ${r.error}`);
    if (!r.busy || t === TRIES) break;
    console.log(`  waiting ${WAIT_SECONDS} s, then trying again (${t + 1}/${TRIES})...`);
    await sleep(WAIT_SECONDS);
  }
  return null;
}

console.log(`Using ${BASE}\n`);
let missing = 0;

for (const s of key.samples) {
  const find = (suffix) => s.files.find((f) => f.endsWith(suffix));
  const entry = cache[s.id] ?? {};
  if (entry.complete) { console.log(`${s.id}: already saved`); continue; }
  console.log(s.id);

  const parts = [["invoice", find("_Invoice.pdf")], ["po", find("_PO.pdf")], ["rateContract", find("_RateContract.pdf")]];
  for (const [field, file] of parts) {
    if (!file) { entry[field] = null; continue; }
    if (entry[field]) { console.log(`  ${file}: already saved`); continue; }
    const doc = await extract(file);
    if (!doc) { missing++; continue; }
    entry[field] = doc;
    cache[s.id] = entry;
    await save();
  }

  entry.complete = !!entry.invoice && !!entry.po && (!find("_RateContract.pdf") || !!entry.rateContract);
  if (entry.complete) entry.savedAt = new Date().toISOString();
  cache[s.id] = entry;
  await save();
}

console.log(
  missing
    ? `\n${missing} document(s) still not read because the AI service is busy. Run this script again in a few minutes; it continues where it stopped.`
    : "\nAll samples saved in lib/sample-cache.json. The sample buttons will now load instantly.",
);
