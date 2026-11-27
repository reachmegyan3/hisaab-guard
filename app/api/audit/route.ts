// app/api/audit/route.ts
// POST invoice + PO (+ optional rate contract) -> verdict, rupees at risk and flags.
// Form fields: "invoice" (file), "po" (file), "contract" (file, optional),
//              "history" (optional JSON array of already-paid invoices, e.g. from the browser).

import { NextRequest, NextResponse } from "next/server";
import { extractFile, ExtractError } from "@/lib/gemini-extract";
import { auditInvoice, type PaidInvoice } from "@/lib/checks";
import seedHistory from "@/public/samples/seed_paid_invoices.json";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const invoiceFile = form.get("invoice");
  const poFile = form.get("po");
  const contractFile = form.get("contract");

  if (!(invoiceFile instanceof File) || !(poFile instanceof File)) {
    return NextResponse.json({ error: "Upload both the invoice and the purchase order." }, { status: 400 });
  }

  let extraHistory: PaidInvoice[] = [];
  const historyField = form.get("history");
  if (typeof historyField === "string" && historyField.trim()) {
    try { extraHistory = JSON.parse(historyField); } catch { /* ignore bad history */ }
  }

  try {
    // Read all documents in parallel to save time.
    const [invoice, po, contract] = await Promise.all([
      extractFile(invoiceFile),
      extractFile(poFile),
      contractFile instanceof File ? extractFile(contractFile) : Promise.resolve(null),
    ]);

    if (invoice.doc.docType !== "INVOICE" || po.doc.docType !== "PURCHASE_ORDER") {
      return NextResponse.json(
        { error: "These files don't look like an invoice and a purchase order. Check you didn't swap them." },
        { status: 400 },
      );
    }

    const result = auditInvoice({
      invoice: invoice.doc,
      po: po.doc,
      rateContract: contract?.doc ?? null,
      paidHistory: [...(seedHistory as PaidInvoice[]), ...extraHistory],
    });

    return NextResponse.json({ result, invoice: invoice.doc, po: po.doc, rateContract: contract?.doc ?? null });
  } catch (err) {
    if (err instanceof ExtractError) {
      return NextResponse.json({ error: err.message, detail: err.detail }, { status: err.status });
    }
    return NextResponse.json({ error: "Something went wrong during the audit.", detail: String(err) }, { status: 500 });
  }
}
