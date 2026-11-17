"use client";

// apps/admin/app/login/page.tsx
//
// Staff sign-in. OTP only, with no passwords (see lib/adminAuth.ts):
//   • Email  — staff email ending in @nityasamagri.in or @adminns.in → a
//              6-digit code by email → signed in.
//   • Mobile — staff mobile number → Firebase SMS OTP → signed in.
// Only existing staff accounts get in. Already signed-in staff go straight
// to the dashboard.

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { ConfirmationResult } from "firebase/auth";
import Button from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Field";
import Notice from "../../components/ui/Notice";
import { BRAND } from "../../lib/theme";
import {
  isAdminAuthed,
  isStaffEmail,
  sendStaffEmailCode,
  toStaffPhone,
  verifyStaffEmailCode,
  verifyStaffPhoneOtp,
} from "../../lib/adminAuth";
import { isFirebaseConfigured, sendFirebaseOtp, signOutFirebase } from "../../lib/firebase";

type Method = "email" | "phone";
type Step = "enter" | "code";

const RESEND_WAIT_SECONDS = 30;
const RECAPTCHA_CONTAINER_ID = "ns-admin-recaptcha";

export default function AdminLoginPage() {
  const router = useRouter();
  const [method, setMethod] = useState<Method>("email");
  const [step, setStep] = useState<Step>("enter");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState(""); // 10 digits, no +91
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);

  // Firebase's handle between sending the SMS and checking the code.
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  // Stops a second check of the same code (auto-check + button press).
  const checkingRef = useRef(false);

  // If a session already exists, skip straight to the dashboard.
  useEffect(() => {
    if (isAdminAuthed()) router.replace("/dashboard");
  }, [router]);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  const switchMethod = (next: Method) => {
    if (next === method || loading) return;
    setMethod(next);
    setStep("enter");
    setCode("");
    setError("");
    setInfo("");
    setResendIn(0);
    confirmationRef.current = null;
  };

  const backToEnter = () => {
    setStep("enter");
    setCode("");
    setError("");
    setInfo("");
  };

  // ── Step 1: send the code ──────────────────────────────────────────────────

  const sendCode = async () => {
    setError("");
    setInfo("");

    if (method === "email") {
      if (!email.trim()) return setError("Enter your staff email.");
      if (!isStaffEmail(email)) return setError("Use your staff email ending in @nityasamagri.in or @adminns.in.");
      setLoading(true);
      try {
        await sendStaffEmailCode(email);
        setInfo(`If ${email.trim().toLowerCase()} is a staff account, a 6-digit code is on its way. It expires in 10 minutes.`);
        setCode("");
        setStep("code");
        setResendIn(RESEND_WAIT_SECONDS);
      } catch (err) {
        setError(err instanceof Error ? err.message : "We couldn't send the code. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    const e164 = toStaffPhone(phone);
    if (!e164) return setError("Enter a valid 10-digit mobile number.");
    if (!isFirebaseConfigured) return setError("Mobile sign-in isn't set up on this server yet. Please sign in with your staff email.");
    setLoading(true);
    try {
      confirmationRef.current = await sendFirebaseOtp(e164, RECAPTCHA_CONTAINER_ID);
      setInfo(`We've sent an OTP to +91 ${e164.slice(3, 8)} ${e164.slice(8)}.`);
      setCode("");
      setStep("code");
      setResendIn(RESEND_WAIT_SECONDS);
    } catch {
      setError("We couldn't send the OTP. Please check the number and try again.");
    } finally {
      setLoading(false);
    }
  };

  // ── Step 2: check the code ─────────────────────────────────────────────────

  const checkCode = async (value: string) => {
    if (checkingRef.current) return;
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code.");

    checkingRef.current = true;
    setError("");
    setLoading(true);
    try {
      if (method === "email") {
        await verifyStaffEmailCode(email, value);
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
          await verifyStaffPhoneOtp(idToken);
        } finally {
          await signOutFirebase();
        }
      }
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't sign you in. Please try again.");
      setCode("");
    } finally {
      checkingRef.current = false;
      setLoading(false);
    }
  };

  const onCodeChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6) void checkCode(digits);
  };

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (step === "enter") void sendCode();
    else void checkCode(code);
  };

  const sentTo = method === "email" ? email.trim().toLowerCase() : `+91 ${phone}`;

  return (
    <div className="flex min-h-screen flex-col bg-offwhite font-sans text-navy lg:flex-row">
      {/* Brand panel */}
      <div className="flex flex-col justify-between gap-10 bg-navy px-6 py-8 text-white sm:px-14 sm:py-14 lg:min-h-screen lg:flex-1">
        <div className="flex items-center gap-3.5">
          <span className="flex rounded-xl bg-white px-2.5 py-2">
            <Image src={BRAND.logoMark} alt={BRAND.name} width={249} height={157} className="h-[34px] w-auto" priority />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-bold tracking-[0.02em] text-white">{BRAND.name}</span>
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-gold">{BRAND.panel}</span>
          </span>
        </div>
        <div className="hidden lg:block">
          <div className="mb-6 h-[3px] w-12 rounded bg-gold" />
          <p className="max-w-[460px] text-[34px] font-semibold leading-tight tracking-[-0.02em] text-white">{BRAND.tagline}.</p>
          <p className="mt-4 max-w-[420px] text-[15px] leading-relaxed text-[#C5CEDF]">Orders, stock, products and offers for the {BRAND.name} team, in one simple workspace.</p>
        </div>
        <p className="hidden text-[13px] text-[#A9B4CB] lg:block">Staff access only.</p>
      </div>

      {/* Sign-in form */}
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <form onSubmit={submit} className="flex w-full max-w-[400px] flex-col gap-5" noValidate>
          <div>
            <h1 className="font-sans text-[28px] font-bold tracking-[-0.02em] text-navy">Sign in</h1>
            <p className="mt-1.5 text-sm text-slate">
              {step === "enter" ? "We'll send you a one-time code. No password needed." : `Enter the 6-digit code sent to ${sentTo}`}
            </p>
          </div>

          {step === "enter" && (
            <div role="tablist" aria-label="Sign in with" className="grid grid-cols-2 gap-1 rounded-[12px] border border-line bg-white p-1">
              {(
                [
                  ["email", "Staff email"],
                  ["phone", "Mobile number"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={method === value}
                  onClick={() => switchMethod(value)}
                  className={`h-10 rounded-[9px] text-sm font-semibold transition-colors ${
                    method === value ? "bg-navy text-white" : "text-slate hover:bg-mist hover:text-navy"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {step === "enter" && method === "email" && (
            <Field id="login-email" label="Staff email" helper="Must end in @nityasamagri.in or @adminns.in">
              <Input
                id="login-email"
                type="email"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@nityasamagri.in"
              />
            </Field>
          )}

          {step === "enter" && method === "phone" && (
            <Field id="login-phone" label="Mobile number" helper="The number on your staff account">
              <Input
                id="login-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                autoFocus
                prefix="+91"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="98765 43210"
              />
            </Field>
          )}

          {step === "code" && (
            <Field id="login-code" label={method === "email" ? "Email code" : "OTP"}>
              <input
                id="login-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={code}
                onChange={(e) => onCodeChange(e.target.value)}
                placeholder="••••••"
                disabled={loading}
                className="h-14 w-full rounded-[10px] border border-field bg-white px-3 text-center font-sans text-2xl font-bold tracking-[0.5em] text-navy outline-none placeholder:text-field focus:border-navy disabled:bg-mist"
              />
            </Field>
          )}

          {info && !error && <Notice tone="info">{info}</Notice>}
          {error && <Notice tone="error">{error}</Notice>}

          <Button type="submit" loading={loading} fullWidth>
            {step === "enter" ? (method === "email" ? "Send code" : "Send OTP") : "Sign in"}
          </Button>

          {step === "code" && (
            <div className="flex items-center justify-between text-[13px] text-slate">
              <button type="button" onClick={backToEnter} disabled={loading} className="font-semibold text-navy underline">
                Change {method === "email" ? "email" : "number"}
              </button>
              {resendIn > 0 ? (
                <span>
                  Resend in <strong className="text-navy">0:{String(resendIn).padStart(2, "0")}</strong>
                </span>
              ) : (
                <button type="button" onClick={() => void sendCode()} disabled={loading} className="font-semibold text-navy underline">
                  Resend {method === "email" ? "code" : "OTP"}
                </button>
              )}
            </div>
          )}

          <p className="text-[13px] leading-relaxed text-slate">Can&apos;t sign in? Ask your Super Admin to check your staff email and mobile number.</p>

          {/* Firebase's invisible reCAPTCHA lives here (mobile OTP only). */}
          <div id={RECAPTCHA_CONTAINER_ID} />
        </form>
      </div>
    </div>
  );
}