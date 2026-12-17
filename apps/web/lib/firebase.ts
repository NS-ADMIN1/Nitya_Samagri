// apps/web/lib/firebase.ts
//
// Firebase client SDK — phone OTP auth only. Firebase sends the SMS and
// confirms the code client-side; we then take the resulting ID token and
// send it to our own backend (POST /api/v1/auth/otp/verify), which verifies
// it with firebase-admin and issues our own JWT pair. See
// backend/src/config/firebase.ts and backend/src/modules/auth/auth.routes.ts.
//
// No Identity Platform tenant here. Tenants can't send phone OTPs: Firebase
// answers UNSUPPORTED_TENANT_OPERATION and no SMS goes out. So customers sign
// in to the project-level user list, as the Pandit Dashboard and admin panel
// do, and the backend decides who may use which site from its own database.
// NEXT_PUBLIC_FIREBASE_TENANT_ID may still be set at build time; it is ignored.

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** False when the build has no Firebase settings, so the page can say so. */
export const isFirebaseConfigured = !!(firebaseConfig.apiKey && firebaseConfig.projectId);

function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getFirebaseAuth(): Auth {
  // No tenantId is set: the project-level user list (see the note at the top).
  return getAuth(getFirebaseApp());
}

// Invisible reCAPTCHA, required by Firebase phone auth. `containerId` must
// be the id of a div that's mounted in the DOM before this runs (the login
// page renders one). Cached on window so we don't re-create it on every
// "Send OTP" click within the same page load.
export function getRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  const w = window as typeof window & { __nsRecaptchaVerifier?: RecaptchaVerifier };
  if (!w.__nsRecaptchaVerifier) {
    w.__nsRecaptchaVerifier = new RecaptchaVerifier(getFirebaseAuth(), containerId, {
      size: "invisible",
    });
  }
  return w.__nsRecaptchaVerifier;
}

/** Drops the cached reCAPTCHA after a failed send, so the next try starts clean. */
function resetRecaptcha(): void {
  const w = window as typeof window & { __nsRecaptchaVerifier?: RecaptchaVerifier };
  try {
    w.__nsRecaptchaVerifier?.clear();
  } catch {
    // already gone
  }
  w.__nsRecaptchaVerifier = undefined;
}

// Kicks off Firebase phone auth: sends the SMS and returns a
// ConfirmationResult, whose .confirm(code) resolves to a UserCredential
// carrying the ID token we forward to our backend.
export async function sendFirebaseOtp(
  phoneE164: string,
  containerId: string
): Promise<ConfirmationResult> {
  if (!isFirebaseConfigured) {
    // Logged for whoever deploys; the login page shows its own message.
    console.error(
      "Firebase phone login is not set up: NEXT_PUBLIC_FIREBASE_API_KEY and " +
        "NEXT_PUBLIC_FIREBASE_PROJECT_ID must be set at build time."
    );
    throw new Error("Mobile OTP login is not available right now.");
  }
  try {
    return await signInWithPhoneNumber(getFirebaseAuth(), phoneE164, getRecaptchaVerifier(containerId));
  } catch (err) {
    resetRecaptcha();
    // Kept in production builds (next.config.ts keeps console.error), so the
    // real reason is in the browser console when someone reports a problem.
    console.error("[otp] Firebase could not send the OTP:", firebaseErrorCode(err) || err);
    throw err;
  }
}

/** Firebase's error code, e.g. "auth/too-many-requests" ("" when there is none). */
export function firebaseErrorCode(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const { code } = err as { code: unknown };
    if (typeof code === "string") return code;
  }
  return "";
}

/**
 * The message the customer sees when sendFirebaseOtp fails. Problems the
 * customer can't fix (our Firebase or domain set-up) end with Firebase's
 * short code, e.g. "(captcha-check-failed)", so a screenshot is enough to
 * see what went wrong.
 */
export function otpSendErrorMessage(err: unknown): string {
  const code = firebaseErrorCode(err);
  switch (code) {
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "We couldn't send the OTP. Please check the number and try again.";
    case "auth/too-many-requests":
    case "auth/quota-exceeded":
      return "Too many OTP requests. Please wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "We couldn't reach the OTP service. Please check your internet connection and try again.";
    default: {
      const shortCode = code.replace(/^auth\//, "");
      return (
        "We couldn't send the OTP right now. Please try again in a few minutes, or use your Email-ID instead." +
        (shortCode ? ` (${shortCode})` : "")
      );
    }
  }
}
