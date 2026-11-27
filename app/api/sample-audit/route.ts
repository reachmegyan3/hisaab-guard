// app/api/sample-audit/route.ts
// GET ?id=sample-2-overbilled -> instant audit of a demo bill, using a saved AI reading of its PDFs.
// The checks still run live in code; only the AI reading is saved (built by scripts/build-sample-cache.mjs).

import { NextRequest, NextResponse } from "next/server";
import { auditInvoice, type PaidInvoice } from "@/lib/checks";
import type { ExtractedDoc } from "@/lib/schema";
import sampleCache from "@/lib/sample-cache.json";
import seedHistory from "@/public/samples/seed_paid_invoices.json";

type Entry = { invoice: ExtractedDoc; po: ExtractedDoc; rateContract: ExtractedDoc | null; complete?: boolean };

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const entry = (sampleCache as unknown as Record<string, Entry | undefined>)[id];
  if (!entry?.complete) {
    return NextResponse.json({ error: "No saved reading for this sample yet." }, { status: 404 });
  }

  const result = auditInvoice({
    invoice: entry.invoice,
    po: entry.po,
    rateContract: entry.rateContract,
    paidHistory: seedHistory as PaidInvoice[],
  });

  return NextResponse.json({ result, invoice: entry.invoice, po: entry.po, rateContract: entry.rateContract, cached: true });
}
