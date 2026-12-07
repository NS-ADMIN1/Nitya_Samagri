"use client";

// apps/panditji_DashBoard/components/register/ReviewStep.tsx
//
// Step 4: everything entered, each part with an Edit link back to its step,
// what is NOT needed now (bank, UPI, PAN, commission rate), and the two boxes
// to tick. Submit stays off until both are ticked.

import type { FormEvent, ReactNode } from "react";
import Button from "../ui/Button";
import Notice from "../ui/Notice";
import StatusBadge from "../ui/StatusBadge";
import { PRIVACY_URL, TERMS_URL, showPhone, type RegisterForm, type Step } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

interface ReviewStepProps {
  t: RegisterText;
  form: RegisterForm;
  set: (patch: Partial<RegisterForm>) => void;
  /** +91XXXXXXXXXX */
  phone: string;
  hasPhoto: boolean;
  submitting: boolean;
  error?: string;
  onEdit: (step: Step) => void;
  onBack: () => void;
  onSubmit: () => void;
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-navy">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="break-words text-[15px] text-navy">{children}</span>
    </div>
  );
}

function LinkOrText({ href, children }: { href: string; children: ReactNode }) {
  if (!href) return <b>{children}</b>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
      {children}
    </a>
  );
}

export default function ReviewStep({ t, form, set, phone, hasPhoto, submitting, error, onEdit, onBack, onSubmit }: ReviewStepProps) {
  const ready = form.confirmDetails && form.acceptTerms;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (ready && !submitting) onSubmit();
  }

  const edit = (step: Step) => (
    <button type="button" onClick={() => onEdit(step)} className="min-h-[44px] px-1 text-sm font-semibold text-saffron-ink underline">
      {t.edit}
    </button>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8">
      <div>
        <h2 className="font-display text-[26px] font-semibold text-navy sm:text-[28px]">{t.reviewTitle}</h2>
        <p className="mt-1.5 text-[15px] text-slate">{t.reviewIntro}</p>
      </div>

      <Section title={t.mobileNumber} action={<StatusBadge tone="paid">{t.verified}</StatusBadge>}>
        <span className="text-[15px]">
          {showPhone(phone)} <span className="text-muted">· {t.signInWith}</span>
        </span>
      </Section>

      <Section title={t.aboutTitle} action={edit(2)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Row label={t.name}>{form.name.trim()}</Row>
          <Row label={t.experience}>{form.experienceYears} {t.years}</Row>
          <Row label={t.email}>{form.email.trim() || "—"}</Row>
          <Row label={t.photo}>{hasPhoto ? t.added : t.notAdded}</Row>
          <Row label={t.languages} wide>{form.languages.join(", ")}</Row>
          <Row label={t.poojas} wide>
            <span className="mt-1 flex flex-wrap gap-1.5">
              {form.specializations.map((s) => (
                <span key={s} className="rounded-full bg-mist px-3 py-1 text-[13.5px]">{s}</span>
              ))}
            </span>
          </Row>
          {form.bio.trim() && <Row label={t.bio} wide>{form.bio.trim()}</Row>}
        </div>
      </Section>

      <Section title={t.whereTitle} action={edit(3)}>
        <span className="text-[15px] leading-relaxed">
          {form.city.trim()}, {form.state} {form.pin}
          {form.address.trim() && <span className="block text-slate">{form.address.trim()}</span>}
        </span>
      </Section>

      <div className="flex flex-col gap-1.5 rounded-xl border border-saffron-line bg-saffron-soft px-4 py-3.5 text-sm leading-relaxed text-slate">
        <b className="font-semibold text-saffron-ink">{t.notNeeded}</b>
        <span>{t.notNeededText}</span>
      </div>

      <div className="flex flex-col gap-2">
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-[14.5px] leading-relaxed text-navy">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-navy"
            checked={form.confirmDetails}
            onChange={(e) => set({ confirmDetails: e.target.checked })}
          />
          <span>{t.confirmDetails}</span>
        </label>
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 text-[14.5px] leading-relaxed text-navy">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-navy"
            checked={form.acceptTerms}
            onChange={(e) => set({ acceptTerms: e.target.checked })}
          />
          <span>
            {t.acceptBefore}
            <LinkOrText href={TERMS_URL}>{t.terms}</LinkOrText>
            {t.acceptAnd}
            <LinkOrText href={PRIVACY_URL}>{t.privacyPolicy}</LinkOrText>
            {t.acceptAfter}
          </span>
        </label>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEEFF2] pt-5">
        <Button variant="ghost" size="lg" icon="chevronLeft" onClick={onBack} disabled={submitting}>{t.back}</Button>
        <div className="flex flex-col items-end gap-1.5">
          <Button type="submit" variant="gold" size="lg" disabled={!ready} loading={submitting} loadingText={t.submitting}>
            {t.submit}
          </Button>
          {!ready && <span className="text-[13px] text-saffron-ink">{t.tickBoth}</span>}
        </div>
      </div>
    </form>
  );
}
