// lib/schema.ts
// The shared contract between the engine (Member 1) and the UI (Member 2).
// Agree on this file together. Don't change it without telling each other.

import { z } from "zod";
import { Type } from "@google/genai";

export const LineItem = z.object({
  lineNo: z.number().int(),
  description: z.string(),
  hsn: z.string().nullable(),
  qty: z.number(),
  unit: z.string().nullable(),
  rate: z.number(),
  amount: z.number().nullable(), // printed line amount; null if the document shows none
});

export const ExtractedDoc = z.object({
  docType: z.enum(["INVOICE", "PURCHASE_ORDER", "RATE_CONTRACT", "OTHER"]),
  docNumber: z.string().nullable(),
  docDate: z.string().nullable(),          // as printed, e.g. "17-11-2026"
  referencePoNumber: z.string().nullable(), // invoices quote the buyer's PO number
  supplierName: z.string().nullable(),
  supplierGstin: z.string().nullable(),
  buyerName: z.string().nullable(),
  buyerGstin: z.string().nullable(),
  placeOfSupply: z.string().nullable(),    // e.g. "23-Madhya Pradesh"
  items: z.array(LineItem).min(1),
  taxableValue: z.number().nullable(),
  cgst: z.number().nullable(),
  sgst: z.number().nullable(),
  igst: z.number().nullable(),
  grandTotal: z.number().nullable(),
});

export type LineItem = z.infer<typeof LineItem>;
export type ExtractedDoc = z.infer<typeof ExtractedDoc>;

// The same shape, written in the format Gemini's structured output understands.
const str = { type: Type.STRING, nullable: true };
const num = { type: Type.NUMBER, nullable: true };

export const geminiSchema = {
  type: Type.OBJECT,
  properties: {
    docType: { type: Type.STRING, enum: ["INVOICE", "PURCHASE_ORDER", "RATE_CONTRACT", "OTHER"] },
    docNumber: str,
    docDate: str,
    referencePoNumber: str,
    supplierName: str,
    supplierGstin: str,
    buyerName: str,
    buyerGstin: str,
    placeOfSupply: str,
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          lineNo: { type: Type.INTEGER },
          description: { type: Type.STRING },
          hsn: str,
          qty: { type: Type.NUMBER },
          unit: str,
          rate: { type: Type.NUMBER },
          amount: num,
        },
        required: ["lineNo", "description", "qty", "rate"],
        propertyOrdering: ["lineNo", "description", "hsn", "qty", "unit", "rate", "amount"],
      },
    },
    taxableValue: num,
    cgst: num,
    sgst: num,
    igst: num,
    grandTotal: num,
  },
  required: ["docType", "items"],
  propertyOrdering: [
    "docType", "docNumber", "docDate", "referencePoNumber",
    "supplierName", "supplierGstin", "buyerName", "buyerGstin", "placeOfSupply",
    "items", "taxableValue", "cgst", "sgst", "igst", "grandTotal",
  ],
};
