// Builds the dispute email from the audit flags. Plain template, no AI, so it is instant and exact.

import type { AuditResult, Flag } from "@/lib/checks";
import type { ExtractedDoc } from "@/lib/schema";
import { inr } from "@/lib/format";

export type Lang = "en" | "hi";

const HI_TITLES: Record<Flag["type"], string> = {
  RATE_MISMATCH: "तय दर से ज़्यादा रेट",
  QTY_MISMATCH: "ऑर्डर से ज़्यादा मात्रा",
  NOT_ON_PO: "यह आइटम ऑर्डर में नहीं था",
  ARITHMETIC: "जोड़ में गलती",
  WRONG_GST_TYPE: "गलत GST प्रकार",
  INVALID_GSTIN: "GSTIN गलत छपा है",
  GSTIN_MISMATCH: "GSTIN ऑर्डर से अलग है",
  DUPLICATE_INVOICE: "यह बिल पहले ही चुकाया जा चुका है",
  NO_GSTIN: "बिल पर GST नंबर नहीं है",
};

export function buildDisputeEmail(
  result: AuditResult,
  invoice: ExtractedDoc,
  po: ExtractedDoc,
  lang: Lang,
): { subject: string; body: string } {
  const supplier = invoice.supplierName ?? (lang === "hi" ? "सप्लायर" : "Supplier");
  const buyer = invoice.buyerName ?? po.buyerName ?? (lang === "hi" ? "अकाउंट्स टीम" : "Accounts team");
  const invNo = invoice.docNumber ?? "";
  const poNo = po.docNumber ? (lang === "hi" ? ` (परचेज़ ऑर्डर ${po.docNumber})` : ` (purchase order ${po.docNumber})`) : "";
  const dup = result.flags.some((f) => f.type === "DUPLICATE_INVOICE");
  const hasTax = (invoice.cgst ?? 0) + (invoice.sgst ?? 0) + (invoice.igst ?? 0) > 0;

  const lines = result.flags.map((f, i) => {
    const where = f.line ? (lang === "hi" ? `लाइन ${f.line}: ` : `Line ${f.line}: `) : "";
    const title = lang === "hi" ? HI_TITLES[f.type] : f.title;
    return `${i + 1}. ${where}${title}. ${f.detail}`;
  });

  if (lang === "hi") {
    const parts = [
      `नमस्ते ${supplier} टीम,`,
      "",
      `हमने आपका बिल ${invNo}${invoice.docDate ? ` (दिनांक ${invoice.docDate})` : ""} हमारे ऑर्डर${poNo} से मिलाया है। भुगतान से पहले कृपया ये गलतियाँ ठीक करें:`,
      "",
      ...lines,
      "",
    ];
    if (dup) parts.push(`यह बिल पहले ही चुकाया जा चुका है, इसलिए हम इसे दोबारा नहीं चुकाएँगे।`);
    else if (result.rupeesAtRisk > 0) parts.push(`ज़्यादा बिल की गई राशि: ${inr(result.rupeesAtRisk)}${hasTax ? " (GST सहित)" : ""}।`);
    if (result.itcAtRisk > 0) parts.push(`कृपया सही बिल भेजें ताकि हम ${inr(result.itcAtRisk)} का GST क्रेडिट ले सकें।`);
    parts.push("", "कृपया 7 दिनों के अंदर संशोधित बिल या क्रेडिट नोट भेजें। मिलते ही हम भुगतान कर देंगे।", "", "धन्यवाद,", buyer);
    return { subject: `बिल ${invNo} में गलतियाँ: संशोधित बिल या क्रेडिट नोट भेजें`, body: parts.join("\n") };
  }

  const parts = [
    `Dear ${supplier} team,`,
    "",
    `We have checked your invoice ${invNo}${invoice.docDate ? ` dated ${invoice.docDate}` : ""} against our order${poNo}. Before we can release payment, please correct the following:`,
    "",
    ...lines,
    "",
  ];
  if (dup) parts.push("This invoice has already been paid, so we will not pay it again.");
  else if (result.rupeesAtRisk > 0) parts.push(`Amount billed in excess: ${inr(result.rupeesAtRisk)}${hasTax ? ", including GST" : ""}.`);
  if (result.itcAtRisk > 0) parts.push(`Please issue a corrected invoice so we can claim the GST credit of ${inr(result.itcAtRisk)}.`);
  parts.push("", "Please send a revised invoice or a credit note within 7 days. We will release payment as soon as we receive it.", "", "Regards,", buyer);
  return { subject: `Billing issues in invoice ${invNo}: revised invoice or credit note needed`, body: parts.join("\n") };
}
