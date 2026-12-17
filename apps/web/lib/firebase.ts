// apps/web/lib/firebase.ts
//
// Firebase client SDK — phone OTP auth only. Firebase sends the SMS and
// confirms the code client-side; we then take the resulting ID token and
// send it to our own backend (POST /api/v1/auth/otp/verify), which verifies
// it with firebase-admin and issues our own JWT pair. See
// backend/src/config/firebase.ts and backend/src/modules/auth/auth.routes.ts.
//
// Multi-tenancy (Identity Platform): the storefront signs customers in to
// the "Website" tenant only, set by NEXT_PUBLIC_FIREBASE_TENANT_ID
// (e.g. Website-5c19j). The backend accepts a customer token only from that
// tenant. Without a tenant ID the sign-in would go to the project-level
// user list instead, so this file refuses to send an OTP in that case.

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

/** The Identity Platform tenant customers sign in to (the "Website" tenant). */
export const FIREBASE_TENANT_ID = process.env.NEXT_PUBLIC_FIREBASE_TENANT_ID || "";

/** False when the build has no Firebase settings or no tenant, so the page can say so. */
export const isFirebaseConfigured = !!(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  FIREBASE_TENANT_ID
);

function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getFirebaseAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  // Must be set before reCAPTCHA or signInWithPhoneNumber runs, so the
  // account is made in (and the ID token issued by) the Website tenant.
  if (auth.tenantId !== FIREBASE_TENANT_ID) {
    auth.tenantId = FIREBASE_TENANT_ID || null;
  }
  return auth;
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
      "Firebase phone login is not set up: NEXT_PUBLIC_FIREBASE_API_KEY, " +
        "NEXT_PUBLIC_FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_TENANT_ID must be set at build time."
    );
    throw new Error("Mobile OTP login is not available right now.");
  }
  try {
    return await signInWithPhoneNumber(getFirebaseAuth(), phoneE164, getRecaptchaVerifier(containerId));
  } catch (err) {
    resetRecaptcha();
    throw err;
  }
}
