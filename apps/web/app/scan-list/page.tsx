// apps/web/app/scan-list/page.tsx — the AI list scanner.
// Everything happens in components/scanner/ScannerApp.jsx (a client
// component); this file only gives the page its title.

import type { Metadata } from "next";
import ScannerApp from "../../components/scanner/ScannerApp";

export const metadata: Metadata = {
  title: "Scan your pooja list",
  description:
    "Take a photo of your handwritten or printed pooja list. We find each item in our store, ask the size you need, and you add it to your cart.",
};

export default function ScanListPage() {
  return <ScannerApp />;
}
