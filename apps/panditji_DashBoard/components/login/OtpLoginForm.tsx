"use client";

// apps/panditji_DashBoard/components/login/OtpLoginForm.tsx
//
// The sign-in card. OTP only, with no passwords (see lib/panditAuth.ts):
//   • Mobile — registered mobile number → Firebase SMS OTP → signed in.
//   • Email  — registered email → 6-digit code by email → signed in.
// English or Hindi wording (lib/i18n.ts); the choice is remembered on this
// device. The code is checked as soon as the sixth digit is typed.
// A number that sent the registration form but isn't approved yet gets the
// "under review" / "not approved" screen (components/register/ApplicationStatus)
// instead of an error; new Pandits are sent to /register.

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ConfirmationResult } from "firebase/auth";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import ApplicationStatus from "../register/ApplicationStatus";
import { LOGIN_TEXT, getSavedLang, saveLang, type Lang } from "../../lib/i18n";
import { SignInError, isEmail, sendPanditEmailCode, toIndianPhone, verifyPanditEmailCode, verifyPanditPhoneOtp } from "../../lib/panditAuth";
import { isFirebaseConfigured, otpSendErrorText, sendFirebaseOtp, signOutFirebase } from "../../lib/firebase";
import { REGISTER_TEXT } from "../../lib/registerText";

type Method = "phone" | "email";
type Step = "enter" | "code";

const RESEND_WAIT_SECONDS = 30;
const RECAPTCHA_CONTAINER_ID = "ns-pandit-recaptcha";

