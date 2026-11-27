// The three demo bills shown on the home page. All companies are fictional.

export type Sample = {
  id: string;
  supplier: string;
  city: string;
  invoiceNo: string;
  total: number;
  files: { invoice: string; po: string; contract?: string };
};

export const SAMPLES: Sample[] = [
  {
    id: "sample-1-clean",
    supplier: "Malwa Steel Traders",
    city: "Indore",
    invoiceNo: "MST/26-27/0182",
    total: 206028,
    files: { invoice: "sample-1-clean_Invoice.pdf", po: "sample-1-clean_PO.pdf" },
  },
  {
    id: "sample-2-overbilled",
    supplier: "Rajwada Metal Industries",
    city: "Dewas",
    invoiceNo: "RMI/26-27/0957",
    total: 172398,
    files: {
      invoice: "sample-2-overbilled_Invoice.pdf",
      po: "sample-2-overbilled_PO.pdf",
      contract: "sample-2-overbilled_RateContract.pdf",
    },
  },
  {
    id: "sample-3-gst-trap",
    supplier: "Sabarmati Steel Products",
    city: "Ahmedabad",
    invoiceNo: "SSP/26-27/0417",
    total: 120006,
    files: { invoice: "sample-3-gst-trap_Invoice.pdf", po: "sample-3-gst-trap_PO.pdf" },
  },
];
