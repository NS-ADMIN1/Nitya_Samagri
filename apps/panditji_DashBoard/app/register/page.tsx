"use client";

// apps/panditji_DashBoard/app/register/page.tsx
//
// /register — a new Pandit applies to become a partner (no sign-in needed).
//   1. Verify mobile (Firebase OTP) → the backend says whether the number can apply
//   2. About you   3. Where you serve   4. Review & submit
//   → "Application received". The team approves it in the admin panel, then
//     the Pandit signs in on /login with the same number.
// Answers are kept in this browser tab (lib/register.ts) so a reload doesn't
// lose them. English or Hindi, the same choice as the sign-in page.
// Already signed-in Pandits go straight to the dashboard.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AboutYouStep from "../../components/register/AboutYouStep";
import ApplicationSent from "../../components/register/ApplicationSent";
import ApplicationStatus from "../../components/register/ApplicationStatus";
import RegisterLayout from "../../components/register/RegisterLayout";
import ReviewStep from "../../components/register/ReviewStep";
import VerifyMobileStep from "../../components/register/VerifyMobileStep";
import WhereYouServeStep from "../../components/register/WhereYouServeStep";
import Button from "../../components/ui/Button";
import StatusBadge from "../../components/ui/StatusBadge";
import { currentFirebaseUser, freshIdToken, signOutFirebase } from "../../lib/firebase";
import { getSavedLang, saveLang, type Lang } from "../../lib/i18n";
import { isPanditAuthed } from "../../lib/panditAuth";
import {
  EMPTY_FORM,
  FIELD_STEP,
  RegisterError,
  checkAboutYou,
  checkPhoto,
  checkWhereYouServe,
  clearDraft,
  loadDraft,
  saveDraft,
  showPhone,
  statusFromError,
  submitApplication,
  type ApplicationReceipt,
  type FieldErrors,
  type NumberCheck,
  type RegisterForm,
  type Step,
} from "../../lib/register";
import { REGISTER_TEXT } from "../../lib/registerText";

type View =
  | { kind: "form" }
  | { kind: "status"; check: NumberCheck }
  | { kind: "sent"; receipt: ApplicationReceipt };

