// lib/checks.ts
// The brain of Hisaab Guard. Pure code, no AI: every flag and every rupee is calculated here.

import type { ExtractedDoc, LineItem } from "@/lib/schema";

export type Severity = "critical" | "high" | "medium" | "low";
export type FlagType =
  | "RATE_MISMATCH"
  | "QTY_MISMATCH"
  | "NOT_ON_PO"
  | "ARITHMETIC"
  | "WRONG_GST_TYPE"
  | "INVALID_GSTIN"
  | "GSTIN_MISMATCH"
  | "DUPLICATE_INVOICE"
  | "NO_GSTIN";

export type Flag = {
  type: FlagType;
  severity: Severity;
  line: number | null;       // invoice line number, or null for whole-invoice issues
  title: string;             // short heading for the UI card
  detail: string;            // one sentence a business owner understands
  excessBeforeGst?: number;  // overbilled amount before GST
  amount?: number;           // full amount at risk (duplicates)
  itcBlocked?: number;       // GST credit you can't claim until corrected
};

export type Verdict = "SAFE_TO_PAY" | "REVIEW" | "BLOCK_PAYMENT";

export type PaidInvoice = {
  supplierGstin: string;
  invoiceNo: string;
  invoiceDate?: string;
  amount?: number;
  paidOn?: string;
};

export type AuditResult = {
  verdict: Verdict;
  rupeesAtRisk: number;      // cash you'd overpay, including GST on the excess
  itcAtRisk: number;         // GST credit blocked
  excessBeforeGst: number;
  flags: Flag[];
  summary: { supplier: string | null; invoiceNo: string | null; grandTotal: number | null };
};

export const BLOCK_THRESHOLD = 1000; // ₹ at risk at or above this blocks payment
const TOLERANCE = 1;                 // ₹1 rounding allowance

// ---------- helpers ----------

const round2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number) => "₹" + round2(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "03": "Punjab", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
  "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "27": "Maharashtra",
  "29": "Karnataka", "30": "Goa", "32": "Kerala", "33": "Tamil Nadu", "36": "Telangana", "37": "Andhra Pradesh",
};
const stateName = (code: string) => (STATES[code] ? `${code} (${STATES[code]})` : code);

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function cleanGstin(g: string | null | undefined): string | null {
  if (!g) return null;
  const c = g.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return c.length ? c : null;
}

export function isValidGstin(g: string | null | undefined): boolean {
  const c = cleanGstin(g);
  if (!c || !GSTIN_PATTERN.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = GSTIN_CHARS.indexOf(c.charAt(i)) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS.charAt((36 - (sum % 36)) % 36) === c.charAt(14);
}

const normInvoiceNo = (s: string | null | undefined) => (s ?? "").toUpperCase().replace(/\s+/g, "");
// Split "16mm" into "16 mm" and "75x40" into "75 x 40", so loose descriptions still line up.
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/(\d)([a-z])/g, "$1 $2")
      .replace(/([a-z])(\d)/g, "$1 $2")
      .replace(/[^a-z0-9.]+/g, " ")
      .trim()
      .split(" ")
      .filter(Boolean),
  );

// How well two item descriptions match, 0 to 1. A size or grade number in the shorter one
// that is missing from the longer one halves the score, so "TMT 12mm" never matches "TMT 16mm".
function similarity(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  const [small, big] = A.size <= B.size ? [A, B] : [B, A];
  let common = 0;
  small.forEach((w) => { if (big.has(w)) common++; });
  let score = common / small.size;
  if ([...small].some((w) => /^\d/.test(w) && !big.has(w))) score *= 0.5;
  return score;
}

