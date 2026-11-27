"use client";

import { useEffect, useState } from "react";
import { SAMPLES, type Sample } from "@/lib/samples";
import { inr } from "@/lib/format";
import { loadHistory } from "@/lib/history";
import { shrinkImage } from "@/lib/compress-image";
import type { AuditResponse, DocPreview } from "@/lib/types";
import ResultView from "@/components/ResultView";

type Phase =
  | { kind: "home" }
  | { kind: "loading"; what: string; started: number }
  | { kind: "result"; data: AuditResponse; preview: DocPreview };

type Picked = { invoice?: File; po?: File; contract?: File };

const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

// A fictional supplier message for trying the WhatsApp option. It matches the sample purchase order SNF/PO/26-27/0328.
const EXAMPLE_MESSAGE = `Rajwada Metal Industries, Dewas
Bill no. RMI/26-27/0991, 24-11-2026
To: Shree Narmada Fabricators

TMT bar 16mm - 1000 kg x 62 = 62,000
MS channel 75x40 - 650 kg x 64 = 41,600
GI binding wire - 100 kg x 85 = 9,500
MS plate 6mm - 500 kg x 66 = 33,000

Total 1,46,100 + GST
Payment jaldi kar dijiye 🙏`;

const CHECKS = [
  { name: "Rate", detail: "Billed price against your PO and rate contract" },
  { name: "Quantity", detail: "Billed quantity against what you ordered" },
  { name: "Totals", detail: "Every line, the taxable value and the grand total" },
  { name: "GST type", detail: "CGST + SGST within a state, IGST between states" },
  { name: "GSTIN", detail: "Format and checksum of both GST numbers" },
  { name: "Duplicate", detail: "The same bill coming back after you paid it" },
];

async function postAudit(form: FormData): Promise<AuditResponse> {
  const res = await fetch("/api/audit", { method: "POST", body: form });
  const text = await res.text();
  let body: (AuditResponse & { error?: string }) | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error("The server didn't respond properly. Try again in a minute.");
  }
  if (!res.ok || !body) throw new Error(body?.error ?? "Couldn't check this bill. Try again.");
  return body;
}

