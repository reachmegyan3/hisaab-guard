// lib/gemini-extract.ts
// Reads one document (PDF or photo) with Gemini and returns validated JSON.
// The AI only READS. All checking happens in lib/checks.ts.
//
// Resilience: if Google says the model is busy (503) or rate-limited (429), we wait and retry,
// then fall back to the next model in the list. A model that doesn't exist for this key (404) is skipped.

import { GoogleGenAI } from "@google/genai";
import { ExtractedDoc, geminiSchema } from "@/lib/schema";

const MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
].filter((m, i, all): m is string => !!m && all.indexOf(m) === i);

export const MODEL = MODELS[0];
export const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain"];
export const MAX_BYTES = 4 * 1024 * 1024; // Vercel rejects request bodies above ~4.5 MB

const TIME_BUDGET_MS = 100_000;  // give up on this document after ~100 s in total
const CALL_TIMEOUT_MS = 45_000;  // one Gemini call may take at most 45 s
const TRIES_PER_MODEL = 3;

const PROMPT = `You are a data-entry operator reading one Indian business document
(a GST tax invoice, a purchase order, or a rate contract).

Rules:
- Extract exactly the fields in the schema. Copy every number EXACTLY as printed.
- Do NOT calculate, correct, round or "fix" anything, even if it looks wrong.
- Numbers: remove commas and the ₹ sign (₹1,46,100.00 -> 146100).
- GSTINs: copy all 15 characters exactly as printed, even if one looks like a typo.
- If a field is not printed on the document, return null. Never guess.
- lineNo = the serial number printed on that row (1, 2, 3...).
- For a purchase order or rate contract, set amount to the printed line amount, or null if none.
- A rate contract has no quantities: set qty to 1 for its lines.
- The document may be an informal message (for example a WhatsApp text from a supplier) instead of a printed invoice.
  Treat a supplier's bill message as docType INVOICE. Read quantities, rates and amounts from it; fields it doesn't
  mention (GSTIN, taxes, place of supply) must be null. Number the items 1, 2, 3 in the order they appear.`;

export class ExtractError extends Error {
  status: number;
  detail?: string;
  constructor(message: string, status = 422, detail?: string) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Pull the HTTP status out of whatever the SDK threw.
function statusOf(err: unknown): number | undefined {
  const s = (err as { status?: unknown })?.status;
  if (typeof s === "number") return s;
  const m = String((err as Error)?.message ?? err).match(/"code"\s*:\s*(\d{3})|\b(429|500|503|404)\b/);
  return m ? Number(m[1] ?? m[2]) : undefined;
}

export async function extractFile(file: File): Promise<{ doc: ExtractedDoc; attempts: number; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ExtractError("GEMINI_API_KEY is missing. Add it to .env.local and restart npm run dev.", 500);
  if (!ALLOWED_TYPES.includes(file.type)) throw new ExtractError(`${file.name}: upload a PDF, JPG, PNG or WEBP file, or paste the message text.`, 415);
  if (file.size > MAX_BYTES) throw new ExtractError(`${file.name} is over 4 MB. Compress the photo and try again.`, 413);

  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: CALL_TIMEOUT_MS } });
  const isText = file.type === "text/plain";
  const data = isText ? await file.text() : Buffer.from(await file.arrayBuffer()).toString("base64");
  const docPart = isText
    ? { text: `Document (a message pasted by the user):\n"""\n${data}\n"""` }
    : { inlineData: { mimeType: file.type, data } };
  const started = Date.now();
  let attempts = 0;
  let lastProblem = "";

  for (const model of MODELS) {
    for (let t = 1; t <= TRIES_PER_MODEL; t++) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      attempts++;
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [docPart, { text: PROMPT }] }],
          config: { responseMimeType: "application/json", responseSchema: geminiSchema, temperature: 0 },
        });
        const parsed = ExtractedDoc.safeParse(JSON.parse(res.text ?? ""));
        if (parsed.success) return { doc: parsed.data, attempts, model };
        lastProblem = `${model}: ` + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
        // Bad output: one more try on the same model is enough, then move on.
        if (t >= 2) break;
      } catch (err) {
        const status = statusOf(err);
        lastProblem = `${model}: ${err instanceof Error ? err.message : String(err)}`;
        if (status === 404 || status === 400 || status === 403) break;           // model not available / bad request: next model
        if (status === 429 || status === 503 || status === 500 || status === undefined) {
          await sleep(1500 * 2 ** (t - 1));                                     // busy: wait 1.5 s, 3 s, 6 s
          continue;
        }
        break;
      }
    }
    if (Date.now() - started > TIME_BUDGET_MS) break;
  }

  const busy = /\b(503|429)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand/i.test(lastProblem);
  throw new ExtractError(
    busy
      ? "The AI service is busy right now. Wait a minute and try again."
      : `Couldn't read ${file.name} reliably. Try a clearer scan or the PDF.`,
    busy ? 503 : 422,
    lastProblem,
  );
}
