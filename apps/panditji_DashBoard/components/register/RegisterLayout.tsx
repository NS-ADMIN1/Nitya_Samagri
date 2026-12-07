// apps/panditji_DashBoard/components/register/RegisterLayout.tsx
//
// The frame of /register. Computer: navy brand panel on the left (the step
// list while filling the form, a thank-you once it is sent) and the form on
// the right. Phone: a small navy header, then "Step n of 4" with a progress bar.

import type { ReactNode } from "react";
import Image from "next/image";
import BrandMandala from "../layout/BrandMandala";
import Icon from "../ui/Icon";
import StepList from "./StepList";
import type { Lang } from "../../lib/i18n";
import type { Step } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";
import { BRAND, SUPPORT } from "../../lib/theme";

interface RegisterLayoutProps {
  t: RegisterText;
  lang: Lang;
  onLang: (lang: Lang) => void;
  /** The step being filled, or "done" once the form is sent (and for the status screens). */
  step: Step | "done";
  /** What was entered on finished steps, shown in the step list. */
  done?: Partial<Record<Step, string>>;
  children: ReactNode;
}

function LangSwitch({ lang, onLang, onDark, label }: { lang: Lang; onLang: (l: Lang) => void; onDark?: boolean; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5">
      {(["en", "hi"] as Lang[]).map((l) => {
        const on = lang === l;
        const look = onDark
          ? on ? "border-gold bg-gold text-navy" : "border-white/40 bg-transparent text-white hover:border-gold"
          : on ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy";
        return (
          <button
            key={l}
            type="button"
            lang={l}
            aria-pressed={on}
            onClick={() => onLang(l)}
            className={`h-8 rounded-full border px-3 text-[13px] font-medium ${look}`}
          >
            {l === "en" ? (onDark ? "EN" : "English") : onDark ? "हिं" : "हिन्दी"}
          </button>
        );
      })}
    </div>
  );
}

export default function RegisterLayout({ t, lang, onLang, step, done, children }: RegisterLayoutProps) {
  // The step being filled; null once the form is sent.
  const current: Step | null = step === "done" ? null : step;

  return (
    <div className="flex min-h-screen flex-col bg-offwhite font-sans text-navy lg:flex-row" lang={lang}>
      {/* Phone: compact header */}
      <header className="flex items-center justify-between gap-3 bg-navy px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <span className="flex rounded-[9px] bg-white px-1.5 py-1">
            <Image src={BRAND.logoMark} alt={BRAND.name} width={249} height={157} className="h-6 w-auto" priority />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-sm font-bold tracking-[0.08em]">NITYA SAMAGRI</span>
            <span className="text-xs text-gold">{t.portal}</span>
          </span>
        </div>
        <LangSwitch lang={lang} onLang={onLang} onDark label={t.language} />
      </header>

      {/* Computer: brand panel */}
      <aside className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-navy px-12 py-12 text-white lg:flex lg:w-[42%] lg:max-w-[600px] lg:shrink-0">
        <BrandMandala />
        <div className="relative flex items-center gap-3.5">
          <span className="flex rounded-xl bg-white px-2.5 py-2">
            <Image src={BRAND.logoMark} alt={BRAND.name} width={249} height={157} className="h-9 w-auto" priority />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-xl font-bold tracking-[0.08em]">NITYA SAMAGRI</span>
            <span className="text-[13px] tracking-[0.04em] text-gold">{t.portal}</span>
          </span>
        </div>

        {current ? (
          <div className="relative flex max-w-[480px] flex-col gap-7">
            <div className="flex flex-col gap-3.5">
              <h1 className="font-display text-[38px] font-semibold leading-[1.15] text-white">
                {t.title}
                <br />
                <span className="text-gold">{t.subtitle}</span>
              </h1>
              {current === 1 && <p className="text-base leading-relaxed text-[#DDE2EE]">{t.intro}</p>}
            </div>
            <StepList t={t} current={current} done={done} />
            {current === 1 && (
              <p className="flex items-start gap-3 rounded-xl border border-gold/35 px-4 py-3.5 text-sm leading-relaxed text-[#DDE2EE]">
                <Icon name="info" size={20} className="mt-0.5 text-gold" />
                {t.needNote}
              </p>
            )}
          </div>
        ) : (
          <div className="relative flex max-w-[480px] flex-col gap-4">
            <h1 className="font-display text-[40px] font-semibold leading-[1.15] text-white">
              {t.thanksTitle}
              <br />
              <span className="text-gold">{t.thanksLine}</span>
            </h1>
            <p className="text-base leading-relaxed text-[#DDE2EE]">{t.thanksText}</p>
          </div>
        )}

        <p className="relative text-[13px] text-[#C9D1E4]">Since 2026 · Noida, Uttar Pradesh · {SUPPORT.email}</p>
      </aside>

      <main className="flex flex-1 justify-center px-4 pb-12 pt-5 sm:px-6 lg:px-10 lg:py-14">
        <div className="flex w-full max-w-[640px] flex-col gap-5">
          {current && (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold uppercase tracking-[0.02em] text-saffron-ink">{t.stepOf(current)}</span>
                <span className="hidden lg:block">
                  <LangSwitch lang={lang} onLang={onLang} label={t.language} />
                </span>
                <span className="text-[13px] text-muted lg:hidden">{t.steps[current - 1].title}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className="h-full rounded-full bg-gold transition-[width]" style={{ width: `${current * 25}%` }} />
              </div>
            </>
          )}
          {!current && (
            <span className="hidden justify-end lg:flex">
              <LangSwitch lang={lang} onLang={onLang} label={t.language} />
            </span>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
