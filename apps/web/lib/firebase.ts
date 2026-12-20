// apps/web/lib/firebase.ts
//
// Firebase client SDK — phone OTP auth only. Firebase sends the SMS and
// confirms the code client-side; we then take the resulting ID token and
// send it to our own backend (POST /api/v1/auth/otp/verify), which verifies
// it with firebase-admin and issues our own JWT pair. See
// backend/src/config/firebase.ts and backend/src/modules/auth/auth.routes.ts.
//
// One Firebase project, one user list: the storefront, the admin panel and the
// Pandit Dashboard all sign in against the same project-level users. Which
// portal a person may enter is decided by the roles on their account in our
// backend, not by Firebase.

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
  const auth = getAuth(getFirebaseApp());
  // The project-level user list: no tenant. Clears a tenant left over from the
  // old per-portal setup, so a stale value can never send the OTP to a tenant.
  if (auth.tenantId) auth.tenantId = null;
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
      "Firebase phone login is not set up: NEXT_PUBLIC_FIREBASE_API_KEY " +
        "and NEXT_PUBLIC_FIREBASE_PROJECT_ID must be set at build time."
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