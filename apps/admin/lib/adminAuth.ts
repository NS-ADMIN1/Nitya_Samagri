// apps/admin/lib/adminAuth.ts
//
// Staff session handling. Sign-in is OTP only, with no passwords:
//   • Email:  a 6-digit code sent to an @nityasamagri.in or @adminns.in address
//             (POST /auth/staff/email-code/send, then /auth/staff/email-code/verify).
//   • Mobile: a Firebase SMS OTP; its ID token goes to POST /auth/staff/otp/verify.
// The backend only lets existing staff accounts in (admin, super_admin,
// order_manager, warehouse, support) and refuses everyone else.

import { apiUrl } from "./apiBase";

const SESSION_KEY = "nitya_admin_session";

export interface AdminUser {
  id: string;
  name: string;
  email?: string;
  role: string;
}

export interface AdminSession {
  accessToken: string;
  refreshToken: string;
  user?: AdminUser;
}

export function getAdminSession(): AdminSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAdminSession(session: Partial<AdminSession>): void {
  if (typeof window === "undefined") return;
  const existing = getAdminSession();
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...existing, ...session }));
}

export function isAdminAuthed(): boolean {
  return !!getAdminSession()?.accessToken;
}

export function clearAdminSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

/** Email domains staff sign in with. Kept in step with the backend (utils/validators.ts). */
export const STAFF_EMAIL_DOMAINS = ["nityasamagri.in", "adminns.in"] as const;

/** True when the email ends in @nityasamagri.in or @adminns.in. */
export function isStaffEmail(email: string): boolean {
  const value = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
  return (STAFF_EMAIL_DOMAINS as readonly string[]).includes(value.split("@").pop() || "");
}

/** A 10-digit Indian mobile number (with or without +91 / 0) as +91XXXXXXXXXX, or null. */
export function toStaffPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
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
  if (!res.ok) throw new Error(body?.errors?.[0]?.message || body?.message || fallback);
  return body as T;
}

function saveLogin(body: { data: { accessToken: string; refreshToken: string; user?: AdminUser } }): AdminSession {
  const session: AdminSession = {
    accessToken: body.data.accessToken,
    refreshToken: body.data.refreshToken,
    user: body.data.user,
  };
  setAdminSession(session);
  return session;
}

/** Step 1 (email): ask for a sign-in code. */
export async function sendStaffEmailCode(email: string): Promise<void> {
  const value = email.trim().toLowerCase();
  if (!isStaffEmail(value)) throw new Error("Use your staff email ending in @nityasamagri.in or @adminns.in.");
  await post("/auth/staff/email-code/send", { email: value }, "We couldn't send the code. Please try again.");
}

/** Step 2 (email): check the code and start the session. */
export async function verifyStaffEmailCode(email: string, code: string): Promise<AdminSession> {
  const body = await post<{ data: { accessToken: string; refreshToken: string; user?: AdminUser } }>(
    "/auth/staff/email-code/verify",
    { email: email.trim().toLowerCase(), code },
    "That code is incorrect or has expired."
  );
  return saveLogin(body);
}

/** Step 2 (mobile): send the Firebase ID token and start the session. */
export async function verifyStaffPhoneOtp(idToken: string): Promise<AdminSession> {
  const body = await post<{ data: { accessToken: string; refreshToken: string; user?: AdminUser } }>(
    "/auth/staff/otp/verify",
    { idToken },
    "We couldn't verify the OTP. Please try again."
  );
  return saveLogin(body);
}