// Find the PO / contract line that describes the same item as an invoice line.
function findMatch(item: LineItem, candidates: LineItem[]): LineItem | null {
  let best: LineItem | null = null;
  let bestScore = 0;
  for (const c of candidates) {
    const sameHsn = item.hsn && c.hsn && item.hsn.trim() === c.hsn.trim() ? 0.5 : 0;
    const score = similarity(item.description, c.description) + sameHsn;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return bestScore >= 0.6 ? best : null;
}

const lineAmount = (it: LineItem) => it.amount ?? it.qty * it.rate;

// ---------- the audit ----------

export function auditInvoice(input: {
  invoice: ExtractedDoc;
  po: ExtractedDoc;
  rateContract?: ExtractedDoc | null;
  paidHistory?: PaidInvoice[];
}): AuditResult {
  const { invoice, po, rateContract, paidHistory = [] } = input;
  const flags: Flag[] = [];

  const cgst = invoice.cgst ?? 0, sgst = invoice.sgst ?? 0, igst = invoice.igst ?? 0;
  const totalTax = cgst + sgst + igst;
  const taxable = invoice.taxableValue ?? invoice.items.reduce((s, it) => s + lineAmount(it), 0);
  const gstRate = taxable > 0 ? totalTax / taxable : 0;

  // Checks 1 + 2: rate and quantity against the PO (and the rate contract, if given)
  for (const it of invoice.items) {
    const poLine = findMatch(it, po.items);
    if (!poLine) {
      flags.push({
        type: "NOT_ON_PO", severity: "high", line: it.lineNo, title: "Item not on the purchase order",
        detail: `"${it.description}" was billed but is not on PO ${po.docNumber ?? ""}.`.replace(" .", "."),
        excessBeforeGst: round2(lineAmount(it)),
      });
      continue;
    }

    const contractLine = rateContract ? findMatch(it, rateContract.items) : null;
    const agreedRate = contractLine ? contractLine.rate : poLine.rate;
    const source = contractLine ? `the PO and rate contract ${rateContract?.docNumber ?? ""}`.trim() : "the PO";

    if (it.rate > agreedRate + 0.001) {
      const excess = (it.rate - agreedRate) * Math.min(it.qty, poLine.qty);
      flags.push({
        type: "RATE_MISMATCH", severity: "high", line: it.lineNo, title: "Rate above agreed price",
        detail: `Billed ${inr(it.rate)}/${it.unit ?? "unit"}, but ${source} ${contractLine ? "say" : "says"} ${inr(agreedRate)}/${it.unit ?? "unit"}.`,
        excessBeforeGst: round2(excess),
      });
    }

    if (it.qty > poLine.qty + 0.001) {
      const excess = (it.qty - poLine.qty) * it.rate;
      flags.push({
        type: "QTY_MISMATCH", severity: "high", line: it.lineNo, title: "More quantity billed than ordered",
        detail: `Billed ${it.qty} ${it.unit ?? ""}, but the PO ordered ${poLine.qty} ${it.unit ?? ""}.`.replace(/\s+/g, " ").replace(" .", "."),
        excessBeforeGst: round2(excess),
      });
    }
  }

  // Check 3: arithmetic (each line, then the totals)
  for (const it of invoice.items) {
    if (it.amount == null) continue;
    const correct = it.qty * it.rate;
    const diff = it.amount - correct;
    if (Math.abs(diff) > TOLERANCE) {
      flags.push({
        type: "ARITHMETIC", severity: diff > 0 ? "medium" : "low", line: it.lineNo, title: "Line total doesn't add up",
        detail: `${it.qty} × ${inr(it.rate)} = ${inr(correct)}, but the line amount is printed as ${inr(it.amount)}.`,
        excessBeforeGst: diff > 0 ? round2(diff) : 0,
      });
    }
  }

  const sumOfLines = invoice.items.reduce((s, it) => s + lineAmount(it), 0);
  if (invoice.taxableValue != null && Math.abs(invoice.taxableValue - sumOfLines) > TOLERANCE) {
    const diff = invoice.taxableValue - sumOfLines;
    flags.push({
      type: "ARITHMETIC", severity: diff > 0 ? "medium" : "low", line: null, title: "Taxable value doesn't match the lines",
      detail: `The line amounts add up to ${inr(sumOfLines)}, but the taxable value is printed as ${inr(invoice.taxableValue)}.`,
      excessBeforeGst: diff > 0 ? round2(diff) : 0,
    });
  }

  let extraAfterGst = 0;
  if (invoice.grandTotal != null) {
    const expected = taxable + totalTax;
    const diff = invoice.grandTotal - expected;
    if (Math.abs(diff) > TOLERANCE) {
      if (diff > 0) extraAfterGst = diff;
      flags.push({
        type: "ARITHMETIC", severity: diff > 0 ? "medium" : "low", line: null, title: "Grand total doesn't add up",
        detail: `Taxable value + GST = ${inr(expected)}, but the grand total is printed as ${inr(invoice.grandTotal)}.`,
        amount: diff > 0 ? round2(diff) : 0,
      });
    }
  }

  // Check 4: GST type (CGST+SGST inside a state, IGST between states)
  let itcProblem = false;
  const supplierState = cleanGstin(invoice.supplierGstin)?.slice(0, 2) ?? null;
  const supplyState =
    invoice.placeOfSupply?.match(/\d{2}/)?.[0] ??
    cleanGstin(po.buyerGstin)?.slice(0, 2) ??
    cleanGstin(invoice.buyerGstin)?.slice(0, 2) ??
    null;

  if (supplierState && supplyState && totalTax > 0) {
    const sameState = supplierState === supplyState;
    const wrong = sameState ? igst > 0 : cgst > 0 || sgst > 0;
    if (wrong) {
      itcProblem = true;
      flags.push({
        type: "WRONG_GST_TYPE", severity: "high", line: null, title: "Wrong GST type charged",
        detail: sameState
          ? `Supplier and place of supply are both in ${stateName(supplierState)}, so CGST + SGST applies, but IGST was charged.`
          : `Supplier is in ${stateName(supplierState)} and the place of supply is ${stateName(supplyState)}, so IGST applies, but CGST + SGST was charged.`,
        itcBlocked: round2(totalTax),
      });
    }
  }

  // Check 5: GSTINs (format + checksum, and matching the PO)
  const invSupplier = cleanGstin(invoice.supplierGstin);
  const invBuyer = cleanGstin(invoice.buyerGstin);
  const poSupplier = cleanGstin(po.supplierGstin);
  const poBuyer = cleanGstin(po.buyerGstin);

  if (invSupplier && !isValidGstin(invSupplier)) {
    itcProblem = true;
    flags.push({
      type: "INVALID_GSTIN", severity: "high", line: null, title: "Supplier GSTIN is invalid",
      detail: `Supplier GSTIN ${invSupplier} fails the GSTIN checksum, so it is mistyped or fake.`,
      itcBlocked: round2(totalTax),
    });
  } else if (invSupplier && poSupplier && isValidGstin(poSupplier) && invSupplier !== poSupplier) {
    flags.push({
      type: "GSTIN_MISMATCH", severity: "high", line: null, title: "Supplier GSTIN differs from the PO",
      detail: `The invoice shows supplier GSTIN ${invSupplier}, but the PO was issued to ${poSupplier}.`,
    });
  }

  if (invBuyer && !isValidGstin(invBuyer)) {
    itcProblem = true;
    const fix = poBuyer && isValidGstin(poBuyer) ? ` Your correct GSTIN is ${poBuyer}.` : "";
    flags.push({
      type: "INVALID_GSTIN", severity: "high", line: null, title: "Your GSTIN is printed wrong",
      detail: `The invoice shows your GSTIN as ${invBuyer}, which fails the checksum.${fix} You can't claim GST credit until it's corrected.`,
      itcBlocked: round2(totalTax),
    });
  } else if (invBuyer && poBuyer && isValidGstin(poBuyer) && invBuyer !== poBuyer) {
    itcProblem = true;
    flags.push({
      type: "GSTIN_MISMATCH", severity: "high", line: null, title: "Invoice is billed to a different GSTIN",
      detail: `The invoice is billed to GSTIN ${invBuyer}, but your GSTIN is ${poBuyer}.`,
      itcBlocked: round2(totalTax),
    });
  }

  if (!invSupplier) {
    if (totalTax > 0) itcProblem = true;
    flags.push({
      type: "NO_GSTIN", severity: "medium", line: null, title: "No GST number on this bill",
      detail: "The bill doesn't show the supplier's GSTIN, so it isn't a valid GST tax invoice. Ask for a proper tax invoice before paying, or you can't claim GST credit.",
      itcBlocked: totalTax > 0 ? round2(totalTax) : undefined,
    });
  }

  // Check 6: duplicate invoice
  const invNo = normInvoiceNo(invoice.docNumber);
  const dup = invSupplier && invNo
    ? paidHistory.find((p) => cleanGstin(p.supplierGstin) === invSupplier && normInvoiceNo(p.invoiceNo) === invNo)
    : undefined;
  if (dup) {
    flags.push({
      type: "DUPLICATE_INVOICE", severity: "critical", line: null, title: "This invoice was already paid",
      detail: `Invoice ${invoice.docNumber} from this supplier was already paid${dup.paidOn ? ` on ${dup.paidOn}` : ""}. Paying again would pay it twice.`,
      amount: round2(invoice.grandTotal ?? taxable + totalTax),
    });
  }

  // ---------- money and verdict ----------
  const excessBeforeGst = round2(flags.reduce((s, f) => s + (f.excessBeforeGst ?? 0), 0));
  const overbilling = round2(excessBeforeGst * (1 + gstRate) + extraAfterGst);
  const rupeesAtRisk = dup ? round2(invoice.grandTotal ?? taxable + totalTax) : overbilling;
  const itcAtRisk = itcProblem ? round2(totalTax) : 0;

  const severe = flags.some((f) => f.severity === "critical" || f.severity === "high");
  const verdict: Verdict =
    severe || rupeesAtRisk >= BLOCK_THRESHOLD ? "BLOCK_PAYMENT" : flags.length ? "REVIEW" : "SAFE_TO_PAY";

  const order: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  flags.sort((a, b) => order[a.severity] - order[b.severity] || (a.line ?? 0) - (b.line ?? 0));

  return {
    verdict,
    rupeesAtRisk,
    itcAtRisk,
    excessBeforeGst,
    flags,
    summary: { supplier: invoice.supplierName, invoiceNo: invoice.docNumber, grandTotal: invoice.grandTotal },
  };
}
