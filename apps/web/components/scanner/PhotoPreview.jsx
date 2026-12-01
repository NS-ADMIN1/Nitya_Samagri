"use client";

// components/scanner/PhotoPreview.jsx — check the photo (or PDF) before it
// is sent: rotate it, take it again, or choose another. Nothing is uploaded
// until "Scan this list".

import { useRef } from "react";
import Icon from "../ui/Icon";

export default function PhotoPreview({ prepared, previewUrl, busy, notice, onScan, onRotate, onPick, onBack }) {
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const picked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onPick(file);
  };

  return (
    <div className="flex flex-col">
      <div className="site-container flex items-center justify-between py-3">
        <button type="button" onClick={onBack} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold">
          <Icon name="chevronLeft" size={18} />
          Back
        </button>
        <h1 className="text-base font-semibold">Check your photo</h1>
        <span className="w-14" />
      </div>

      <div className="flex flex-col items-center gap-4 bg-navy-deep px-4 py-6">
        {prepared.kind === "pdf" ? (
          <div className="flex w-full max-w-[320px] flex-col items-center gap-3 rounded-md bg-white p-6 text-center">
            <Icon name="file" size={44} className="text-navy" />
            <p className="break-all text-sm font-semibold">{prepared.name}</p>
            <p className="text-[13px] text-slate">PDF · the whole document is read</p>
          </div>
        ) : previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Your list" className="max-h-[52vh] w-auto max-w-full border-2 border-gold object-contain" />
        ) : (
          <div className="flex h-[240px] w-full max-w-[320px] items-center justify-center rounded-md bg-navy-soft text-sm text-slate-light">
            Preview not available in this browser — it can still be read.
          </div>
        )}

        <div className="flex gap-2">
          {prepared.canRotate && (
            <button
              type="button"
              disabled={busy}
              onClick={onRotate}
              className="flex min-h-[52px] min-w-[72px] flex-col items-center justify-center gap-1 text-xs font-medium text-white disabled:opacity-50"
            >
              <Icon name="rotate" size={22} />
              Rotate
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => cameraRef.current?.click()}
            className="flex min-h-[52px] min-w-[72px] flex-col items-center justify-center gap-1 text-xs font-medium text-white disabled:opacity-50"
          >
            <Icon name="camera" size={22} />
            Retake
          </button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={picked} />
        <input ref={galleryRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={picked} />
      </div>

      <div className="site-container flex max-w-[560px] flex-col gap-3 py-5">
        {notice}
        <button type="button" disabled={busy} onClick={onScan} className="btn btn-gold min-h-[52px]">
          <Icon name="scan" size={20} />
          Scan this list
        </button>
        <button type="button" disabled={busy} onClick={() => galleryRef.current?.click()} className="btn btn-outline">
          Choose another photo
        </button>
        <p className="text-center text-xs text-slate">Your photo is used only to read this list.</p>
      </div>
    </div>
  );
}
