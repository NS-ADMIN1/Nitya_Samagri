// apps/panditji_DashBoard/lib/panditAuth.ts
//
// Pandit session handling. Sign-in is OTP only, with no passwords — the same
// model as the admin panel and the storefront:
//   • Mobile: a Firebase SMS OTP; its ID token goes to POST /auth/pandit/otp/verify.
//   • Email:  a 6-digit code sent to the Pandit's registered email
//             (POST /auth/pandit/email-code/send, then /auth/pandit/email-code/verify).
// Only accounts the Super Admin has created and approved (role "pandit") get
// in; the backend refuses everyone else and never creates an account here.
// New Pandits apply on /register (lib/register.ts); until the team approves
// the application, sign-in answers "under review" (SignInError.code).
// Email sign-in works for the Pandit's verified email only.

import { apiUrl } from "./apiBase";

const SESSION_KEY = "nitya_pandit_session";

export interface PanditUser {
  id: string;
  name: string;
  role: string; // "pandit"
  /** Public Pandit ID shown on the QR card, e.g. "NSP-1042". */
  panditCode?: string;
  phone?: string;
  email?: string;
}

export interface PanditSession {
  accessToken: string;
  refreshToken: string;
  user?: PanditUser;
}

export function getPanditSession(): PanditSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setPanditSession(session: Partial<PanditSession>): void {
  if (typeof window === "undefined") return;
  const existing = getPanditSession();
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...existing, ...session }));
}

export function isPanditAuthed(): boolean {
  return !!getPanditSession()?.accessToken;
}

export function clearPanditSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

/** A plain email address check (the backend checks it again). */
export function isEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** A 10-digit Indian mobile number (with or without +91 / 0) as +91XXXXXXXXXX, or null. */
export function toIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

type LoginBody = { data: { accessToken: string; refreshToken: string; user?: PanditUser } };

/**
 * A refused sign-in. `code` says why when the server knows, e.g.
 * "application_pending" / "application_declined" (sent the registration form
 * but not approved) or "not_registered"; `details` has the application date
 * and the team's reason.
 */
export class SignInError extends Error {
  status: number;
  code?: string;
  details?: { appliedAt?: string; reason?: string };

  constructor(message: string, status: number, code?: string, details?: SignInError["details"]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function post<T>(path: string, payload: unknown, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Can't reach the server. Check your internet connection and try again.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new SignInError(
      body?.errors?.[0]?.message || body?.message || fallback,
      res.status,
      typeof body?.code === "string" ? body.code : undefined,
      body?.details && typeof body.details === "object" ? body.details : undefined
    );
  }
  return body as T;
}

function saveLogin(body: LoginBody): PanditSession {
  const session: PanditSession = {
    accessToken: body.data.accessToken,
    refreshToken: body.data.refreshToken,
    user: body.data.user,
  };
  setPanditSession(session);
  return session;
}

/** Step 1 (email): ask for a sign-in code. */
export async function sendPanditEmailCode(email: string): Promise<void> {
  const value = email.trim().toLowerCase();
  if (!isEmail(value)) throw new Error("Enter a valid email address.");
  await post("/auth/pandit/email-code/send", { email: value }, "We couldn't send the code. Please try again.");
}

/** Step 2 (email): check the code and start the session. */
export async function verifyPanditEmailCode(email: string, code: string): Promise<PanditSession> {
  const body = await post<LoginBody>(
    "/auth/pandit/email-code/verify",
    { email: email.trim().toLowerCase(), code },
    "That code is incorrect or has expired."
  );
  return saveLogin(body);
}

/** Step 2 (mobile): send the Firebase ID token and start the session. */
export async function verifyPanditPhoneOtp(idToken: string): Promise<PanditSession> {
  const body = await post<LoginBody>(
    "/auth/pandit/otp/verify",
    { idToken },
    "We couldn't verify the OTP. Please try again."
  );
  return saveLogin(body);
}

/**
 * Ends the session on the server (POST /auth/logout revokes the refresh
 * token) and on this device. Always clears the local session, even offline.
 */
export async function logoutPandit(): Promise<void> {
  const session = getPanditSession();
  if (session?.accessToken) {
    try {
      await fetch(apiUrl("/auth/logout"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` },
      });
    } catch {
      // offline: the local session is cleared below anyway
    }
  }
  clearPanditSession();
}