export default function HisaabGuardApp() {
  const [phase, setPhase] = useState<Phase>({ kind: "home" });
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked>({});
  const [invoiceMode, setInvoiceMode] = useState<"file" | "message">("file");
  const [message, setMessage] = useState("");
  const [poNote, setPoNote] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  // Tick a clock while loading so the person sees time passing.
  useEffect(() => {
    if (phase.kind !== "loading") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase.kind]);

  function reset() {
    if (phase.kind === "result" && phase.preview.url.startsWith("blob:")) URL.revokeObjectURL(phase.preview.url);
    setPhase({ kind: "home" });
    window.scrollTo({ top: 0 });
  }

  async function runSample(s: Sample) {
    setError(null);
    setPhase({ kind: "loading", what: `Checking the bill from ${s.supplier}`, started: Date.now() });
    try {
      let data: AuditResponse;
      const saved = await fetch(`/api/sample-audit?id=${encodeURIComponent(s.id)}`);
      if (saved.ok) {
        data = await saved.json();
      } else {
        // No saved reading yet: read the sample PDFs live.
        const form = new FormData();
        for (const [field, name] of Object.entries(s.files)) {
          if (!name) continue;
          const blob = await (await fetch(`/samples/${name}`)).blob();
          form.append(field, new File([blob], name, { type: "application/pdf" }));
        }
        data = await postAudit(form);
      }
      setPhase({ kind: "result", data, preview: { url: `/samples/${s.files.invoice}`, kind: "pdf", name: s.files.invoice } });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check this bill. Try again.");
      setPhase({ kind: "home" });
    }
  }

  async function fillExampleMessage() {
    setInvoiceMode("message");
    setMessage(EXAMPLE_MESSAGE);
    try {
      const blob = await (await fetch("/samples/sample-2-overbilled_PO.pdf")).blob();
      setPicked((p) => ({ ...p, po: new File([blob], "sample-2-overbilled_PO.pdf", { type: "application/pdf" }) }));
      setPoNote("Using the sample purchase order SNF/PO/26-27/0328 for this example.");
    } catch {
      setPoNote(null);
    }
  }

  async function runUpload(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fromMessage = invoiceMode === "message";
    const pasted = message.trim();
    const invoiceSource = fromMessage
      ? pasted.length >= 10
        ? new File([pasted], "whatsapp-message.txt", { type: "text/plain" })
        : undefined
      : picked.invoice;
    if (!invoiceSource || !picked.po) {
      setError(
        fromMessage
          ? "Paste the supplier's message and add your purchase order."
          : "Add both the supplier invoice and your purchase order.",
      );
      return;
    }

    setPhase({
      kind: "loading",
      what: fromMessage ? "Checking the supplier's message" : `Checking ${invoiceSource.name}`,
      started: Date.now(),
    });

    // Phone photos are shrunk in the browser first; PDFs and messages are sent as they are.
    const [invoice, po, contract] = await Promise.all([
      shrinkImage(invoiceSource),
      shrinkImage(picked.po),
      picked.contract ? shrinkImage(picked.contract) : Promise.resolve(undefined),
    ]);

    const total = invoice.size + po.size + (contract?.size ?? 0);
    if (total > MAX_TOTAL_BYTES) {
      setError("These files add up to more than 4 MB. Use PDFs or smaller photos.");
      setPhase({ kind: "home" });
      return;
    }

    const form = new FormData();
    form.append("invoice", invoice);
    form.append("po", po);
    if (contract) form.append("contract", contract);
    form.append("history", JSON.stringify(loadHistory()));

    const preview: DocPreview = fromMessage
      ? { url: "", kind: "text", name: "WhatsApp message", text: pasted }
      : {
          url: URL.createObjectURL(invoice),
          kind: invoice.type === "application/pdf" ? "pdf" : "image",
          name: invoice.name,
        };
    try {
      const data = await postAudit(form);
      setPhase({ kind: "result", data, preview });
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (preview.url) URL.revokeObjectURL(preview.url);
      setError(err instanceof Error ? err.message : "Couldn't check this bill. Try again.");
      setPhase({ kind: "home" });
    }
  }

  if (phase.kind === "result") {
    return <ResultView data={phase.data} preview={phase.preview} onReset={reset} />;
  }

  if (phase.kind === "loading") {
    const secs = Math.max(0, Math.round((now - phase.started) / 1000));
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <div role="status" aria-live="polite" className="w-full max-w-md border border-rule bg-sheet px-8 py-10">
          <p className="text-2xl font-bold [font-stretch:75%]">{phase.what}</p>
          <p className="mt-2 text-ink/70">Reading the documents and running the 6 checks.</p>
          <p className="mt-6 text-sm text-ink/60">
            {secs > 0 ? `${secs} seconds so far. ` : ""}A live check usually takes 20 to 40 seconds.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-5 pb-16 sm:px-8">
      <header className="flex items-baseline justify-between gap-4 border-b border-rule py-5">
        <p className="text-xl font-bold [font-stretch:80%]">
          Hisaab Guard <span className="font-hindi font-semibold text-ink/60">हिसाब गार्ड</span>
        </p>
        <p className="hidden text-sm text-ink/60 sm:block">For MSMEs in Indore and across Madhya Pradesh</p>
      </header>

      <section className="grid gap-10 py-12 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:py-16">
        <div>
          <h1 className="text-5xl leading-[0.95] font-extrabold [font-stretch:70%] sm:text-7xl">
            Check the bill before you pay it.
          </h1>
          <p className="mt-4 font-hindi text-2xl font-semibold text-carbon">भुगतान से पहले बिल जांचें।</p>
          <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink/80">
            Upload a supplier invoice and your purchase order. Hisaab Guard checks rates, quantities, totals, GST
            and duplicates, and tells you exactly how many rupees are at risk, line by line.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold">Try a sample bill</h2>
          <p className="mt-1 text-sm text-ink/60">Fictional suppliers, real-format GST invoices.</p>
          <ul className="mt-4 space-y-3">
            {SAMPLES.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => runSample(s)}
                  className="group grid w-full grid-cols-[1fr_auto] items-end gap-4 border border-rule border-l-4 border-l-carbon bg-sheet px-5 py-4 text-left transition-transform hover:-translate-y-0.5"
                >
                  <span>
                    <span className="block font-semibold">{s.supplier}</span>
                    <span className="block text-sm text-ink/60">
                      Invoice {s.invoiceNo}, {s.city}
                    </span>
                  </span>
                  <span className="text-xl font-bold text-carbon">{inr(s.total)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {error && (
        <p role="alert" className="mb-6 border-l-4 border-stamp-red bg-sheet px-4 py-3 text-stamp-red">
          {error}
        </p>
      )}

      <section className="grid gap-10 border-t border-rule pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <form onSubmit={runUpload} className="max-w-xl">
          <h2 className="text-2xl font-bold [font-stretch:80%]">Check your own bill</h2>
          <p className="mt-1 text-sm text-ink/60">
            A PDF, a phone photo saved from WhatsApp, or the bill message itself. Everything is sent to Google Gemini
            to be read and isn&apos;t saved by Hisaab Guard.
          </p>

          <div className="mt-6 space-y-4">
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Supplier invoice</span>
                <div role="group" aria-label="How did the bill arrive?" className="flex border border-ink text-sm">
                  {(
                    [
                      ["file", "PDF or photo"],
                      ["message", "WhatsApp message"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={invoiceMode === mode}
                      onClick={() => setInvoiceMode(mode)}
                      className={`px-3 py-1 font-semibold ${invoiceMode === mode ? "bg-ink text-white" : ""}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {invoiceMode === "file" ? (
                <input
                  type="file"
                  aria-label="Supplier invoice"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPicked((p) => ({ ...p, invoice: e.target.files?.[0] }))}
                  className="block w-full border border-rule bg-sheet text-sm file:mr-4 file:border-0 file:bg-carbon file:px-4 file:py-2.5 file:font-semibold file:text-white"
                />
              ) : (
                <>
                  <textarea
                    aria-label="Supplier's message"
                    rows={9}
                    value={message}
                    onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setMessage(e.target.value)}
                    placeholder="Paste the bill message exactly as the supplier sent it"
                    className="block w-full border border-rule bg-sheet p-3 leading-relaxed"
                  />
                  <button type="button" onClick={fillExampleMessage} className="mt-2 text-sm font-semibold text-carbon underline">
                    Use an example message
                  </button>
                </>
              )}
            </div>

            {(
              [
                ["po", "Your purchase order"],
                ["contract", "Rate contract (optional)"],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="block">
                <span className="mb-1 block font-semibold">{label}</span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    setPicked((p) => ({ ...p, [field]: file }));
                    if (field === "po") setPoNote(null);
                  }}
                  className="block w-full border border-rule bg-sheet text-sm file:mr-4 file:border-0 file:bg-carbon file:px-4 file:py-2.5 file:font-semibold file:text-white"
                />
                {field === "po" && poNote && <span className="mt-1 block text-sm text-carbon">{poNote}</span>}
              </label>
            ))}
          </div>

          <button type="submit" className="mt-6 bg-ink px-6 py-3 font-semibold text-white hover:bg-carbon">
            Check this bill
          </button>
        </form>

        <div>
          <h2 className="text-lg font-semibold">What gets checked</h2>
          <dl className="mt-3 border-t border-rule">
            {CHECKS.map((c) => (
              <div key={c.name} className="grid grid-cols-[7rem_1fr] gap-3 border-b border-rule py-2.5">
                <dt className="font-semibold">{c.name}</dt>
                <dd className="text-ink/70">{c.detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-ink/60">
            The AI only reads the documents. Every check and every rupee is calculated in code, so results are never
            guessed.
          </p>
        </div>
      </section>

      <footer className="mt-16 border-t border-rule pt-5 text-sm text-ink/50">
        Built by Acoustic Coders for BUILD 2036. Sample bills use fictional companies and GST numbers.
      </footer>
    </main>
  );
}
