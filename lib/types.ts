import type { AuditResult } from "@/lib/checks";
import type { ExtractedDoc } from "@/lib/schema";

export type AuditResponse = {
  result: AuditResult;
  invoice: ExtractedDoc;
  po: ExtractedDoc;
  rateContract: ExtractedDoc | null;
  cached?: boolean;
};

export type DocPreview = { url: string; kind: "pdf" | "image" | "text"; name: string; text?: string };
