// Bills the user marked as paid, kept in this browser only.
// Sent with each upload so the duplicate check can catch a bill that comes back.

import type { PaidInvoice } from "@/lib/checks";

const KEY = "hisaab-guard:paid";

export function loadHistory(): PaidInvoice[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PaidInvoice[]) : [];
  } catch {
    return [];
  }
}

export function addToHistory(entry: PaidInvoice) {
  try {
    const list = loadHistory().filter((p) => !(p.supplierGstin === entry.supplierGstin && p.invoiceNo === entry.invoiceNo));
    localStorage.setItem(KEY, JSON.stringify([...list, entry]));
    return true;
  } catch {
    return false;
  }
}
