// apps/panditji_DashBoard/components/qr/QrPoster.tsx
//
// On-screen preview of the QR card, in the chosen style. The PNG and PDF
// downloads are made by the backend from the same layout, so what the
// Pandit sees here is what they print.

import Image from "next/image";
import Skeleton from "../ui/Skeleton";
import type { QrStyle } from "../../lib/qr";
import { BRAND } from "../../lib/theme";

const STYLE: Record<QrStyle, { card: string; accent: string; rule: string }> = {
  classic: { card: "border-gold bg-white text-navy", accent: "bg-gold", rule: "border-gold" },
  navy: { card: "border-gold bg-navy text-white", accent: "bg-gold", rule: "border-gold" },
  saffron: { card: "border-saffron bg-saffron-soft text-navy", accent: "bg-saffron", rule: "border-saffron" },
};

interface QrPosterProps {
  style: QrStyle;
  showId: boolean;
  panditName?: string;
  panditCode?: string;
  /** Object URL of the QR image (lib/qr.ts useQrCodeImage). */
  qrSrc: string | null;
  qrError?: boolean;
  referralUrl?: string;
}

export default function QrPoster({ style, showId, panditName, panditCode, qrSrc, qrError, referralUrl }: QrPosterProps) {
  const s = STYLE[style];
  return (
    <figure
      aria-label="QR card preview"
      className={`flex w-[340px] max-w-full flex-col gap-4 rounded-[18px] border-2 px-6 py-6 text-center shadow-[0_12px_32px_rgba(7,28,66,0.12)] ${s.card}`}
    >
      <div className="flex items-center justify-center gap-2.5">
        <span className="flex rounded-lg bg-white px-1.5 py-1">
          <Image src={BRAND.logoMark} alt="" width={249} height={157} className="h-6 w-auto" />
        </span>
        <span className="text-left leading-tight">
          <span className="block font-display text-[15px] font-bold tracking-[0.1em]">NITYA SAMAGRI</span>
          <span className="block text-[10px] tracking-[0.2em] opacity-80">SINCE 2026</span>
        </span>
      </div>
      <span aria-hidden className={`h-0.5 w-16 self-center rounded ${s.accent}`} />
      <p className="font-display text-2xl font-semibold leading-tight">
        Scan to Shop with
        <br />
        Nitya Samagri
      </p>
      <div className="flex h-[228px] w-[228px] items-center justify-center self-center rounded-[14px] bg-white p-3.5 shadow-[0_2px_10px_rgba(7,28,66,0.08)]">
        {qrSrc ? (
          // Local object URL of the QR from the API — next/image is not needed.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrSrc} alt={referralUrl ? `QR code that opens ${referralUrl}` : "Your QR code"} className="h-full w-full" />
        ) : qrError ? (
          <span className="text-sm text-slate">The QR code could not be loaded. Please refresh the page.</span>
        ) : (
          <Skeleton className="h-full w-full" />
        )}
      </div>
      <figcaption className="flex flex-col gap-0.5">
        <span className="text-xs tracking-[0.12em] opacity-80">RECOMMENDED BY</span>
        <span className="font-display text-[22px] font-semibold">{panditName || "—"}</span>
        {showId && panditCode && <span className="text-[13px] font-semibold tracking-[0.06em]">Referral ID: {panditCode}</span>}
      </figcaption>
      <p className={`border-t border-dashed pt-3 text-xs opacity-90 ${s.rule}`}>Daily pooja essentials, delivered · nityasamagri.in</p>
    </figure>
  );
}
