"use client";

// apps/panditji_DashBoard/components/qr/QrStyleOptions.tsx
//
// Choices for the QR card: style (classic white, temple navy, saffron), print
// size for the PDF, and whether to print the referral ID.

import { Checkbox } from "../ui/Field";
import { QR_SIZES, QR_STYLES, type QrSize, type QrStyle } from "../../lib/qr";

interface QrStyleOptionsProps {
  style: QrStyle;
  size: QrSize;
  showId: boolean;
  onStyle: (style: QrStyle) => void;
  onSize: (size: QrSize) => void;
  onShowId: (show: boolean) => void;
}

const CHIP = "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium";

export default function QrStyleOptions({ style, size, showId, onStyle, onSize, onShowId }: QrStyleOptionsProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Card style</span>
        <div role="group" aria-label="Card style" className="flex flex-wrap gap-2">
          {QR_STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={style === s.id}
              onClick={() => onStyle(s.id)}
              className={`${CHIP} ${style === s.id ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
            >
              <span aria-hidden className="h-3.5 w-3.5 rounded-full border border-field" style={{ background: s.swatch }} />
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Print size (PDF)</span>
        <div role="group" aria-label="Print size" className="flex flex-wrap gap-2">
          {QR_SIZES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={size === s.id}
              onClick={() => onSize(s.id)}
              className={`${CHIP} ${size === s.id ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <Checkbox label="Show my referral ID on the card" checked={showId} onChange={(e) => onShowId(e.target.checked)} />
    </div>
  );
}
