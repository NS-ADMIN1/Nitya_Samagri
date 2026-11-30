"use client";

// apps/panditji_DashBoard/components/profile/PersonalForm.tsx
//
// Personal details: name, email, experience, address, city, state, PIN,
// languages and specialisations. The mobile number is the sign-in number,
// so it is changed through support. Save is only on when something changed.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Button from "../ui/Button";
import { Field, Input, Select, Textarea } from "../ui/Field";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import { INDIAN_STATES, LANGUAGE_OPTIONS, PIN_PATTERN, SPECIALIZATION_OPTIONS, updateProfile, type Profile, type ProfileUpdate } from "../../lib/profile";
import { isEmail } from "../../lib/panditAuth";
import { SUPPORT } from "../../lib/theme";

type FormState = {
  name: string;
  email: string;
  experienceYears: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  languages: string[];
  specializations: string[];
};

function fromProfile(p: Profile): FormState {
  return {
    name: p.name || "",
    email: p.email || "",
    experienceYears: p.experienceYears !== undefined ? String(p.experienceYears) : "",
    address: p.address || "",
    city: p.city || "",
    state: p.state || "",
    pin: p.pin || "",
    languages: p.languages || [],
    specializations: p.specializations || [],
  };
}

function validate(f: FormState): Partial<Record<keyof FormState, string>> {
  const e: Partial<Record<keyof FormState, string>> = {};
  if (f.name.trim().length < 3) e.name = "Enter your full name.";
  if (f.email.trim() && !isEmail(f.email)) e.email = "Enter a valid email address.";
  if (!f.city.trim()) e.city = "Enter your city.";
  if (f.pin && !PIN_PATTERN.test(f.pin)) e.pin = "PIN code is 6 digits.";
  if (f.experienceYears && Number(f.experienceYears) > 80) e.experienceYears = "Check the number of years.";
  return e;
}

function ChipPicker({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const on = value.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== opt) : [...value, opt])}
              className={`h-9 rounded-full border px-3.5 text-[13px] font-medium ${on ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function PersonalForm({ profile }: { profile: Profile }) {
  const toast = useToast();
  const base = useMemo(() => fromProfile(profile), [profile]);
  const [form, setForm] = useState<FormState>(base);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState("");

  // When fresh data arrives (after saving), start from it.
  useEffect(() => setForm(base), [base]);

  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const errors = tried ? validate(form) : {};
  const set = (patch: Partial<FormState>) => { setForm((f) => ({ ...f, ...patch })); setServerError(""); };

  async function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.keys(validate(form)).length) return;
    const update: ProfileUpdate = {
      name: form.name.trim(),
      email: form.email.trim() || undefined,
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state,
      pin: form.pin || undefined,
      experienceYears: form.experienceYears ? Number(form.experienceYears) : undefined,
      languages: form.languages,
      specializations: form.specializations,
    };
    setSaving(true);
    try {
      await updateProfile(update);
      setTried(false);
      toast(form.name.trim() !== base.name ? "Saved · your new name will be checked against your bank account" : "Profile saved");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "We could not save your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pf-name" label="Full name" error={errors.name} helper="Name changes are checked against your bank account.">
          <Input id="pf-name" autoComplete="name" value={form.name} invalid={!!errors.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field
          id="pf-phone"
          label="Mobile number"
          helper={
            <span className="flex flex-wrap items-center gap-2">
              {profile.phoneVerified && <span className="inline-flex items-center gap-1 font-medium text-paid"><Icon name="checkCircle" size={15} />Verified · used for OTP sign-in</span>}
              <a href={`mailto:${SUPPORT.email}?subject=${encodeURIComponent("Change my mobile number")}`} className="font-semibold underline">Change via support</a>
            </span>
          }
        >
          <Input id="pf-phone" readOnly value={profile.phone} />
        </Field>
        <Field
          id="pf-email"
          label="Email address"
          error={errors.email}
          helper={form.email.trim() && form.email.trim() === (profile.email || "") && profile.emailVerified ? (
            <span className="inline-flex items-center gap-1 font-medium text-paid"><Icon name="checkCircle" size={15} />Verified</span>
          ) : "A new email address is verified with a code before it is used."}
        >
          <Input id="pf-email" type="email" autoComplete="email" value={form.email} invalid={!!errors.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field id="pf-exp" label="Experience (years)" error={errors.experienceYears}>
          <Input id="pf-exp" inputMode="numeric" value={form.experienceYears} invalid={!!errors.experienceYears} onChange={(e) => set({ experienceYears: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
        </Field>
      </div>

      <Field id="pf-address" label="Address">
        <Textarea id="pf-address" rows={2} autoComplete="street-address" value={form.address} onChange={(e) => set({ address: e.target.value })} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="pf-city" label="City" error={errors.city}>
          <Input id="pf-city" autoComplete="address-level2" value={form.city} invalid={!!errors.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
        <Field id="pf-state" label="State">
          <Select id="pf-state" value={form.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">Choose state</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field id="pf-pin" label="PIN code" error={errors.pin}>
          <Input id="pf-pin" inputMode="numeric" autoComplete="postal-code" value={form.pin} invalid={!!errors.pin} onChange={(e) => set({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} />
        </Field>
      </div>

      <ChipPicker label="Languages you perform pooja in" options={LANGUAGE_OPTIONS} value={form.languages} onChange={(languages) => set({ languages })} />
      <ChipPicker label="Specialisation" options={SPECIALIZATION_OPTIONS} value={form.specializations} onChange={(specializations) => set({ specializations })} />

      {serverError && <Notice tone="error">{serverError}</Notice>}

      <div className="flex flex-wrap items-center gap-3 border-t border-[#EEEFF2] pt-5">
        <Button type="submit" variant="gold" loading={saving} loadingText="Saving…" disabled={!dirty}>Save changes</Button>
        <Button variant="ghost" onClick={() => { setForm(base); setTried(false); setServerError(""); }} disabled={!dirty || saving}>Discard changes</Button>
        {dirty && <StatusBadge tone="saffron">Unsaved changes</StatusBadge>}
      </div>
    </form>
  );
}