export default function OtpLoginForm() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [method, setMethod] = useState<Method>("phone");
  const [step, setStep] = useState<Step>("enter");
  const [phone, setPhone] = useState(""); // 10 digits, no +91
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  // Sent the registration form, not approved yet (or declined).
  const [application, setApplication] = useState<{ state: "pending" | "declined"; appliedAt?: string; reason?: string } | null>(null);

  // Firebase's handle between sending the SMS and checking the code.
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  // Stops a second check of the same code (auto-check + button press).
  const checkingRef = useRef(false);

  const t = LOGIN_TEXT[lang];

  useEffect(() => setLang(getSavedLang()), []);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  function chooseLang(next: Lang) {
    setLang(next);
    saveLang(next);
    setError("");
  }

  function chooseMethod(next: Method) {
    if (next === method || loading) return;
    setMethod(next);
    setStep("enter");
    setCode("");
    setError("");
    setInfo("");
    setResendIn(0);
    confirmationRef.current = null;
  }

  function backToEnter() {
    setStep("enter");
    setCode("");
    setError("");
    setInfo("");
  }

  // ── Step 1: send the code ────────────────────────────────────────────────
  async function sendCode(isResend = false) {
    setError("");
    setInfo("");

    if (method === "email") {
      if (!isEmail(email)) return setError(t.errEmail);
      setLoading(true);
      try {
        await sendPanditEmailCode(email);
        setStep("code");
        setCode("");
        setResendIn(RESEND_WAIT_SECONDS);
        if (isResend) setInfo(t.resent);
      } catch (err) {
        setError(err instanceof Error ? err.message : "We couldn't send the code. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    const e164 = toIndianPhone(phone);
    if (!e164) return setError(t.errPhone);
    if (!isFirebaseConfigured) return setError(t.errSetup);
    setLoading(true);
    try {
      confirmationRef.current = await sendFirebaseOtp(e164, RECAPTCHA_CONTAINER_ID);
      setStep("code");
      setCode("");
      setResendIn(RESEND_WAIT_SECONDS);
      if (isResend) setInfo(t.resent);
    } catch (err) {
      // Same reasons and wording as registration (lib/i18n.ts, OTP_SEND_TEXT),
      // in the chosen language.
      setError(otpSendErrorText(err, t.otpSend));
    } finally {
      setLoading(false);
    }
  }

  // ── Step 2: check the code ───────────────────────────────────────────────
  async function checkCode(value: string) {
    if (checkingRef.current) return;
    if (!/^\d{6}$/.test(value)) return setError(t.errOtp);

    checkingRef.current = true;
    setError("");
    setInfo("");
    setLoading(true);
    try {
      if (method === "email") {
        await verifyPanditEmailCode(email, value);
      } else {
        if (!confirmationRef.current) throw new Error("Please ask for a new OTP.");
        let idToken: string;
        try {
          const credential = await confirmationRef.current.confirm(value);
          idToken = await credential.user.getIdToken();
        } catch {
          throw new Error("That OTP is incorrect or has expired. Please try again.");
        }
        try {
          await verifyPanditPhoneOtp(idToken);
        } finally {
          // Only the ID token was needed; our own session keeps the Pandit signed in.
          await signOutFirebase();
        }
      }
      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof SignInError && (err.code === "application_pending" || err.code === "application_declined")) {
        setApplication({
          state: err.code === "application_pending" ? "pending" : "declined",
          appliedAt: err.details?.appliedAt,
          reason: err.details?.reason,
        });
        setCode("");
        setLoading(false);
        return;
      }
      setError(err instanceof Error ? err.message : "We couldn't sign you in. Please try again.");
      setCode("");
      setLoading(false);
    } finally {
      checkingRef.current = false;
    }
  }

  function onCodeChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    setError("");
    if (digits.length === 6) void checkCode(digits);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (step === "enter") void sendCode();
    else void checkCode(code);
  }

  if (application) {
    return (
      <div className="flex w-full max-w-[440px] flex-col">
        <ApplicationStatus
          t={REGISTER_TEXT[lang]}
          lang={lang}
          state={application.state}
          appliedAt={application.appliedAt}
          reason={application.reason}
          showSignIn={false}
          backLabel={t.changeNumber}
          onBack={() => {
            setApplication(null);
            backToEnter();
          }}
        />
      </div>
    );
  }

  const target = method === "phone" ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : email.trim().toLowerCase();
  const wait = `0:${String(resendIn).padStart(2, "0")}`;

  return (
    <div className="flex w-full max-w-[440px] flex-col gap-5 rounded-2xl border border-line bg-white p-6 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted" lang={lang}>{t.portal}</span>
        <div role="group" aria-label="Language" className="flex gap-1.5">
          {(["en", "hi"] as Lang[]).map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={lang === l}
              onClick={() => chooseLang(l)}
              className={`h-8 rounded-full border px-3 text-[13px] font-medium ${lang === l ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
            >
              {l === "en" ? "English" : "हिन्दी"}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={submit} noValidate className="flex flex-col gap-5" lang={lang}>
        {step === "enter" ? (
          <>
            <div>
              <h2 className="font-display text-[30px] font-semibold text-navy">{t.signIn}</h2>
              <p className="mt-1.5 text-sm text-slate">{t.intro}</p>
            </div>

            <div role="group" aria-label={t.signIn} className="flex gap-2">
              {(["phone", "email"] as Method[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => chooseMethod(m)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium ${method === m ? "border-navy bg-navy text-white" : "border-field bg-white text-navy hover:border-navy"}`}
                >
                  <Icon name={m === "phone" ? "phone" : "mail"} size={16} />
                  {m === "phone" ? t.mobile : t.email}
                </button>
              ))}
            </div>

            {method === "phone" ? (
              <Field id="pandit-phone" label={t.mobileNumber} error={error || undefined}>
                <Input
                  id="pandit-phone"
                  prefix="+91"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="98XXX XXXXX"
                  value={phone}
                  invalid={!!error}
                  onChange={(e) => { setPhone(e.target.value.replace(/\D/g, "").slice(0, 10)); setError(""); }}
                />
              </Field>
            ) : (
              <Field id="pandit-email" label={t.emailAddress} error={error || undefined}>
                <Input
                  id="pandit-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={email}
                  invalid={!!error}
                  onChange={(e) => { setEmail(e.target.value); setError(""); }}
                />
              </Field>
            )}

            <Button type="submit" variant="gold" size="lg" fullWidth loading={loading} loadingText={t.sending}>
              {method === "phone" ? t.sendOtp : t.sendCode}
            </Button>
          </>
        ) : (
          <>
            <div>
              <h2 className="font-display text-[30px] font-semibold text-navy">{t.enterOtp}</h2>
              <p className="mt-1.5 text-sm text-slate">
                {t.sentTo}
                <b className="text-navy">{target}</b>
              </p>
            </div>

            <Field id="pandit-code" label={t.otpLabel} error={error || undefined}>
              <Input
                id="pandit-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="••••••"
                value={code}
                invalid={!!error}
                large
                className="text-center tracking-[0.5em]"
                onChange={(e) => onCodeChange(e.target.value)}
                autoFocus
              />
            </Field>

            {info && <Notice tone="success">{info}</Notice>}

            <Button type="submit" variant="gold" size="lg" fullWidth loading={loading} loadingText={t.verifying}>
              {t.verify}
            </Button>

            <div className="flex flex-wrap justify-between gap-3 text-[13.5px]">
              <button type="button" onClick={backToEnter} disabled={loading} className="min-h-[44px] font-semibold text-navy underline">
                {method === "phone" ? t.changeNumber : t.changeEmail}
              </button>
              <button
                type="button"
                onClick={() => void sendCode(true)}
                disabled={resendIn > 0 || loading}
                className={`min-h-[44px] font-semibold ${resendIn > 0 ? "text-muted" : "text-saffron-ink underline"}`}
              >
                {resendIn > 0 ? `${t.resendIn}${wait}` : t.resend}
              </button>
            </div>
          </>
        )}
      </form>

      <div className="h-px bg-[#EEEFF2]" />
      <div className="flex flex-col gap-2.5 text-[13.5px]" lang={lang}>
        <Link href="/register" className="font-semibold underline">
          {t.apply}
        </Link>
        <span className="flex items-start gap-2 text-slate">
          <Icon name="shield" size={18} />
          {t.safety}
        </span>
      </div>

      {/* Firebase's invisible reCAPTCHA attaches here (mobile OTP only). */}
      <div id={RECAPTCHA_CONTAINER_ID} />
    </div>
  );
}