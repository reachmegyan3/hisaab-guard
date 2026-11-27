// app/api/extract/route.ts
// POST one file (form field "file") -> the document as validated JSON. Used for testing extraction.

import { NextRequest, NextResponse } from "next/server";
import { extractFile, ExtractError, MODEL } from "@/lib/gemini-extract";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Attach a file in the 'file' field." }, { status: 400 });
  }

  try {
    const { doc, attempts } = await extractFile(file);
    return NextResponse.json({ doc, attempts, model: MODEL });
  } catch (err) {
    if (err instanceof ExtractError) {
      return NextResponse.json({ error: err.message, detail: err.detail }, { status: err.status });
    }
    return NextResponse.json({ error: "Something went wrong reading the file.", detail: String(err) }, { status: 500 });
  }
}
