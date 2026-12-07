// apps/panditji_DashBoard/components/register/ApplicationSent.tsx
//
// After Submit: the application is with the team. Status, date and number,
// then what happens next (team checks → call → approved, sign in).

import Button from "../ui/Button";
import Icon from "../ui/Icon";
import StatusBadge from "../ui/StatusBadge";
import type { Lang } from "../../lib/i18n";
import { showPhone, type ApplicationReceipt } from "../../lib/register";
import { formatRegisterDate, type RegisterText } from "../../lib/registerText";
import { BRAND, SUPPORT } from "../../lib/theme";

export default function ApplicationSent({ t, lang, receipt }: { t: RegisterText; lang: Lang; receipt: ApplicationReceipt }) {
  const phone = showPhone(receipt.phone);
  const steps = [
    { title: t.next1, text: t.next1b },
    { title: t.next2(phone), text: t.next2b },
    { title: t.next3, text: t.next3b },
  ];

  return (
    <section aria-live="polite" className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-9">
      <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-gold bg-gold-soft text-gold-ink">
        <Icon name="check" size={30} strokeWidth={2.6} />
      </span>
      <div>
        <h2 className="font-display text-[28px] font-semibold leading-tight text-navy sm:text-[30px]">{t.sentTitle}</h2>
        <p className="mt-2 text-[15.5px] leading-relaxed text-slate">{t.sentIntro(receipt.name)}</p>
      </div>

      <dl className="grid overflow-hidden rounded-xl border border-line sm:grid-cols-3">
        <div className="flex flex-col gap-1.5 border-b border-line p-4 sm:border-b-0 sm:border-r">
          <dt className="text-[12.5px] text-muted">{t.status}</dt>
          <dd><StatusBadge tone="saffron">{t.underReview}</StatusBadge></dd>
        </div>
        <div className="flex flex-col gap-1.5 border-b border-line p-4 sm:border-b-0 sm:border-r">
          <dt className="text-[12.5px] text-muted">{t.sentOn}</dt>
          <dd className="text-[15px] font-medium">{formatRegisterDate(receipt.appliedAt, lang)}</dd>
        </div>
        <div className="flex flex-col gap-1.5 p-4">
          <dt className="text-[12.5px] text-muted">{t.mobileNumber}</dt>
          <dd className="num text-[15px] font-medium">{phone}</dd>
        </div>
      </dl>

      <div>
        <h3 className="mb-3 text-[15px] font-bold text-navy">{t.next}</h3>
        <ol className="flex flex-col">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3.5">
              <span className="flex flex-col items-center">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold ${
                    i === 0 ? "bg-saffron text-navy" : "border-[1.5px] border-field font-semibold text-navy"
                  }`}
                >
                  {i + 1}
                </span>
                {i < steps.length - 1 && <span aria-hidden className="w-0.5 flex-1 bg-line" />}
              </span>
              <span className={`flex flex-col gap-0.5 ${i < steps.length - 1 ? "pb-4" : ""}`}>
                <strong className="text-[15px] font-semibold text-navy">{s.title}</strong>
                <span className="text-sm leading-relaxed text-slate">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <Button href="/login" variant="primary" size="lg">{t.checkStatus}</Button>
        <Button href={BRAND.storefrontUrl} variant="ghost" size="lg">{t.visitStore}</Button>
      </div>

      <p className="border-t border-[#EEEFF2] pt-4 text-sm leading-relaxed text-slate">
        {t.questions} <a href={`mailto:${SUPPORT.email}`} className="font-semibold underline">{SUPPORT.email}</a> · {SUPPORT.phone} · {SUPPORT.hours}
      </p>
    </section>
  );
}
