"use client";

import { useState } from "react";
import type { Flag } from "@/lib/checks";
import type { AuditResponse, DocPreview } from "@/lib/types";
import { inr, todayIndian } from "@/lib/format";
import { addToHistory } from "@/lib/history";
import DisputeEmail from "@/components/DisputeEmail";

const VERDICT = {
  BLOCK_PAYMENT: { en: "Block payment", hi: "भुगतान रोकें", tone: "border-stamp-red text-stamp-red" },
  REVIEW: { en: "Review first", hi: "पहले जांचें", tone: "border-stamp-amber text-stamp-amber" },
  SAFE_TO_PAY: { en: "Safe to pay", hi: "भुगतान करें", tone: "border-stamp-green text-stamp-green" },
} as const;

const SEVERITY_WORD: Record<Flag["severity"], string> = {
  critical: "Stop",
  high: "Must fix",
  medium: "Fix",
  low: "Check",
};

function flagMoney(f: Flag): string | null {
  if (f.amount) return `${inr(f.amount)} at risk`;
  if (f.excessBeforeGst) return `${inr(f.excessBeforeGst)} extra, before GST`;
  if (f.itcBlocked) return `${inr(f.itcBlocked)} GST credit blocked`;
  return null;
}

export default function ResultView({
  data,
  preview,
  onReset,
}: {
  data: AuditResponse;
  preview: DocPreview;
  onReset: () => void;
}) {
  const { result, invoice, po } = data;
  const v = VERDICT[result.verdict];
  const dup = result.flags.some((f) => f.type === "DUPLICATE_INVOICE");
  const hasTax = (invoice.cgst ?? 0) + (invoice.sgst ?? 0) + (invoice.igst ?? 0) > 0;
  const [paid, setPaid] = useState(false);

  function markPaid() {
    if (!invoice.supplierGstin || !invoice.docNumber) return;
    const ok = addToHistory({
      supplierGstin: invoice.supplierGstin,
      invoiceNo: invoice.docNumber,
      invoiceDate: invoice.docDate ?? undefined,
      amount: invoice.grandTotal ?? undefined,
      paidOn: todayIndian(),
    });
    setPaid(ok);
  }

  const headline = dup
    ? "This bill was already paid. Paying it again would pay the full amount twice."
    : result.rupeesAtRisk > 0
      ? hasTax
        ? "Overbilled, including GST on the extra amount."
        : "Overbilled on this bill."
      : "Rates, quantities, totals and GST match your order.";

  return (
    <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
      <header className="flex items-center justify-between gap-4 border-b border-rule py-5">
        <p className="text-xl font-bold [font-stretch:80%]">Hisaab Guard</p>
        <button type="button" onClick={onReset} className="border border-ink px-4 py-2 font-semibold hover:bg-ink hover:text-white">
          Check another bill
        </button>
      </header>

      <div className="grid gap-10 py-10 lg:grid-cols-[1fr_1.05fr]">
        {/* The invoice with the verdict stamped on it */}
        <div className="relative order-2 lg:order-1">
          <div className="border border-rule bg-white">
            {preview.kind === "pdf" ? (
              <iframe title={`Invoice ${preview.name}`} src={`${preview.url}#view=FitH`} className="h-[60vh] w-full lg:h-[78vh]" />
            ) : preview.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt={`Invoice ${preview.name}`} className="w-full" />
            ) : (
              <div className="h-[60vh] overflow-auto bg-[#e3efdf] p-6 lg:h-[78vh]">
                <p className="text-sm text-ink/60">Message from the supplier</p>
                <p className="mt-3 max-w-md rounded-lg bg-white px-4 py-3 text-lg leading-relaxed whitespace-pre-wrap">{preview.text}</p>
              </div>
            )}
          </div>
          {preview.kind !== "text" && (
            <p className="mt-2 text-sm text-ink/60">
              Can&apos;t see the invoice?{" "}
              <a href={preview.url} target="_blank" rel="noreferrer" className="underline">
                Open it in a new tab
              </a>
            </p>
          )}
          <div
            aria-hidden="true"
            className={`stamp pointer-events-none absolute right-6 bottom-24 border-[5px] border-double px-5 py-2 text-center ${v.tone}`}
          >
            <span className="block text-3xl font-black tracking-wide uppercase [font-stretch:75%]">{v.en}</span>
            <span className="block font-hindi text-xl font-bold">{v.hi}</span>
          </div>
        </div>

        <div className="order-1 lg:order-2">
          <p className="text-ink/70">
            Invoice {invoice.docNumber ?? "without a number"} from {invoice.supplierName ?? "the supplier"}
          </p>
          <h1 className="mt-1">
            <span className="sr-only">Verdict: {v.en}. </span>
            <span className={`block text-6xl font-extrabold [font-stretch:72%] sm:text-7xl ${result.rupeesAtRisk > 0 ? "text-stamp-red" : "text-stamp-green"}`}>
              {inr(result.rupeesAtRisk)} at risk
            </span>
          </h1>
          <p className="mt-2 text-lg">{headline}</p>
          {result.itcAtRisk > 0 && (
            <p className="mt-1 text-lg">Plus {inr(result.itcAtRisk)} of GST credit you can&apos;t claim until the invoice is corrected.</p>
          )}

          {result.flags.length > 0 ? (
            <section className="mt-8">
              <h2 className="text-lg font-semibold">
                {result.flags.length === 1 ? "1 problem found" : `${result.flags.length} problems found`}
              </h2>
              <ol className="mt-3 border-y border-rule bg-sheet">
                <li aria-hidden="true" className="grid grid-cols-[3.5rem_1fr] border-b border-rule text-sm text-ink/50">
                  <span className="border-r-2 border-margin py-1.5 pr-3 text-right">Line</span>
                  <span className="py-1.5 pl-4">What&apos;s wrong</span>
                </li>
                {result.flags.map((f, i) => {
                  const money = flagMoney(f);
                  return (
                    <li key={i} className="grid grid-cols-[3.5rem_1fr] border-b border-rule last:border-b-0">
                      <span className="border-r-2 border-margin py-3 pr-3 text-right text-ink/60">{f.line ?? "All"}</span>
                      <div className="py-3 pr-4 pl-4">
                        <p className="font-semibold">
                          {f.title}{" "}
                          <span className={`text-sm font-semibold ${f.severity === "critical" || f.severity === "high" ? "text-stamp-red" : "text-stamp-amber"}`}>
                            ({SEVERITY_WORD[f.severity]})
                          </span>
                        </p>
                        <p className="mt-0.5 text-ink/75">{f.detail}</p>
                        {money && <p className="mt-1 font-semibold text-stamp-red">{money}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
              <DisputeEmail result={result} invoice={invoice} po={po} />
            </section>
          ) : (
            <section className="mt-8 border-l-4 border-stamp-green bg-sheet px-5 py-4">
              <p className="font-semibold">No problems found.</p>
              <p className="mt-1 text-ink/75">Mark it as paid so Hisaab Guard can catch it if the same bill comes back.</p>
              <button
                type="button"
                onClick={markPaid}
                disabled={paid}
                className="mt-3 bg-stamp-green px-5 py-2.5 font-semibold text-white disabled:opacity-70"
              >
                {paid ? "Marked as paid" : "Mark as paid"}
              </button>
            </section>
          )}

          <details className="mt-8 border-t border-rule pt-4">
            <summary className="cursor-pointer font-semibold">See what the AI read from the invoice</summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="text-ink/60">
                  <tr>
                    <th className="py-1 pr-3 font-normal">Line</th>
                    <th className="py-1 pr-3 font-normal">Item</th>
                    <th className="py-1 pr-3 text-right font-normal">Qty</th>
                    <th className="py-1 pr-3 text-right font-normal">Rate</th>
                    <th className="py-1 text-right font-normal">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((it) => (
                    <tr key={it.lineNo} className="border-t border-rule">
                      <td className="py-1.5 pr-3">{it.lineNo}</td>
                      <td className="py-1.5 pr-3">{it.description}</td>
                      <td className="py-1.5 pr-3 text-right">{it.qty} {it.unit ?? ""}</td>
                      <td className="py-1.5 pr-3 text-right">{inr(it.rate)}</td>
                      <td className="py-1.5 text-right">{it.amount != null ? inr(it.amount) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-ink/60">
                Supplier GSTIN {invoice.supplierGstin ?? "not printed"}, your GSTIN {invoice.buyerGstin ?? "not printed"}.
              </p>
            </div>
          </details>

          {data.cached && (
            <p className="mt-6 text-sm text-ink/50">
              This sample uses a saved AI reading of its PDFs so it loads instantly. The checks above ran just now. Bills you
              upload are read live.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
