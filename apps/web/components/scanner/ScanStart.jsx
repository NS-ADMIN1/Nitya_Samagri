"use client";

// components/scanner/ScanStart.jsx — the scanner's first screen: take a
// photo, upload a photo or PDF, or type the list. "Take a photo" opens the
// phone's own camera through a file input, so no camera permission is asked.

import { useRef } from "react";
import Link from "next/link";
import { Kalam } from "next/font/google";
import Icon from "../ui/Icon";

const handwriting = Kalam({ subsets: ["latin", "devanagari"], weight: "400", display: "swap" });

const STEPS = [
  ["Snap your list.", "Handwritten or printed, in English, Hinglish or Hindi."],
  ["Pick a size for each item.", "You only see sizes we actually stock."],
  ["Choose a brand and add.", "One item, a few, or the whole list."],
];

export default function ScanStart({ loggedIn, saved, notice, onPick, onType, onResume, onStartOver }) {
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  const picked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same file again still works
    if (file) onPick(file);
  };

  return (
    <div className="flex flex-col">
      <section className="bg-navy text-white">
        <div className="site-container grid gap-8 py-8 md:grid-cols-[1.1fr_0.9fr] md:items-center md:py-14">
          <div className="flex flex-col gap-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">AI list scanner</p>
            <h1 className="font-serif text-[32px] font-semibold leading-tight md:text-[44px]">Got a pooja list? Just scan it.</h1>
            <p className="max-w-[520px] text-[15px] leading-relaxed text-slate-light md:text-base">
              Snap your handwritten or printed list. We find each item in our store and ask which size you need.
            </p>

            {saved && (
              <div className="flex flex-col gap-3 rounded-md border border-gold bg-navy-soft p-4">
                <p className="text-[15px] font-semibold">Continue your list?</p>
                <p className="text-sm text-slate-light">
                  {saved.items.filter((i) => !i.removed).length} items saved on this device.
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button type="button" onClick={onResume} className="btn btn-gold">
                    Continue
                  </button>
                  <button type="button" onClick={onStartOver} className="btn btn-outline-light">
                    Start over
                  </button>
                </div>
              </div>
            )}

            {notice}

            {loggedIn ? (
              <div className="mt-1 flex flex-col gap-2.5 sm:max-w-[420px]">
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={picked} />
                <input ref={galleryRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={picked} />
                <button type="button" onClick={() => cameraRef.current?.click()} className="btn btn-gold">
                  <Icon name="camera" size={20} />
                  Take a photo
                </button>
                <button type="button" onClick={() => galleryRef.current?.click()} className="btn btn-outline-light">
                  <Icon name="image" size={20} />
                  Upload photo or PDF
                </button>
                <button type="button" onClick={onType} className="min-h-[44px] self-center text-sm font-medium text-white underline underline-offset-4">
                  Type your list instead
                </button>
              </div>
            ) : (
              <div className="mt-1 flex flex-col gap-2.5 sm:max-w-[420px]">
                <Link href="/login?next=/scan-list" className="btn btn-gold">
                  Log in to scan your list
                </Link>
                <p className="text-sm text-slate-light">A quick OTP login — your list and cart are then saved to your account.</p>
              </div>
            )}
          </div>

          <div
            aria-hidden="true"
            className="mx-auto w-[260px] -rotate-2 bg-[#FFFDF5] px-5 py-4 text-[#2B3A67] shadow-elevated md:w-[300px]"
            style={{ backgroundImage: "repeating-linear-gradient(#FFFDF5 0 29px, #D9E2F2 29px 30px)" }}
          >
            <p className={`${handwriting.className} whitespace-pre-line text-[20px] leading-[30px]`}>
              {"Pooja saman\n1. Desi ghee 1 kg\n2. Kapoor\n3. Agarbati\n4. Sarso tel"}
            </p>
          </div>
        </div>
      </section>

      <section className="site-container grid gap-8 py-8 md:grid-cols-2 md:py-12">
        <div className="flex flex-col gap-4">
          <h2 className="heading-display text-[22px] md:text-[26px]">How it works</h2>
          <ol className="flex flex-col gap-3.5">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center bg-navy text-[13px] font-bold text-gold">{i + 1}</span>
                <p className="text-sm leading-relaxed">
                  <b>{title}</b> {text}
                </p>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-col gap-3 self-start">
          <div className="flex items-start gap-3 rounded-md bg-mist p-4">
            <Icon name="shield" size={22} className="text-success" />
            <p className="text-[13px] leading-relaxed text-slate">
              The AI only reads your list. Every product, size, price and stock status you see comes straight from our
              store. Your photo is used only to read the list and is not kept.
            </p>
          </div>
          <p className="text-[13px] text-slate">For a clear scan: good light · flat paper · one list per photo</p>
        </div>
      </section>
    </div>
  );
}
