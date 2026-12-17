// apps/panditji_DashBoard/lib/firebase.ts
//
// Firebase client SDK, used only for Pandit mobile-OTP sign-in. Firebase
// sends the SMS and checks the code in the browser. The ID token it
// returns goes to POST /api/v1/auth/pandit/otp/verify, which verifies it
// with firebase-admin and signs the Pandit in.
//
// Uses the same Firebase project as the storefront and admin, but its own
// Identity Platform tenant: "Pandit" (NEXT_PUBLIC_FIREBASE_TENANT_ID).
// panditji.nityasamagri.in (the portal's live address) must be listed under
// Firebase console → Authentication → Settings → Authorized domains, or
// Firebase refuses to send the SMS.

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type Auth,
  type ConfirmationResult,
  type User,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/**
 * The Identity Platform tenant this app signs people in to (the "Pandit"
 * tenant, e.g. Pandit-ye501). The backend accepts this app's tokens only from it.
 */
export const FIREBASE_TENANT_ID = process.env.NEXT_PUBLIC_FIREBASE_TENANT_ID || "";

/**
 * False when the build has no Firebase settings or no tenant, so the page can
 * say so. Without a tenant the sign-in would land in the project-level user
 * list, which the backend no longer accepts.
 */
export const isFirebaseConfigured = !!(firebaseConfig.apiKey && firebaseConfig.projectId && FIREBASE_TENANT_ID);

function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

function getFirebaseAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  // Must be set before reCAPTCHA or signInWithPhoneNumber runs, so the
  // account is made in (and the ID token issued by) this app's tenant.
  if (auth.tenantId !== FIREBASE_TENANT_ID) auth.tenantId = FIREBASE_TENANT_ID || null;
  return auth;
}

type RecaptchaWindow = typeof window & { __nsPanditRecaptcha?: RecaptchaVerifier; __nsPanditRecaptchaEl?: HTMLElement | null };

// Invisible reCAPTCHA, required by Firebase phone auth. `containerId` must be
// the id of a div already on the page (the login and register pages each
// render one). Made again whenever that div is not the one it was made in
// (moving between /login and /register, or the form was swapped out and
// back), since a reCAPTCHA in a div that left the page no longer works.
function getRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  const w = window as RecaptchaWindow;
  const container = document.getElementById(containerId);
  if (w.__nsPanditRecaptcha && (w.__nsPanditRecaptchaEl !== container || !container?.isConnected)) resetRecaptcha();
  if (!w.__nsPanditRecaptcha) {
    w.__nsPanditRecaptcha = new RecaptchaVerifier(getFirebaseAuth(), containerId, { size: "invisible" });
    w.__nsPanditRecaptchaEl = container;
  }
  return w.__nsPanditRecaptcha;
}

/** Drops the cached reCAPTCHA after a failed send, so the next try starts clean. */
function resetRecaptcha(): void {
  const w = window as RecaptchaWindow;
  try {
    w.__nsPanditRecaptcha?.clear();
  } catch {
    // already gone
  }
  w.__nsPanditRecaptcha = undefined;
  w.__nsPanditRecaptchaEl = undefined;
}

/** Sends the OTP SMS. Its .confirm(code) gives the ID token for the backend. */
export async function sendFirebaseOtp(phoneE164: string, containerId: string): Promise<ConfirmationResult> {
  try {
    return await signInWithPhoneNumber(getFirebaseAuth(), phoneE164, getRecaptchaVerifier(containerId));
  } catch (err) {
    resetRecaptcha();
    // Kept in production builds (next.config.ts keeps console.error), so the
    // real reason is in the browser console when a Pandit reports a problem.
    console.error("[pandit-otp] Firebase could not send the OTP:", firebaseErrorCode(err) || err);
    throw err;
  }
}

/**
 * Why the OTP SMS was not sent, grouped for the message the Pandit sees
 * (wording in lib/i18n.ts, OTP_SEND_TEXT):
 *   number  — Firebase says the number is not valid
 *   tooMany — too many tries from this number or browser; wait and retry
 *   network — the browser could not reach Firebase
 *   setup   — our Firebase / domain set-up refused it; the Pandit can't fix it
 *   other   — anything else
 */
export type OtpSendProblem = "number" | "tooMany" | "network" | "setup" | "other";

const OTP_SEND_PROBLEMS: Record<string, OtpSendProblem> = {
  "auth/invalid-phone-number": "number",
  "auth/missing-phone-number": "number",
  "auth/too-many-requests": "tooMany",
  "auth/quota-exceeded": "tooMany",
  "auth/network-request-failed": "network",
  // Set-up problems, fixed in the Firebase console or our config:
  //   unauthorized-domain — panditji.nityasamagri.in is not under
  //     Authentication → Settings → Authorized domains
  //   operation-not-allowed — Phone sign-in is off, or India is not allowed
  //     under SMS region policy
  //   billing-not-enabled — phone SMS needs the Blaze (pay-as-you-go) plan
  "auth/unauthorized-domain": "setup",
  "auth/operation-not-allowed": "setup",
  "auth/billing-not-enabled": "setup",
  "auth/invalid-api-key": "setup",
  "auth/app-not-authorized": "setup",
  "auth/invalid-app-credential": "setup",
  "auth/missing-app-credential": "setup",
  "auth/captcha-check-failed": "setup",
  "auth/admin-restricted-operation": "setup",
};

/** Firebase's error code, e.g. "auth/unauthorized-domain" ("" when there is none). */
export function firebaseErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const { code } = err as { code: unknown };
    if (typeof code === "string") return code;
  }
  return "";
}

/**
 * The message to show when sendFirebaseOtp fails, from `text` (the screen's
 * OTP_SEND_TEXT for its language). Set-up and unknown problems end with the
 * short Firebase code, e.g. "(unauthorized-domain)", so a screenshot from a
 * Pandit is enough for the team to see what went wrong.
 */
export function otpSendErrorText(err: unknown, text: Record<OtpSendProblem, string>): string {
  const code = firebaseErrorCode(err);
  const problem = OTP_SEND_PROBLEMS[code] ?? "other";
  const shortCode = code.replace(/^auth\//, "");
  return (problem === "setup" || problem === "other") && shortCode
    ? `${text[problem]} (${shortCode})`
    : text[problem];
}

/**
 * The person signed in to Firebase in this browser, once Firebase has loaded
 * it (null when nobody is, or Firebase isn't set up). The registration form
 * stays signed in to Firebase from step 1 until the form is sent, so the
 * verified number survives a page reload.
 */
export function currentFirebaseUser(): Promise<User | null> {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  const auth = getFirebaseAuth();
  return new Promise((resolve) => {
    let stop: (() => void) | undefined;
    stop = onAuthStateChanged(auth, (user) => {
      stop?.();
      // A browser still signed in from before the move to tenants holds a
      // project-level Firebase user, whose token the backend now refuses.
      // Sign it out so the Pandit simply verifies the number again.
      if (user && user.tenantId !== FIREBASE_TENANT_ID) {
        signOut(auth).catch(() => undefined).finally(() => resolve(null));
        return;
      }
      resolve(user);
    });
  });
}

/**
 * A fresh ID token for the number verified in this browser (Firebase renews
 * it when it is close to expiring), or null when nobody is signed in.
 */
export async function freshIdToken(): Promise<string | null> {
  const user = await currentFirebaseUser();
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

/**
 * The browser only needs the Firebase sign-in long enough to get the ID
 * token; our own session (lib/panditAuth.ts) is what keeps the Pandit signed in.
 */
export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // not signed in to Firebase, nothing to do
  }
}