export default function RegisterPage() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>({ kind: "form" });
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<RegisterForm>(EMPTY_FORM);
  /** The verified number, +91XXXXXXXXXX ("" until step 1 is done). */
  const [phone, setPhone] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoAgain, setPhotoAgain] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [verifyNotice, setVerifyNotice] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const t = REGISTER_TEXT[lang];

  // Start: signed-in Pandits go to the dashboard; otherwise pick up the draft.
  // The verified number is only reused if Firebase still has it signed in.
  useEffect(() => {
    if (isPanditAuthed()) {
      router.replace("/dashboard");
      return undefined;
    }
    setLang(getSavedLang());
    let cancelled = false;
    (async () => {
      const draft = loadDraft();
      if (draft) {
        setForm(draft.form);
        setPhotoAgain(!!draft.hadPhoto);
        if (draft.phone && draft.step > 1) {
          const user = await currentFirebaseUser();
          if (!cancelled && user?.phoneNumber === draft.phone) {
            setPhone(draft.phone);
            setStep(draft.step);
          }
        }
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Keep the answers in this tab while the form is being filled.
  useEffect(() => {
    if (!ready || view.kind !== "form") return;
    saveDraft({ form, step, phone: phone || undefined, hadPhoto: !!photo || photoAgain });
  }, [ready, view.kind, form, step, phone, photo, photoAgain]);

  function chooseLang(next: Lang) {
    setLang(next);
    saveLang(next);
  }

  function go(next: Step) {
    setStep(next);
    setSubmitError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function set(patch: Partial<RegisterForm>) {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(patch) as (keyof RegisterForm)[]) delete next[key];
      return next;
    });
  }

  function choosePhoto(file: File | null) {
    setPhotoAgain(false);
    const problem = file ? checkPhoto(file, t) : null;
    if (problem) {
      setErrors((e) => ({ ...e, photo: problem }));
      return;
    }
    setPhoto(file);
    setErrors((e) => {
      const next = { ...e };
      delete next.photo;
      return next;
    });
  }

  function nextFromAbout() {
    const found = checkAboutYou(form, t);
    if (errors.photo) found.photo = errors.photo;
    setErrors(found);
    if (!Object.keys(found).length) go(3);
  }

  function nextFromWhere() {
    const found = checkWhereYouServe(form, t);
    setErrors(found);
    if (!Object.keys(found).length) go(4);
  }

  /** Back to step 1 for another number; the answers stay. */
  async function switchNumber() {
    await signOutFirebase();
    setPhone("");
    setView({ kind: "form" });
    go(1);
  }

  function verifyAgain() {
    setPhone("");
    setVerifyNotice(t.errVerifyAgain);
    go(1);
  }

  async function submit() {
    setSubmitError("");
    setSubmitting(true);
    try {
      const idToken = await freshIdToken();
      if (!idToken) return verifyAgain();
      const receipt = await submitApplication(idToken, form, photo);
      await signOutFirebase();
      clearDraft();
      setView({ kind: "sent", receipt });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      const status = statusFromError(err);
      if (status && status !== "new" && err instanceof RegisterError) {
        await signOutFirebase();
        setView({ kind: "status", check: { phone, status, appliedAt: err.details?.appliedAt, reason: err.details?.reason } });
        return;
      }
      if (err instanceof RegisterError) {
        if (err.status === 401) return verifyAgain();
        const fields = Object.keys(err.fieldErrors) as (keyof FieldErrors)[];
        if (fields.length) {
          setErrors(err.fieldErrors);
          go(Math.min(...fields.map((f) => FIELD_STEP[f])) as Step);
          return;
        }
        setSubmitError(err.message);
        return;
      }
      setSubmitError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return <div role="status" className="flex min-h-screen items-center justify-center bg-offwhite font-sans text-sm text-slate">…</div>;
  }

  const done: Partial<Record<Step, string>> = {
    ...(phone ? { 1: `${showPhone(phone)} · ${t.verified}` } : {}),
    ...(form.name.trim() ? { 2: `${form.name.trim()}${form.experienceYears ? ` · ${form.experienceYears} ${t.years}` : ""}` } : {}),
    ...(form.city.trim() ? { 3: [form.city.trim(), form.state].filter(Boolean).join(", ") } : {}),
  };

  const layoutStep = view.kind === "sent" ? "done" : view.kind === "status" ? 1 : step;

  return (
    <RegisterLayout t={t} lang={lang} onLang={chooseLang} step={layoutStep} done={done}>
      {view.kind === "sent" && <ApplicationSent t={t} lang={lang} receipt={view.receipt} />}

      {view.kind === "status" && (
        <ApplicationStatus
          t={t}
          lang={lang}
          state={view.check.status === "new" ? "pending" : view.check.status}
          appliedAt={view.check.appliedAt}
          reason={view.check.reason}
          onBack={() => void switchNumber()}
        />
      )}

      {view.kind === "form" && step === 1 && (
        phone ? (
          // Came back from step 2: the number is already verified.
          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8">
            <h2 className="font-display text-[26px] font-semibold text-navy">{t.verifyTitle}</h2>
            <div className="flex flex-wrap items-center gap-3 text-[15px]">
              <span className="num font-semibold">{showPhone(phone)}</span>
              <StatusBadge tone="paid">{t.verified}</StatusBadge>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button variant="gold" size="lg" iconRight="arrowRight" onClick={() => go(2)}>{t.continue}</Button>
              <Button variant="ghost" size="lg" onClick={() => void switchNumber()}>{t.useAnother}</Button>
            </div>
          </section>
        ) : (
          <VerifyMobileStep
            t={t}
            notice={verifyNotice || undefined}
            onVerified={(check) => {
              setPhone(check.phone);
              setVerifyNotice("");
              go(2);
            }}
            onStatus={(check) => setView({ kind: "status", check })}
          />
        )
      )}

      {view.kind === "form" && step === 2 && (
        <AboutYouStep
          t={t}
          form={form}
          set={set}
          errors={errors}
          photo={photo}
          onPhoto={choosePhoto}
          photoChooseAgain={photoAgain}
          onBack={() => go(1)}
          onNext={nextFromAbout}
        />
      )}

      {view.kind === "form" && step === 3 && (
        <WhereYouServeStep t={t} form={form} set={set} errors={errors} onBack={() => go(2)} onNext={nextFromWhere} />
      )}

      {view.kind === "form" && step === 4 && (
        <ReviewStep
          t={t}
          form={form}
          set={set}
          phone={phone}
          hasPhoto={!!photo}
          submitting={submitting}
          error={submitError || undefined}
          onEdit={go}
          onBack={() => go(3)}
          onSubmit={() => void submit()}
        />
      )}
    </RegisterLayout>
  );
}
