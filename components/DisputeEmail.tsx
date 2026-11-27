"use client";

import { useState } from "react";
import type { AuditResult } from "@/lib/checks";
import type { ExtractedDoc } from "@/lib/schema";
import { buildDisputeEmail, type Lang } from "@/lib/email";

export default function DisputeEmail({
  result,
  invoice,
  po,
}: {
  result: AuditResult;
  invoice: ExtractedDoc;
  po: ExtractedDoc;
}) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [copied, setCopied] = useState(false);
  const email = buildDisputeEmail(result, invoice, po, lang);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-6 bg-ink px-6 py-3 font-semibold text-white hover:bg-carbon">
        Draft a dispute email to the supplier
      </button>
    );
  }

  const mailto = `mailto:?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`;

  return (
    <section className="mt-6 border border-rule bg-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3">
        <h3 className="font-semibold">Dispute email</h3>
        <div role="group" aria-label="Email language" className="flex border border-ink">
          {(["en", "hi"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lang === l}
              onClick={() => setLang(l)}
              className={`px-3 py-1 text-sm font-semibold ${lang === l ? "bg-ink text-white" : ""} ${l === "hi" ? "font-hindi" : ""}`}
            >
              {l === "en" ? "English" : "हिंदी"}
            </button>
          ))}
        </div>
      </div>
      <div className={`px-5 py-4 ${lang === "hi" ? "font-hindi text-[1.05rem]" : ""}`}>
        <p className="font-semibold">Subject: {email.subject}</p>
        <p className="mt-3 leading-relaxed whitespace-pre-wrap">{email.body}</p>
      </div>
      <div className="flex flex-wrap gap-3 border-t border-rule px-5 py-3">
        <button type="button" onClick={copy} className="bg-ink px-5 py-2.5 font-semibold text-white hover:bg-carbon">
          {copied ? "Copied" : "Copy email"}
        </button>
        <a href={mailto} className="border border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-white">
          Open in email app
        </a>
      </div>
    </section>
  );
}
