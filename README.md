# Hisaab Guard

**Check the bill before you pay it.**

Hisaab Guard checks a supplier's bill against your purchase order *before* you pay. If you are being overbilled, if the GST is wrong, or if you are about to pay the same bill twice, it shows you how much money is at risk in rupees.

Built by **Gyandeep Mishra (team Acoustic Coders)** for **BUILD 2036** (Hack2skill × TiE Global Summit, Indore), track **The Rise of New India**.

**Live app:** https://hisaab-guard.vercel.app  
**Code:** https://github.com/reachmegyan3/hisaab-guard

---

## The problem

Small manufacturers and traders pay dozens of supplier bills every month, and most of them are checked by eye. Mistakes slip through:

- a higher rate than the one agreed,
- more quantity than was ordered,
- wrong totals,
- the wrong GST type,
- a wrong GSTIN,
- the same bill sent twice.

Once the money is paid, it rarely comes back. If the GST details are wrong, the business can also lose its GST credit (ITC).

## What it does

1. **Upload** the supplier bill and your purchase order. A rate contract is optional. Each one can be a PDF, a phone photo, or the WhatsApp message the supplier sent.
2. **Read:** the AI (Google Gemini) reads each document and turns it into structured data: items, quantities, rates, taxes and GSTINs.
3. **Check:** plain TypeScript code runs every check and works out every rupee.
4. **Verdict:** the bill gets one of three stamps: **Safe to pay**, **Review**, or **Block payment**. You also see the ₹ at risk and every problem pinned to its line.
5. **Act:** one click drafts a dispute email to the supplier, in English or Hindi.

## The checks

| Check | What it catches |
|---|---|
| Rate | The billed rate is higher than the PO or rate-contract rate |
| Quantity | More quantity is billed than was ordered |
| Arithmetic | A line total or the bill total doesn't add up |
| GST type | CGST + SGST charged where IGST applies (or the other way round), decided from the state codes |
| GSTIN | The GSTIN format or checksum is invalid (for example, a typo in your own GSTIN) |
| Duplicate | This bill was already paid |
| Extra flags | No GSTIN on the bill; an item that isn't on the PO |

If ₹1,000 or more is at risk, the verdict is **Block payment**.

## Design principle: AI only reads, code decides

The AI is used only to *read* documents. Every comparison, every calculation and every rupee amount comes from deterministic code in `lib/checks.ts`. This means the numbers are never guessed by the AI, and the same input always gives the same result.

## Tested against an answer key

`public/samples/` contains 3 test cases with errors planted on purpose, plus a hand-made answer key (`ANSWER_KEY.md`, `answer_key.json`). All 3 match the answer key exactly.

| Sample | Expected | Result |
|---|---|---|
| 1. Malwa Steel (clean bill) | Safe to pay, ₹0 | ✅ Match |
| 2. Rajwada Metal (overbilled) | Block, ₹9,676 (rate, quantity, arithmetic) | ✅ Match |
| 3. Sabarmati Steel (GST trap) | Block, ₹1,20,006 duplicate + ₹18,306 ITC at risk | ✅ Match |

All companies and GSTINs in the samples are made up.

## Tech stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**, **Tailwind CSS v4**
- **Google Gemini** through `@google/genai`, with structured output and a fallback chain of models
- **Zod** to validate what the AI returns
- **Vercel** (Hobby plan) for hosting
- **Running cost: ₹0.** Gemini's free tier, Vercel's free tier, no database. The "paid bills" history is stored in the browser's localStorage.

## Run it locally

You need Node.js 20+ and a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/reachmegyan3/hisaab-guard.git
cd hisaab-guard
npm install
```

Create a file called `.env.local` in the project folder:

```
GEMINI_API_KEY=your_key_here
```

Then start the app:

```bash
npm run dev
```

Open http://localhost:3000.

Useful scripts (run them while `npm run dev` is running):

```bash
node scripts/test-audit.mjs          # runs the 3 samples and compares them to the answer key
node scripts/build-sample-cache.mjs  # rebuilds the saved readings used by the sample buttons
```

## Project structure

```
app/
  page.tsx                 home page
  api/extract/route.ts     reads one document with Gemini
  api/audit/route.ts       reads the bill, PO and rate contract, then runs the checks
  api/sample-audit/route.ts  instant results for the samples (saved readings)
components/
  HisaabGuardApp.tsx       upload flow (PDF / photo / WhatsApp message)
  ResultView.tsx           stamp, ₹ at risk, list of problems
  DisputeEmail.tsx         dispute email in English / Hindi
lib/
  gemini-extract.ts        prompt, model fallback, retries
  checks.ts                all checks and rupee calculations
  schema.ts                data shape of a document
  email.ts                 dispute email text
public/samples/            sample PDFs + answer key
scripts/                   test and cache scripts
```

## Limits (honest notes)

- The free Gemini tier can be slow or busy at peak hours. A live check usually takes 25–40 seconds. Sample buttons are instant because they use saved readings.
- The "already paid" history is stored on one device only (browser storage). There are no user accounts yet.
- A WhatsApp message is not a valid GST invoice. The app warns about this, because GST credit can't be claimed on it.

## What's next

- A pilot with MSMEs in Indore and their CAs
- Importing purchase orders from Excel and Tally
- Shared history across a team, so a duplicate can be caught even when someone else paid the bill
