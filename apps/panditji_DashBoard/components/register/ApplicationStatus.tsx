"use client";

// apps/panditji_DashBoard/components/register/ApplicationStatus.tsx
//
// Where a mobile number stands, when it can't (or no longer needs to) fill
// the registration form. Shown by /register after step 1, and by the sign-in
// card when an applicant tries to sign in before approval.
//   pending        → under review, with the date it was sent
//   declined       → not approved, with the team's note
//   partner        → already a partner: sign in
//   other_account  → the number belongs to a customer or staff account

import Button from "../ui/Button";
import Icon, { type IconName } from "../ui/Icon";
import type { Lang } from "../../lib/i18n";
import type { NumberStatus } from "../../lib/register";
import { formatRegisterDate, type RegisterText } from "../../lib/registerText";
import { SUPPORT } from "../../lib/theme";

export type ApplicationState = Exclude<NumberStatus, "new">;

interface ApplicationStatusProps {
  t: RegisterText;
  lang: Lang;
  state: ApplicationState;
  appliedAt?: string;
  reason?: string;
  /** "Use another number" (registration) / "Change number" (sign-in). */
  onBack?: () => void;
  backLabel?: string;
  /** Show the "Sign in" button (hidden when already on the sign-in page). */
  showSignIn?: boolean;
}

const LOOK: Record<ApplicationState, { icon: IconName; circle: string }> = {
  pending: { icon: "clock", circle: "bg-saffron-soft text-saffron-ink" },
  declined: { icon: "alert", circle: "bg-danger-soft text-danger" },
  partner: { icon: "checkCircle", circle: "bg-paid-soft text-paid" },
  other_account: { icon: "info", circle: "bg-mist text-navy" },
};

export default function ApplicationStatus({ t, lang, state, appliedAt, reason, onBack, backLabel, showSignIn = true }: ApplicationStatusProps) {
  const look = LOOK[state];
  const support = `mailto:${SUPPORT.email}?subject=${encodeURIComponent("Pandit partner application")}`;

  const title =
    state === "pending" ? t.pendingTitle : state === "declined" ? t.declinedTitle : state === "partner" ? t.partnerTitle : t.inUseTitle;

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-7"
      lang={lang}
    >
      <span className={`flex h-12 w-12 items-center justify-center rounded-full ${look.circle}`}>
        <Icon name={look.icon} size={24} />
      </span>
      <h2 className="font-display text-[24px] font-semibold leading-snug text-navy">{title}</h2>

      {state === "pending" && <p className="text-[15px] leading-relaxed text-slate">{t.pendingText(formatRegisterDate(appliedAt, lang))}</p>}

      {state === "declined" && reason && (
        <div className="rounded-xl border border-line bg-offwhite px-4 py-3 text-sm leading-relaxed text-navy">
          <span className="mb-0.5 block text-[12.5px] text-muted">{t.teamNote}</span>
          {reason}
        </div>
      )}

      {state === "partner" && <p className="text-[15px] leading-relaxed text-slate">{t.partnerText}</p>}
      {state === "other_account" && <p className="text-[15px] leading-relaxed text-slate">{t.inUseText}</p>}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {state === "partner" && showSignIn && (
          <Button href="/login" variant="gold" size="lg">{t.signInInstead}</Button>
        )}
        {(state === "declined" || state === "pending" || state === "other_account") && (
          <Button href={support} variant={state === "declined" ? "primary" : "ghost"} size="lg" icon="mail">
            {t.talkToTeam}
          </Button>
        )}
        {onBack && (
          <Button variant="ghost" size="lg" onClick={onBack}>{backLabel || t.useAnother}</Button>
        )}
      </div>

      <p className="text-[13.5px] text-slate">
        {t.questions} <a href={`mailto:${SUPPORT.email}`} className="font-semibold underline">{SUPPORT.email}</a> · {SUPPORT.phone}
      </p>
    </section>
  );
}
