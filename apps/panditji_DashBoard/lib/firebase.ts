// apps/panditji_DashBoard/lib/firebase.ts
//
// Firebase client SDK, used only for Pandit mobile-OTP sign-in. Firebase
// sends the SMS and checks the code in the browser. The ID token it
// returns goes to POST /api/v1/auth/pandit/otp/verify, which verifies it
// with firebase-admin and signs the Pandit in.
//
// Uses the same Firebase project as the storefront and admin (apps/admin/lib/firebase.ts).
// panditji.nityasamagri.in (the portal's live address) must be listed under
// Firebase console → Authentication → Settings → Authorized domains, or
// Firebase refuses to send the SMS.

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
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

function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

type RecaptchaWindow = typeof window & { __nsPanditRecaptcha?: RecaptchaVerifier };

// Invisible reCAPTCHA, required by Firebase phone auth. `containerId` must be
// the id of a div already on the page (the login page renders one).
function getRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  const w = window as RecaptchaWindow;
  if (!w.__nsPanditRecaptcha) {
    w.__nsPanditRecaptcha = new RecaptchaVerifier(getFirebaseAuth(), containerId, { size: "invisible" });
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
}

/** Sends the OTP SMS. Its .confirm(code) gives the ID token for the backend. */
export async function sendFirebaseOtp(phoneE164: string, containerId: string): Promise<ConfirmationResult> {
  try {
    return await signInWithPhoneNumber(getFirebaseAuth(), phoneE164, getRecaptchaVerifier(containerId));
  } catch (err) {
    resetRecaptcha();
    throw err;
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
