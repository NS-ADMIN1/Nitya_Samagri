// apps/web/lib/referral.ts
//
// Pandit referrals on the storefront.
//
// A Pandit's QR code opens /r/NSP1042?s=qr; their shared link opens
// /r/NSP1042. That page (app/r/[code]/page.tsx) calls recordReferralVisit()
// FROM THE BROWSER — so the backend counts the QR scan against the visitor's
// own connection — and, when the code is good, remembers it on this device
// for as many days as the backend says.
//
// When the visitor then creates an account (first phone OTP, or sign-up by
// email), the login page sends getReferral() along and the backend links the
// new customer to that Pandit. Existing customers are never moved to a
// Pandit; the backend ignores the code for them.

import { API_URL } from "./auth";

const KEY = "ns_referral";

export type ReferralSource = "qr" | "link";

export interface Referral {
  code: string;
  source: ReferralSource;
}

interface Stored extends Referral {
  expiresAt: number;
}

/** The referral this device is holding, or null (none, or it has run out). */
export function getReferral(): Referral | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Stored;
    if (!stored.code || Date.now() > stored.expiresAt) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return { code: stored.code, source: stored.source === "qr" ? "qr" : "link" };
  } catch {
    return null;
  }
}

export function saveReferral(referral: Referral, keepDays: number): void {
  if (typeof window === "undefined") return;
  const stored: Stored = { ...referral, expiresAt: Date.now() + Math.max(1, keepDays) * 24 * 60 * 60 * 1000 };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Storage can be full or blocked (private browsing) — the visit still counted.
  }
}

/** Forget the referral once an account has been created or signed in on this device. */
export function clearReferral(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nothing to do
  }
}

export type VisitResult =
  | { valid: false }
  | { valid: true; code: string; panditName: string; keepDays: number };

/** POST /referrals/visit — counts a QR scan and checks the code. Never throws. */
export async function recordReferralVisit(code: string, source: ReferralSource): Promise<VisitResult> {
  try {
    const res = await fetch(`${API_URL}/referrals/visit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, source }),
    });
    if (!res.ok) return { valid: false };
    const body = await res.json();
    return body?.data?.valid ? (body.data as VisitResult) : { valid: false };
  } catch {
    return { valid: false };
  }
}
