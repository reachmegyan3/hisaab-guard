import type { Metadata } from "next";
import { Archivo, Mukta } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
const mukta = Mukta({ subsets: ["devanagari", "latin"], weight: ["400", "600", "700"], variable: "--font-mukta" });

export const metadata: Metadata = {
  title: "Hisaab Guard: check the bill before you pay it",
  description: "Pre-payment invoice audit for Indore's MSMEs. Catches overbilling, GST mistakes and duplicate bills before you pay.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${mukta.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
