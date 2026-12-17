"use client";

// apps/web/app/login/page.tsx — one screen to log in or sign up, OTP only.
//
// Mobile (the default):
//   1. Mobile number → Continue. Firebase sends the SMS OTP in the browser.
//   2. Enter the OTP → POST /auth/otp/verify { idToken }. This logs in, and
//      creates the account for a number seen for the first time
//      (the reply says isNewUser).
//   3. New customers only: name (+ optional email) → PATCH /auth/me.
//
// "Use Email-ID":
//   1. Email → POST /auth/email-login/send (a 6-digit code by email).
//   2. Enter the code → POST /auth/email-login/verify { email, code }.
//      A customer with that (verified) email is logged in; an email with no
//      account gets { isNewUser, emailToken } instead.
//   3. New customers only: name + mobile number → POST /auth/register
//      { name, phone, email, emailToken } — no password, the account stays
//      OTP-only.
//
// There is no password login on the storefront any more (staff still use
// their password on the admin panel).
//
// After login the customer returns to where they came from:
//   /login?next=/cart  →  back to the cart.
//
// A visitor who arrived through a Pandit's QR code or link (lib/referral.ts)
// carries that referral code; it goes with the two calls that can create an
// account, and is forgotten once anyone signs in on this device.

import { Suspense, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ConfirmationResult } from "firebase/auth";
import { apiFetch, isLoggedIn, saveSession, toE164Phone, updateStoredUser } from "../../lib/auth";
import type { SessionUser } from "../../lib/auth";
import { isFirebaseConfigured, otpSendErrorMessage, sendFirebaseOtp } from "../../lib/firebase";
import { clearReferral, getReferral } from "../../lib/referral";
import { BRAND } from "../../lib/theme";
import OtpInput from "../../components/ui/OtpInput";

type Step = "phone" | "phoneOtp" | "email" | "emailOtp" | "profile";
// Which way the new customer came in decides what the last step asks for.
type NewVia = "phone" | "email";

type Session = { user: SessionUser; accessToken: string; refreshToken: string };
type OtpLoginData = Session & { isNewUser?: boolean };
type EmailLoginData = (Session & { isNewUser: false }) | { isNewUser: true; emailToken: string };

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

// "9876543210" → "98765 43210", for showing the number back to the customer.
const prettyPhone = (digits: string) => (digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits);

const RECAPTCHA_CONTAINER_ID = "ns-login-recaptcha";
const RESEND_WAIT_SECONDS = 30;
const CODE_LENGTH = 6;

// Only ever redirect to a page on this site.
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) return "/";
  return raw;
}

// A text box with its label sitting on the top border.
function FloatingField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="relative">
      <label
        htmlFor={id}
        className="absolute -top-2.5 left-3 z-10 bg-white px-1.5 text-xs font-semibold text-navy-soft"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

const BOX =
  "flex h-14 items-center gap-2.5 rounded-md border-2 border-navy-soft bg-white px-3.5 focus-within:border-gold";
const BOX_INPUT = "min-w-0 flex-1 border-0 bg-transparent text-[17px] text-navy outline-none placeholder:text-slate";

