// apps/panditji_DashBoard/lib/qr.ts
//
// My QR Code: the Pandit's unique QR and referral link, downloads, WhatsApp
// sharing and scan-to-commission numbers.
//
//   GET /pandit/qr                                   → { data: QrInfo }
//   GET /pandit/qr/code.svg                          → the QR itself (SVG)
//   GET /pandit/qr/card.png?style=&showId=           → the full card as PNG
//   GET /pandit/qr/card.pdf?style=&size=&showId=     → print-ready PDF with crop marks
//
// The backend makes every QR image and PDF from the Pandit's own ID, so the
// code always points to their referral link and credit cannot move to anyone
// else. Scans, sign-ups and orders are recorded on the server, never here.

import { useEffect, useState } from "react";
import useSWR from "swr";
import { api, fetchData, withQuery } from "./api";

const P = "/api/v1/pandit/qr";

export interface SourceStats {
  /** QR scans; null for the link (link clicks are not tracked). */
  scans: number | null;
  registered: number;
  /** Customers who placed at least one order. */
  ordered: number;
  /** Delivered orders. */
  successfulOrders: number;
  commission: number;
  /** Share of lifetime commission, in percent. */
  commissionShare: number;
}

export interface QrInfo {
  panditCode: string;
  panditName: string;
  /** e.g. "https://nityasamagri.in/r/NSP1042". */
  referralUrl: string;
  issuedAt: string;
  active: boolean;
  stats: { qr: SourceStats; link: SourceStats };
}

export function useQr() {
  return useSWR<QrInfo>(P, fetchData);
}

/**
 * The QR code as an image URL for <img>. Fetched with the sign-in token (an
 * <img src> cannot send it), then shown from a local object URL.
 */
export function useQrCodeImage(): { src: string | null; error: boolean } {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    api.blob(`${P}/code.svg`)
      .then((file) => {
        if (cancelled) return;
        url = URL.createObjectURL(file);
        setSrc(url);
      })
      .catch(() => { if (!cancelled) setError(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  return { src, error };
}

export type QrStyle = "classic" | "navy" | "saffron";
export type QrSize = "a6" | "a5" | "sticker";

export const QR_STYLES: { id: QrStyle; label: string; swatch: string }[] = [
  { id: "classic", label: "Classic white", swatch: "#FFFFFF" },
  { id: "navy", label: "Temple navy", swatch: "#071C42" },
  { id: "saffron", label: "Saffron", swatch: "#F28C28" },
];

export const QR_SIZES: { id: QrSize; label: string }[] = [
  { id: "a6", label: "A6 card · 105 × 148 mm" },
  { id: "a5", label: "A5 poster · 148 × 210 mm" },
  { id: "sticker", label: "Sticker · 80 × 80 mm" },
];

export function downloadQrPng(code: string, style: QrStyle, showId: boolean): Promise<void> {
  return api.download(withQuery(`${P}/card.png`, { style, showId: showId ? 1 : 0 }), `NityaSamagri-QR-${code}.png`);
}

export function downloadQrPdf(code: string, style: QrStyle, size: QrSize, showId: boolean): Promise<void> {
  return api.download(
    withQuery(`${P}/card.pdf`, { style, size, showId: showId ? 1 : 0 }),
    `NityaSamagri-QR-${code}-${size.toUpperCase()}.pdf`
  );
}

/** The message pre-filled in the WhatsApp share box. */
export function defaultShareMessage(panditName: string, referralUrl: string): string {
  return `Namaste! For your daily pooja samagri, order from Nitya Samagri using my link: ${referralUrl} — ${panditName}`;
}

/** Opens WhatsApp (app or web) with the message ready to send to any contact. */
export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
