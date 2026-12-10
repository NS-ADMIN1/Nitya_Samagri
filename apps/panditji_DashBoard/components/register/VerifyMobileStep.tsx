"use client";

// apps/panditji_DashBoard/components/register/VerifyMobileStep.tsx
//
// Step 1: prove the mobile number with a Firebase SMS OTP (the same flow as
// sign-in), then ask the backend whether this number can apply. A new number
// goes on to step 2 and stays signed in to Firebase until the form is sent,
// so the backend can check the number again then. Any other answer (already
// a partner, already applied, declined, used by another account) signs out of
// Firebase and shows that screen instead.

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { ConfirmationResult } from "firebase/auth";
import Button from "../ui/Button";
import { Field, Input } from "../ui/Field";
import Icon from "../ui/Icon";
import Notice from "../ui/Notice";
import { isFirebaseConfigured, otpSendErrorText, sendFirebaseOtp, signOutFirebase } from "../../lib/firebase";
import { toIndianPhone } from "../../lib/panditAuth";
import { checkNumber, type NumberCheck } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

const RESEND_WAIT_SECONDS = 30;
const RECAPTCHA_CONTAINER_ID = "ns-pandit-register-recaptcha";

interface VerifyMobileStepProps {
  t: RegisterText;
  /** Shown above the form, e.g. "please verify again" after the OTP token expired. */
  notice?: string;
  onVerified: (check: NumberCheck) => void;
  onStatus: (check: NumberCheck) => void;
}

export default function VerifyMobileStep({ t, notice, onVerified, onStatus }: VerifyMobileStepProps) {
  const [stage, setStage] = useState<"enter" | "code">("enter");
  const [phone, setPhone] = useState(""); // 10 digits, no +91
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  const confirmationRef = useRef<ConfirmationResult | null>(null);
  // Set once the OTP is right, so a failed check (e.g. no internet) can be
  // tried again without a new OTP.
  const tokenRef = useRef<string | null>(null);
  const checkingRef = useRef(false);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  async function sendCode(isResend = false) {
    setError("");
    setInfo("");
    const e164 = toIndianPhone(phone);
    if (!e164) return setError(t.errPhone);
    if (!isFirebaseConfigured) return setError(t.errSetup);
    setLoading(true);
    try {
      confirmationRef.current = await sendFirebaseOtp(e164, RECAPTCHA_CONTAINER_ID);
      setStage("code");
      setCode("");
      setResendIn(RESEND_WAIT_SECONDS);
      if (isResend) setInfo(t.resent);
    } catch (err) {
      // Say why (bad number, too many tries, no internet, our set-up), not one
      // message for everything; set-up problems also show Firebase's code.
      setError(otpSendErrorText(err, t.otpSend));
    } finally {
      setLoading(false);
    }
  }

  async function checkCode(value: string) {
    if (checkingRef.current) return;
    const confirmation = confirmationRef.current;
    if (!tokenRef.current) {
      if (!/^\d{6}$/.test(value)) return setError(t.errOtp);
      if (!confirmation) return setError(t.errSend);
    }

    checkingRef.current = true;
    setError("");
    setInfo("");
    setLoading(true);
    try {
      let idToken = tokenRef.current;
      if (!idToken && confirmation) {
        try {
          const credential = await confirmation.confirm(value);
          idToken = await credential.user.getIdToken();
        } catch {
          throw new Error(t.errWrongOtp);
        }
        tokenRef.current = idToken;
      }
      if (!idToken) throw new Error(t.errSend);
      const result = await checkNumber(idToken);
      if (result.status === "new") {
        onVerified(result);
      } else {
        await signOutFirebase();
        onStatus(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errWrongOtp);
      if (!tokenRef.current) setCode("");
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
    if (stage === "enter") void sendCode();
    else void checkCode(code);
  }

  const target = `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;
  const wait = `0:${String(resendIn).padStart(2, "0")}`;

  return (
    <div className="flex flex-col gap-5">
      {notice && <Notice tone="warning">{notice}</Notice>}

      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-5 rounded-2xl border border-line bg-white p-5 shadow-[0_10px_40px_rgba(7,28,66,0.06)] sm:p-8"
      >
        <div>
          <h2 className="font-display text-[26px] font-semibold text-navy sm:text-[28px]">{t.verifyTitle}</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate">
            {stage === "enter" ? t.verifyIntro : <>{t.sentTo}<b className="text-navy">{target}</b></>}
          </p>
        </div>

        {stage === "enter" ? (
          <>
            <Field id="reg-phone" label={t.mobileNumber} error={error || undefined}>
              <Input
                id="reg-phone"
                prefix="+91"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98XXX XXXXX"
                value={phone}
                invalid={!!error}
                large
                onChange={(e) => { setPhone(e.target.value.replace(/\D/g, "").slice(0, 10)); setError(""); }}
              />
            </Field>
            <Button type="submit" variant="gold" size="lg" fullWidth loading={loading} loadingText={t.sending}>
              {t.sendOtp}
            </Button>
          </>
        ) : (
          <>
            <Field id="reg-code" label={t.otpLabel} error={error || undefined}>
              <Input
                id="reg-code"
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

            <Button type="submit" variant="gold" size="lg" fullWidth iconRight="arrowRight" loading={loading} loadingText={t.verifying}>
              {t.verify}
            </Button>

            <div className="flex flex-wrap justify-between gap-3 text-[13.5px]">
              <button
                type="button"
                onClick={() => {
                  setStage("enter");
                  setCode("");
                  setError("");
                  setInfo("");
                  if (tokenRef.current) {
                    tokenRef.current = null;
                    void signOutFirebase();
                  }
                }}
                disabled={loading}
                className="min-h-[44px] font-semibold text-navy underline"
              >
                {t.changeNumber}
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

        <span className="flex items-start gap-2 text-[13.5px] text-slate">
          <Icon name="shield" size={18} />
          {t.safety}
        </span>

        {/* Firebase's invisible reCAPTCHA attaches here. */}
        <div id={RECAPTCHA_CONTAINER_ID} />
      </form>

      <p className="text-center text-[15px] text-slate">
        {t.alreadyPartner}{" "}
        <Link href="/login" className="font-semibold text-navy underline">{t.signIn}</Link>
      </p>
    </div>
  );
}