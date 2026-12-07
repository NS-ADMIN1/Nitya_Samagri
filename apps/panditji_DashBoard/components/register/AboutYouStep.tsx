"use client";

// apps/panditji_DashBoard/components/register/AboutYouStep.tsx
//
// Step 2: photo (optional), name, email (optional), years of experience,
// languages, poojas and a few words (optional). The choices are the same
// lists as My Profile (lib/profile.ts), plus "+ Other".

import type { FormEvent } from "react";
import Button from "../ui/Button";
import ChipPicker from "../ui/ChipPicker";
import { Field, Input, Textarea } from "../ui/Field";
import Notice from "../ui/Notice";
import PhotoPicker from "./PhotoPicker";
import { LANGUAGE_OPTIONS, SPECIALIZATION_OPTIONS } from "../../lib/profile";
import { BIO_MAX, type FieldErrors, type RegisterForm } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

interface AboutYouStepProps {
  t: RegisterText;
  form: RegisterForm;
  set: (patch: Partial<RegisterForm>) => void;
  errors: FieldErrors;
  photo: File | null;
  onPhoto: (file: File | null) => void;
  photoChooseAgain?: boolean;
  onBack: () => void;
  onNext: () => void;
}

export default function AboutYouStep({ t, form, set, errors, photo, onPhoto, photoChooseAgain, onBack, onNext }: AboutYouStepProps) {
  function submit(e: FormEvent) {
    e.preventDefault();
    onNext();
  }

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8">
      <div>
        <h2 className="font-display text-[26px] font-semibold text-navy sm:text-[28px]">{t.aboutTitle}</h2>
        <p className="mt-1.5 text-[15px] text-slate">{t.aboutIntro}</p>
      </div>

      <PhotoPicker t={t} file={photo} onChange={onPhoto} error={errors.photo} chooseAgain={photoChooseAgain} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="reg-name" label={`${t.fullName} *`} error={errors.name} helper={t.fullNameHint} className="sm:col-span-2">
          <Input id="reg-name" autoComplete="name" maxLength={60} value={form.name} invalid={!!errors.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field id="reg-email" label={`${t.email} ${t.optional}`} error={errors.email} helper={t.emailHint}>
          <Input id="reg-email" type="email" autoComplete="email" value={form.email} invalid={!!errors.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field id="reg-exp" label={`${t.experience} *`} error={errors.experienceYears} helper={t.years}>
          <Input
            id="reg-exp"
            inputMode="numeric"
            maxLength={2}
            value={form.experienceYears}
            invalid={!!errors.experienceYears}
            onChange={(e) => set({ experienceYears: e.target.value.replace(/\D/g, "").slice(0, 2) })}
          />
        </Field>
      </div>

      <ChipPicker
        id="reg-languages"
        label={`${t.languages} *`}
        aside={t.selected(form.languages.length)}
        options={LANGUAGE_OPTIONS}
        value={form.languages}
        onChange={(languages) => set({ languages })}
        large
        other={{ button: t.other, placeholder: t.otherLanguage, add: t.add, cancel: t.cancel, maxLength: 40 }}
        error={errors.languages}
      />

      <ChipPicker
        id="reg-poojas"
        label={`${t.poojas} *`}
        aside={t.selected(form.specializations.length)}
        options={SPECIALIZATION_OPTIONS}
        value={form.specializations}
        onChange={(specializations) => set({ specializations })}
        large
        other={{ button: t.other, placeholder: t.otherPooja, add: t.add, cancel: t.cancel, maxLength: 60 }}
        error={errors.specializations}
      />

      <Field id="reg-bio" label={`${t.bio} ${t.optional}`} error={errors.bio} helper={`${form.bio.length} / ${BIO_MAX}`}>
        <Textarea id="reg-bio" rows={3} maxLength={BIO_MAX} value={form.bio} invalid={!!errors.bio} onChange={(e) => set({ bio: e.target.value })} />
      </Field>

      <Notice tone="info">
        <b>{t.whyWeAsk}.</b> {t.whyWeAskText}
      </Notice>

      {hasErrors && <Notice tone="error">{t.errFix}</Notice>}

      <div className="flex justify-between gap-3 border-t border-[#EEEFF2] pt-5">
        <Button variant="ghost" size="lg" icon="chevronLeft" onClick={onBack}>{t.back}</Button>
        <Button type="submit" variant="gold" size="lg" iconRight="arrowRight">{t.continue}</Button>
      </div>
    </form>
  );
}
