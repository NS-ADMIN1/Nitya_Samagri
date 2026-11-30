"use client";

// apps/panditji_DashBoard/components/qr/QrDownloads.tsx
//
// Download the card as a PNG (for WhatsApp status and phones) or as a
// print-ready PDF (with crop marks) in the chosen size. Both files are made
// by the backend from the Pandit's own ID.

import { useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import Icon from "../ui/Icon";
import { useToast } from "../ui/Toast";
import { QR_SIZES, downloadQrPdf, downloadQrPng, type QrSize, type QrStyle } from "../../lib/qr";

interface QrDownloadsProps {
  panditCode?: string;
  style: QrStyle;
  size: QrSize;
  showId: boolean;
}

export default function QrDownloads({ panditCode, style, size, showId }: QrDownloadsProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<"" | "png" | "pdf">("");
  const sizeLabel = QR_SIZES.find((s) => s.id === size)?.label || "";

  async function run(kind: "png" | "pdf") {
    if (!panditCode || busy) return;
    setBusy(kind);
    try {
      if (kind === "png") await downloadQrPng(panditCode, style, showId);
      else await downloadQrPdf(panditCode, style, size, showId);
      toast(kind === "png" ? "QR card saved as PNG" : `Print-ready PDF saved (${sizeLabel.split(" · ")[0]})`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "The download did not work. Please try again.", "error");
    } finally {
      setBusy("");
    }
  }

  const BOX = "flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-[10px] border px-4 py-3 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <Card as="section" aria-labelledby="download-title">
      <CardHeader id="download-title" title="Download" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <button type="button" onClick={() => run("png")} disabled={!panditCode || !!busy} aria-busy={busy === "png"} className={`${BOX} border-field bg-white text-navy hover:border-navy`}>
          <span className="flex items-center gap-2"><Icon name="image" />{busy === "png" ? "Preparing PNG…" : "Download PNG"}</span>
          <span className="text-xs font-medium text-slate">For WhatsApp status &amp; phone</span>
        </button>
        <button type="button" onClick={() => run("pdf")} disabled={!panditCode || !!busy} aria-busy={busy === "pdf"} className={`${BOX} border-navy bg-navy text-white hover:bg-navy-hover`}>
          <span className="flex items-center gap-2"><Icon name="print" />{busy === "pdf" ? "Preparing PDF…" : "Download print-ready PDF"}</span>
          <span className="text-xs font-medium text-[#C9D1E4]">{sizeLabel} · with crop marks</span>
        </button>
      </div>
    </Card>
  );
}
