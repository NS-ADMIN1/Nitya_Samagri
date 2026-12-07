"use client";

// apps/panditji_DashBoard/components/register/WhereYouServeStep.tsx
//
// Step 3: city, state, PIN code and (optional) address. Only the team sees
// the address; families and customers only ever see the city.

import type { FormEvent } from "react";
import Button from "../ui/Button";
import { Field, Input, Select, Textarea } from "../ui/Field";
import Notice from "../ui/Notice";
import { INDIAN_STATES } from "../../lib/profile";
import type { FieldErrors, RegisterForm } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

interface WhereYouServeStepProps {
  t: RegisterText;
  form: RegisterForm;
  set: (patch: Partial<RegisterForm>) => void;
  errors: FieldErrors;
  onBack: () => void;
  onNext: () => void;
}

export default function WhereYouServeStep({ t, form, set, errors, onBack, onNext }: WhereYouServeStepProps) {
  function submit(e: FormEvent) {
    e.preventDefault();
    onNext();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8">
      <div>
        <h2 className="font-display text-[26px] font-semibold text-navy sm:text-[28px]">{t.whereTitle}</h2>
        <p className="mt-1.5 text-[15px] text-slate">{t.whereIntro}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="reg-city" label={`${t.city} *`} error={errors.city}>
          <Input id="reg-city" autoComplete="address-level2" maxLength={60} value={form.city} invalid={!!errors.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
        <Field id="reg-state" label={`${t.state} *`} error={errors.state}>
          <Select
            id="reg-state"
            value={form.state}
            aria-invalid={errors.state ? true : undefined}
            className={errors.state ? "!border-danger" : ""}
            onChange={(e) => set({ state: e.target.value })}
          >
            <option value="">{t.chooseState}</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field id="reg-pin" label={`${t.pin} *`} error={errors.pin} helper={t.pinHint}>
          <Input
            id="reg-pin"
            inputMode="numeric"
            autoComplete="postal-code"
            value={form.pin}
            invalid={!!errors.pin}
            onChange={(e) => set({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) })}
          />
        </Field>
        <Field id="reg-address" label={`${t.address} ${t.optional}`} helper={t.addressHint} className="sm:col-span-2">
          <Textarea id="reg-address" rows={3} maxLength={300} autoComplete="street-address" value={form.address} onChange={(e) => set({ address: e.target.value })} />
        </Field>
      </div>

      <Notice tone="info" icon="lock">{t.privacy}</Notice>

      {Object.keys(errors).length > 0 && <Notice tone="error">{t.errFix}</Notice>}

      <div className="flex justify-between gap-3 border-t border-[#EEEFF2] pt-5">
        <Button variant="ghost" size="lg" icon="chevronLeft" onClick={onBack}>{t.back}</Button>
        <Button type="submit" variant="gold" size="lg" iconRight="arrowRight">{t.reviewDetails}</Button>
      </div>
    </form>
  );
}
