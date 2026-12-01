"use client";

// components/scanner/ScanProgress.jsx — while the list is being read and
// matched. The scan is one request, so the stages move on a timer to show
// what is happening; the screen changes as soon as the answer arrives.

import { useEffect, useState } from "react";
import Icon from "../ui/Icon";

const STAGES = [
  { title: "Reading your list", detail: "Handwriting, print or typed text" },
  { title: "Finding each item in our store", detail: "Fixing spellings · matching names" },
  { title: "Checking sizes and stock", detail: "Only what we actually have" },
];

export default function ScanProgress({ previewUrl, typed, onCancel }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timers = [setTimeout(() => setStage(1), 3500), setTimeout(() => setStage(2), 8000)];
    return () => timers.forEach(clearTimeout);
  }, []);

  const percent = [25, 60, 85][stage];

  return (
    <div className="flex flex-col">
      <div className="site-container py-4 text-center">
        <h1 className="text-base font-semibold" aria-live="polite">
          {typed ? "Reading your typed list…" : "Reading your list…"}
        </h1>
      </div>

      {!typed && (
        <div className="flex justify-center bg-navy-deep px-4 py-6">
          <div className="relative overflow-hidden">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="" className="max-h-[38vh] w-auto max-w-full opacity-80" />
            ) : (
              <div className="flex h-[200px] w-[260px] items-center justify-center bg-navy-soft">
                <Icon name="file" size={48} className="text-slate-light" />
              </div>
            )}
            <span
              aria-hidden="true"
              className="scan-line absolute inset-x-0 h-[3px] bg-gold shadow-[0_0_14px_4px_rgba(214,175,67,0.55)]"
            />
          </div>
        </div>
      )}

      <div className="site-container flex max-w-[560px] flex-col gap-5 py-6">
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[13px] font-semibold">
            <span>{STAGES[stage].title}</span>
            <span>{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Scan progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 bg-mist"
          >
            <div className="h-1.5 bg-gold transition-[width] duration-700" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <ol className="flex flex-col gap-3.5">
          {STAGES.map((s, i) => (
            <li key={s.title} className={`flex items-start gap-3 ${i > stage ? "text-slate" : ""}`}>
              {i < stage ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-success text-white">
                  <Icon name="check" size={14} strokeWidth={3} />
                </span>
              ) : i === stage ? (
                <span aria-hidden="true" className="h-6 w-6 shrink-0 animate-[spin_1s_linear_infinite] rounded-full border-[3px] border-mist border-t-gold" />
              ) : (
                <span aria-hidden="true" className="m-0.5 h-5 w-5 shrink-0 border-2 border-field" />
              )}
              <div>
                <p className="text-[15px] font-semibold">{s.title}</p>
                <p className="text-[13px] text-slate">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="text-[13px] text-slate">Usually takes about 10 seconds.</p>
        <button type="button" onClick={onCancel} className="btn btn-outline">
          Cancel
        </button>
      </div>
    </div>
  );
}
