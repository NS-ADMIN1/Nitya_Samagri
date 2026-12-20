// apps/admin/lib/firebase.ts
//
// Firebase client SDK, used only for staff mobile-OTP sign-in. Firebase
// sends the SMS and checks the code in the browser. The ID token it
// returns goes to POST /api/v1/auth/staff/otp/verify, which verifies it
// with firebase-admin and signs the staff member in.
//
// Uses the same Firebase project and the same project-level user list as the
// storefront and the Pandit Dashboard. Whether a number may enter the admin
// panel (and with which role) comes from the backend database, not Firebase.
// adminns.in must be listed under Firebase console → Authentication →
// Settings → Authorized domains, or Firebase refuses to send the SMS.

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
  const auth = getAuth(getFirebaseApp());
  // The project-level user list: no tenant. Clears a tenant left over from the old setup.
  if (auth.tenantId) auth.tenantId = null;
  return auth;
}

type RecaptchaWindow = typeof window & { __nsAdminRecaptcha?: RecaptchaVerifier };

// Invisible reCAPTCHA, required by Firebase phone auth. `containerId` must be
// the id of a div already on the page (the login page renders one).
function getRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  const w = window as RecaptchaWindow;
  if (!w.__nsAdminRecaptcha) {
    w.__nsAdminRecaptcha = new RecaptchaVerifier(getFirebaseAuth(), containerId, { size: "invisible" });
  }
  return w.__nsAdminRecaptcha;
}

/** Drops the cached reCAPTCHA after a failed send, so the next try starts clean. */
function resetRecaptcha(): void {
  const w = window as RecaptchaWindow;
  try {
    w.__nsAdminRecaptcha?.clear();
  } catch {
    // already gone
  }
  w.__nsAdminRecaptcha = undefined;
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
 * token; our own session (lib/adminAuth.ts) is what keeps staff signed in.
 */
export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // not signed in to Firebase, nothing to do
  }
}