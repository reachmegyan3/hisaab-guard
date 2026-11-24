# Hisaab Guard: Sample Cases and Answer Key

All companies, GSTINs and documents here are **fictional samples** made for the BUILD 2036 demo. Every GSTIN below passes the checksum except the one planted typo.

**Buyer in all 3 cases:** Shree Narmada Fabricators Pvt. Ltd., Sanwer Road, Indore (GSTIN `23AAHCS5170N1Z1`, state 23 = Madhya Pradesh)

## How the numbers are defined

| Term | Formula |
| --- | --- |
| Rate excess | (invoice rate − PO rate) × min(invoice qty, PO qty) |
| Qty excess | (invoice qty − PO qty) × invoice rate |
| Arithmetic excess | printed line amount − (qty × rate) |
| **₹ at risk** | Cash you would overpay if you paid as billed, **including GST on the excess** (or the full invoice if it's a duplicate) |
| **ITC at risk** | GST input credit you can't claim until the supplier issues a corrected invoice |
| Block threshold | ₹1,000 |

## Summary

| Sample | Supplier | Invoice no. | Grand total | Flags | ₹ at risk | ITC at risk | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 Clean | Malwa Steel Traders, Indore (23) | MST/26-27/0182 | ₹2,06,028.00 | 0 | ₹0 | ₹0 | **SAFE TO PAY** |
| 2 Overbilled | Rajwada Metal Industries, Dewas (23) | RMI/26-27/0957 | ₹1,72,398.00 | 3 | **₹9,676.00** | ₹0 | **BLOCK PAYMENT** |
| 3 GST trap | Sabarmati Steel Products, Ahmedabad (24) | SSP/26-27/0417 | ₹1,20,006.00 | 3 | **₹1,20,006.00** | ₹18,306.00 | **BLOCK PAYMENT** |

## Sample 1: Clean

Files: `sample-1-clean_Invoice.pdf`, `sample-1-clean_PO.pdf`

All 3 lines match the PO (TMT bar 2,000 kg @ ₹58, MS angle 800 kg @ ₹62, electrodes 20 pkt @ ₹450). Taxable ₹1,74,600 + CGST ₹15,714 + SGST ₹15,714 = ₹2,06,028. Same-state supply, so CGST+SGST is correct.

**Expected:** no flags, ₹0 at risk, **Safe to pay**. This proves the tool doesn't flag everything.

## Sample 2: Overbilled

Files: `sample-2-overbilled_Invoice.pdf`, `sample-2-overbilled_PO.pdf`, `sample-2-overbilled_RateContract.pdf`

| Line | Item | Flag | What is wrong | Excess before GST |
| --- | --- | --- | --- | --- |
| 1 | TMT Bar Fe500D 16 mm | RATE_MISMATCH (high) | Billed ₹62/kg; PO and Rate Contract clause 4.1 say ₹58/kg | ₹4,000 |
| 2 | MS Channel 75 × 40 mm | QTY_MISMATCH (high) | Billed 650 kg; PO ordered 600 kg | ₹3,200 |
| 3 | GI Binding Wire 18 gauge | ARITHMETIC (medium) | 100 kg × ₹85 = ₹8,500, printed ₹9,500 | ₹1,000 |
| 4 | MS Plate 6 mm | none | Correct on purpose | ₹0 |

- Excess before GST: ₹8,200. GST on excess (18%): ₹1,476. **₹ at risk: ₹9,676.00**
- Cross-check: billed ₹1,72,398 − correct ₹1,62,722 = ₹9,676 ✓
- The CGST/SGST lines are calculated correctly on the inflated taxable value, so the tax lines are **not** flagged.
- Dispute email should cite Rate Contract clause 6.3 (credit back within 15 days).

## Sample 3: GST trap

Files: `sample-3-gst-trap_Invoice.pdf`, `sample-3-gst-trap_PO.pdf`, `seed_paid_invoices.json`

| Flag | Severity | What is wrong | Money impact |
| --- | --- | --- | --- |
| DUPLICATE_INVOICE | critical | Supplier GSTIN `24AAMCS2694H1Z0` + invoice no. SSP/26-27/0417 already paid on 21-11-2026 (in `seed_paid_invoices.json`) | Full ₹1,20,006 paid twice |
| WRONG_GST_TYPE | high | Supplier state 24 (Gujarat), place of supply 23 (MP): **IGST 18%** applies, but CGST 9% + SGST 9% charged | ₹18,306 ITC blocked |
| INVALID_GSTIN | high | Buyer GSTIN printed as `23AAHCS5710N1Z1` fails the checksum; correct is `23AAHCS5170N1Z1` ("5170" typed as "5710") | Same ₹18,306 ITC blocked (count once) |

- Line items match the PO exactly, so no rate or quantity flags.
- The grand total equals the correct IGST total (₹18,306 either way). The money problem is the duplicate payment plus the blocked ITC.
- **₹ at risk: ₹1,20,006.00 · ITC at risk: ₹18,306.00 · Block payment**

**How to load the history:** before running Sample 3, load `seed_paid_invoices.json` into your duplicate store (localStorage or Supabase). Without it, the duplicate flag can't fire. Run Sample 3 alone, not after uploading the same invoice twice in testing, or you'll get a false duplicate on the first run.

## Before you demo

- Check current GST rates for HSN 7208, 7214, 7216, 7217, 7219, 7306 and 8311 on the official CBIC rate list. These samples assume 18%.
- Also print one invoice and photograph it with your phone for the "WhatsApp photo" test.
- Put these files in `public/samples/` and `answer_key.json` in `scripts/` for the test script.
