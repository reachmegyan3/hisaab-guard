// app/api/extract/route.ts
// POST a file (form field "file") -> returns the document as validated JSON.
// The AI only READS here. All checking happens later in lib/checks.ts.

import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { ExtractedDoc, geminiSchema } from "@/lib/schema";


export const maxDuration = 60;


// Pick a Flash model your AI Studio key can use; set GEMINI_MODEL to override.
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";

const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 4 * 1024 * 1024; // Vercel functions reject request bodies above ~4.5 MB

const PROMPT = `You are a data-entry operator reading one Indian business document
(a GST tax invoice, a purchase order, or a rate contract).

Rules:
- Extract exactly the fields in the schema. Copy every number EXACTLY as printed.
- Do NOT calculate, correct, round or "fix" anything, even if it looks wrong.
- Numbers: remove commas and the ₹ sign (₹1,46,100.00 -> 146100).
- GSTINs: copy all 15 characters exactly as printed, even if one looks like a typo.
- If a field is not printed on the document, return null. Never guess.
- lineNo = the serial number printed on that row (1, 2, 3...).
- For a purchase order or rate contract, set amount to the printed line amount, or null if none.`;

export async function POST(req: NextRequest) {
    const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is missing. Add it to .env.local and restart npm run dev." },
      { status: 500 },
    );
  }
  const ai = new GoogleGenAI({ apiKey });
  const form = await req.formData();
  const file = form.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach a file in the 'file' field." }, { status: 400 });
  }
  if (!ALLOWED.includes(file.type)) {
    return NextResponse.json({ error: "Upload a PDF, JPG, PNG or WEBP file." }, { status: 415 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is over 4 MB. Compress the photo and try again." }, { status: 413 });
  }

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  let lastProblem = "";

  // Try twice: once normally, once more if the output fails validation.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: file.type, data } }, { text: PROMPT }] }],
        config: { responseMimeType: "application/json", responseSchema: geminiSchema, temperature: 0 },
      });

      const parsed = ExtractedDoc.safeParse(JSON.parse(res.text ?? ""));
      if (parsed.success) {
        return NextResponse.json({ doc: parsed.data, attempts: attempt, model: MODEL });
      }
      lastProblem = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (err) {
      lastProblem = err instanceof Error ? err.message : String(err);
    }
  }

  return NextResponse.json(
    { error: "Couldn't read this document reliably. Try a clearer scan or the PDF.", detail: lastProblem },
    { status: 422 },
  );
}