function PhoneBox({
  id,
  value,
  onChange,
  autoFocus = false,
}: {
  id: string;
  value: string;
  onChange: (digits: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className={BOX}>
      <span className="text-base font-semibold text-navy">+91</span>
      <span aria-hidden="true" className="h-6 w-px bg-line" />
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").replace(/^91(?=\d{10})/, "").slice(0, 10))}
        placeholder="10-digit mobile number"
        className={BOX_INPUT}
      />
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 mb-2 inline-flex min-h-[44px] items-center gap-1 self-start px-2 text-sm font-semibold text-navy"
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Back
    </button>
  );
}

function VerifiedPill({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 self-start rounded-full bg-[#E8F3EC] py-1.5 pl-2 pr-3 text-[13px] font-semibold text-success">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      {children}
    </p>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState(""); // 10 digits, no +91
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Last step, for new customers only.
  const [newVia, setNewVia] = useState<NewVia>("phone");
  const [name, setName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const emailTokenRef = useRef<string | null>(null);

  // Firebase's handle between sending the SMS and checking the code — its
  // .confirm(code) returns the ID token the backend verifies.
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  // Stops a second check of the same code (auto-check + button press).
  const checkingRef = useRef(false);

  // Already signed in: nothing to do here.
  useEffect(() => {
    if (isLoggedIn()) router.replace(next === "/" ? "/account" : next);
    // Only on arrival: a new customer is signed in before the last step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = setInterval(() => setResendIn((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  const goTo = (nextStep: Step) => {
    setStep(nextStep);
    setError("");
    setOtp("");
  };

  const finish = () => router.replace(next);

  const startSession = (data: Session) => {
    saveSession({ accessToken: data.accessToken, refreshToken: data.refreshToken }, data.user);
    clearReferral(); // used up: only a brand-new account can be linked to a Pandit
  };

  // ── Mobile ─────────────────────────────────────────────────────────────────

  const sendPhoneOtp = async () => {
    setError("");
    const e164 = toE164Phone(phone);
    if (!e164) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    // This build has no Firebase settings, so no SMS can be sent.
    if (!isFirebaseConfigured) {
      setError("Mobile OTP login is not available right now. Please use your Email-ID instead.");
      return;
    }
    setLoading(true);
    try {
      confirmationRef.current = await sendFirebaseOtp(e164, RECAPTCHA_CONTAINER_ID);
      setOtp("");
      setStep("phoneOtp");
      setResendIn(RESEND_WAIT_SECONDS);
    } catch (err) {
      // Says why (e.g. too many tries), with Firebase's code for set-up problems.
      setError(otpSendErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const verifyPhoneOtp = async (code: string) => {
    if (!confirmationRef.current) throw new Error("Please ask for a new OTP.");
    let idToken: string;
    try {
      const credential = await confirmationRef.current.confirm(code);
      idToken = await credential.user.getIdToken();
    } catch {
      throw new Error("That OTP is incorrect or has expired. Please try again.");
    }
    const { ok, body } = await apiFetch<{ data: OtpLoginData }>("/auth/otp/verify", {
      method: "POST",
      // A first sign-in creates the account, so it carries the Pandit referral, if any.
      body: JSON.stringify({ idToken, referral: getReferral() ?? undefined }),
    });
    if (!ok) throw new Error(body.message || "We couldn't verify the OTP. Please try again.");

    startSession(body.data);
    if (body.data.isNewUser) {
      setNewVia("phone");
      setName("");
      setProfileEmail("");
      goTo("profile");
    } else {
      finish();
    }
  };

  // ── Email ──────────────────────────────────────────────────────────────────

  const sendEmailCode = async () => {
    setError("");
    if (!isEmail(email)) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const { ok, body } = await apiFetch("/auth/email-login/send", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!ok) throw new Error(body.message || "We couldn't send the code. Please try again.");
      setOtp("");
      setStep("emailOtp");
      setResendIn(RESEND_WAIT_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send the code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const verifyEmailCode = async (code: string) => {
    const { ok, body } = await apiFetch<{ data: EmailLoginData }>("/auth/email-login/verify", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), code }),
    });
    if (!ok) throw new Error(body.message || "That code is incorrect or has expired. Please try again.");

    const data = body.data;
    if (data.isNewUser) {
      emailTokenRef.current = data.emailToken;
      setNewVia("email");
      setName("");
      setProfilePhone("");
      goTo("profile");
    } else {
      startSession(data);
      finish();
    }
  };

  // ── Code entry (both ways) ─────────────────────────────────────────────────

  const checkCode = async (code: string) => {
    if (checkingRef.current) return;
    if (code.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit ${step === "emailOtp" ? "code" : "OTP"}.`);
      return;
    }
    checkingRef.current = true;
    setError("");
    setLoading(true);
    try {
      if (step === "emailOtp") await verifyEmailCode(code);
      else await verifyPhoneOtp(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      checkingRef.current = false;
      setLoading(false);
    }
  };

  // Check the code as soon as all 6 digits are in (typed, pasted or
  // autofilled). The ref always holds this render's checkCode, so the effect
  // only re-runs when the code itself changes.
  const checkCodeRef = useRef(checkCode);
  checkCodeRef.current = checkCode;
  useEffect(() => {
    if ((step === "phoneOtp" || step === "emailOtp") && otp.length === CODE_LENGTH) checkCodeRef.current(otp);
  }, [otp, step]);

  const resend = () => (step === "emailOtp" ? sendEmailCode() : sendPhoneOtp());

  // ── New customer: last step ────────────────────────────────────────────────

  const saveProfile = async () => {
    setError("");
    if (name.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }

    if (newVia === "phone") {
      const extraEmail = profileEmail.trim();
      if (extraEmail && !isEmail(extraEmail)) {
        setError("Enter a valid email address, or leave it empty.");
        return;
      }
      setLoading(true);
      try {
        const { ok, body } = await apiFetch("/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ name: name.trim(), ...(extraEmail ? { email: extraEmail } : {}) }),
        });
        if (!ok) throw new Error(body.message || "We couldn't save your details. Please try again.");
        updateStoredUser({ name: name.trim(), ...(extraEmail ? { email: extraEmail.toLowerCase() } : {}) });
        finish();
      } catch (err) {
        setError(err instanceof Error ? err.message : "We couldn't save your details. Please try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    // Came in by email: the account is created now, with the mobile number
    // the order deliveries need.
    const e164 = toE164Phone(profilePhone);
    if (!e164) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (!emailTokenRef.current) {
      setError("Your email check has expired. Please go back and ask for a new code.");
      return;
    }
    setLoading(true);
    try {
      const { ok, status, body } = await apiFetch<{ data?: Session }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          phone: e164,
          email: email.trim(),
          emailToken: emailTokenRef.current,
          referral: getReferral() ?? undefined,
        }),
      });
      if (!ok || !body.data) {
        if (status === 409 && /phone/i.test(body.message || "")) {
          throw new Error("This mobile number already has an account. Please log in with your mobile number instead.");
        }
        throw new Error(body.message || "We couldn't create your account. Please try again.");
      }
      startSession(body.data);
      finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't create your account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ── Screen ─────────────────────────────────────────────────────────────────

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    if (step === "phone") sendPhoneOtp();
    else if (step === "email") sendEmailCode();
    else if (step === "phoneOtp" || step === "emailOtp") checkCode(otp);
    else saveProfile();
  };

  const phoneValid = !!toE164Phone(phone);
  const emailValid = isEmail(email);
  const onCodeStep = step === "phoneOtp" || step === "emailOtp";
  const codeWord = step === "emailOtp" ? "code" : "OTP";

  // Continue stays grey until the number / email / code is complete.
  const submitDisabled =
    loading ||
    (step === "phone" && !phoneValid) ||
    (step === "email" && !emailValid) ||
    (onCodeStep && otp.length !== CODE_LENGTH);

  let submitLabel = "Continue";
  if (onCodeStep) submitLabel = "Verify";
  if (step === "profile") submitLabel = newVia === "phone" ? "Start shopping" : "Create account";
  if (loading) submitLabel = "Please wait…";

  return (
    <div className="bg-offwhite">
      {/* Invisible reCAPTCHA anchor required by Firebase phone auth */}
      <div id={RECAPTCHA_CONTAINER_ID} />

      <div className="site-container flex justify-center py-0 md:py-14">
        <div className="-mx-4 flex w-[calc(100%+2rem)] max-w-[880px] flex-col overflow-hidden bg-white md:mx-0 md:w-full md:flex-row md:rounded-md md:border md:border-line">
          <div className="h-1.5 bg-navy md:hidden" aria-hidden="true" />

          <div className="hidden flex-col justify-between gap-10 bg-navy p-10 text-white md:flex md:w-[42%]">
            <div className="flex flex-col gap-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{BRAND.wordmark}</p>
              <h2 className="font-serif text-[32px] font-semibold leading-tight">Make Every Morning Sacred</h2>
              <p className="text-[15px] leading-relaxed text-slate-light">{BRAND.tagline}.</p>
            </div>
            <ul className="flex flex-col gap-3 border-t border-navy-line pt-6 text-sm text-slate-light">
              <li>Track your orders from your account</li>
              <li>Save delivery addresses for faster checkout</li>
              <li>Review the products you have received</li>
            </ul>
          </div>

          <form
            onSubmit={submit}
            noValidate
            className="flex min-h-[calc(100svh-180px)] flex-1 flex-col px-5 pb-6 pt-8 md:min-h-[520px] md:p-12"
          >
            {/* ── Step 1: mobile number ── */}
            {step === "phone" && (
              <>
                <h1 className="heading-display text-[26px] font-bold md:text-[28px]">Log in or sign up</h1>
                <p className="mt-2 text-[15px] text-slate">Enter your mobile number to continue</p>
                <div className="mt-8">
                  <FloatingField id="login-phone" label="Mobile number">
                    <PhoneBox id="login-phone" value={phone} onChange={setPhone} autoFocus />
                  </FloatingField>
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => goTo("email")}
                    className="min-h-[44px] text-sm font-semibold text-navy-soft hover:text-navy"
                  >
                    Use Email-ID
                  </button>
                </div>
              </>
            )}

            {/* ── Step 1 (email): email address ── */}
            {step === "email" && (
              <>
                <h1 className="heading-display text-[26px] font-bold md:text-[28px]">Log in or sign up</h1>
                <p className="mt-2 text-[15px] text-slate">Enter your email to continue</p>
                <div className="mt-8">
                  <FloatingField id="login-email" label="Email-ID">
                    <div className={BOX}>
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        autoFocus
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={BOX_INPUT}
                      />
                    </div>
                  </FloatingField>
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => goTo("phone")}
                    className="min-h-[44px] text-sm font-semibold text-navy-soft hover:text-navy"
                  >
                    Use mobile number
                  </button>
                </div>
              </>
            )}

            {(step === "phone" || step === "email") && (
              <p className="mt-4 text-[13px] leading-relaxed text-slate">
                By continuing, you agree to {BRAND.name}&apos;s Terms of Use and Privacy Policy.
              </p>
            )}

            {/* ── Step 2: the code ── */}
            {onCodeStep && (
              <>
                <BackButton onClick={() => goTo(step === "emailOtp" ? "email" : "phone")} />
                <h1 className="heading-display text-[26px] font-bold md:text-[28px]">
                  Enter the {codeWord}
                </h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[15px] text-slate">
                  <span>
                    Sent to{" "}
                    <strong className="font-semibold text-navy">
                      {step === "emailOtp" ? email.trim() : `+91 ${prettyPhone(phone)}`}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => goTo(step === "emailOtp" ? "email" : "phone")}
                    className="min-h-[36px] text-sm font-semibold text-navy-soft hover:text-navy"
                  >
                    Change
                  </button>
                </p>
                <fieldset className="mt-7">
                  <legend className="mb-2.5 text-[13px] font-semibold">6-digit {codeWord}</legend>
                  <OtpInput value={otp} onChange={setOtp} disabled={loading} />
                </fieldset>
                <p className="mt-4 text-[13px] text-slate" aria-live="polite">
                  {resendIn > 0 ? (
                    <>
                      Didn&apos;t get it? Resend {codeWord} in{" "}
                      <strong className="text-navy">0:{String(resendIn).padStart(2, "0")}</strong>
                    </>
                  ) : (
                    <>
                      Didn&apos;t get it?{" "}
                      <button type="button" onClick={resend} disabled={loading} className="font-semibold text-navy underline">
                        Resend {codeWord}
                      </button>
                    </>
                  )}
                </p>
              </>
            )}

            {/* ── Step 3: new customers only ── */}
            {step === "profile" && (
              <>
                <VerifiedPill>
                  {newVia === "phone" ? `+91 ${prettyPhone(phone)} verified` : `${email.trim()} verified`}
                </VerifiedPill>
                <h1 className="heading-display mt-5 text-[26px] font-bold md:text-[28px]">
                  {newVia === "phone" ? `Welcome to ${BRAND.name}` : "Create your account"}
                </h1>
                <p className="mt-2 text-[15px] leading-relaxed text-slate">
                  {newVia === "phone"
                    ? "Your account is ready. Tell us your name so we can address your orders."
                    : "Add your name and mobile number for delivery updates."}
                </p>

                <div className="mt-8 flex flex-col gap-6">
                  <FloatingField id="profile-name" label="Full name">
                    <div className={BOX}>
                      <input
                        id="profile-name"
                        type="text"
                        autoComplete="name"
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className={BOX_INPUT}
                      />
                    </div>
                  </FloatingField>

                  {newVia === "phone" ? (
                    <FloatingField id="profile-email" label="Email (optional)">
                      <div className={BOX}>
                        <input
                          id="profile-email"
                          type="email"
                          autoComplete="email"
                          value={profileEmail}
                          onChange={(e) => setProfileEmail(e.target.value)}
                          placeholder="For order receipts"
                          className={BOX_INPUT}
                        />
                      </div>
                    </FloatingField>
                  ) : (
                    <FloatingField id="profile-phone" label="Mobile number">
                      <PhoneBox id="profile-phone" value={profilePhone} onChange={setProfilePhone} />
                    </FloatingField>
                  )}
                </div>
              </>
            )}

            {error && (
              <p role="alert" className="mt-5 rounded border border-danger p-3 text-sm font-semibold text-danger">
                {error}
              </p>
            )}

            <div className="min-h-[32px] flex-1" />

            <button type="submit" disabled={submitDisabled} className="btn btn-gold min-h-[52px] w-full text-[15px] disabled:cursor-not-allowed disabled:bg-mist disabled:text-slate disabled:opacity-100"
            >
              {submitLabel}
            </button>

            {step === "phone" && (
              <p className="mt-3 text-center text-xs text-slate">We&apos;ll send a 6-digit OTP to this number.</p>
            )}
            {step === "email" && (
              <p className="mt-3 text-center text-xs text-slate">We&apos;ll email you a 6-digit code.</p>
            )}
            {step === "profile" && newVia === "phone" && (
              <button
                type="button"
                onClick={finish}
                disabled={loading}
                className="mt-2 min-h-[44px] text-sm font-semibold text-navy-soft hover:text-navy"
              >
                Skip for now
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary so the page can still be
  // statically generated at build time.
  return (
    <Suspense fallback={<div className="site-container py-16 text-center text-sm text-slate">Loading…</div>}>
      <LoginForm />
    </Suspense>
  );
}