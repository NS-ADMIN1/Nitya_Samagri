// apps/panditji_DashBoard/lib/register.ts
//
// The registration form (/register): its answers, the checks done in the
// browser (the backend checks everything again), the draft kept in this tab,
// and the two calls to the backend:
//
//   POST /pandit-applications/check  ← { idToken }   after step 1
//        → { data: { phone, status: new | partner | pending | declined | other_account, appliedAt?, reason? } }
//   POST /pandit-applications        ← multipart: "data" (answers as JSON + idToken), optional "photo"
//        → 201 { data: { status: "pending", name, phone, appliedAt } }
//
// No sign-in is needed: the Firebase OTP token proves the mobile number. An
// application is not an account — the team approves it first.

import { apiUrl } from "./apiBase";
import { isEmail } from "./panditAuth";
import { PIN_PATTERN } from "./profile";
import type { RegisterText } from "./registerText";

export type Step = 1 | 2 | 3 | 4;

export interface RegisterForm {
  name: string;
  email: string;
  /** Kept as typed; sent as a number. */
  experienceYears: string;
  languages: string[];
  specializations: string[];
  bio: string;
  city: string;
  state: string;
  pin: string;
  address: string;
  confirmDetails: boolean;
  acceptTerms: boolean;
}

export const EMPTY_FORM: RegisterForm = {
  name: "",
  email: "",
  experienceYears: "",
  languages: [],
  specializations: [],
  bio: "",
  city: "",
  state: "",
  pin: "",
  address: "",
  confirmDetails: false,
  acceptTerms: false,
};

export const BIO_MAX = 300;

/**
 * The pages the "I agree" box points to. There are no Pandit Partner terms
 * or privacy policy pages yet: while these are empty the words show in bold
 * without a link. Put the addresses here once the pages are published.
 */
export const TERMS_URL = "";
export const PRIVACY_URL = "";
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type FieldErrors = Partial<Record<keyof RegisterForm | "photo", string>>;

/** Which step each answer is on, so a server complaint can send the Pandit back to it. */
export const FIELD_STEP: Record<keyof RegisterForm | "photo", Step> = {
  photo: 2,
  name: 2,
  email: 2,
  experienceYears: 2,
  languages: 2,
  specializations: 2,
  bio: 2,
  city: 3,
  state: 3,
  pin: 3,
  address: 3,
  confirmDetails: 4,
  acceptTerms: 4,
};

/** "+919876543210" → "+91 98765 43210" */
export function showPhone(phone: string): string {
  const d = phone.replace(/^\+91/, "");
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
}

// ── Checks (the backend checks again) ───────────────────────────────────────

export function checkAboutYou(f: RegisterForm, t: RegisterText): FieldErrors {
  const e: FieldErrors = {};
  if (f.name.trim().length < 2) e.name = t.errName;
  if (f.email.trim() && !isEmail(f.email)) e.email = t.errEmail;
  if (!/^\d{1,2}$/.test(f.experienceYears.trim())) e.experienceYears = t.errExperience;
  else if (Number(f.experienceYears) > 80) e.experienceYears = t.errExperienceMax;
  if (!f.languages.length) e.languages = t.errLanguages;
  if (!f.specializations.length) e.specializations = t.errPoojas;
  if (f.bio.trim().length > BIO_MAX) e.bio = t.errBio;
  return e;
}

export function checkWhereYouServe(f: RegisterForm, t: RegisterText): FieldErrors {
  const e: FieldErrors = {};
  if (f.city.trim().length < 2) e.city = t.errCity;
  if (!f.state) e.state = t.errState;
  if (!PIN_PATTERN.test(f.pin.trim())) e.pin = t.errPin;
  return e;
}

/** The photo the Pandit picked: a problem message, or null when it is fine. */
export function checkPhoto(file: File, t: RegisterText): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return t.errPhotoType;
  if (file.size > MAX_PHOTO_BYTES) return t.errPhotoSize;
  return null;
}

// ── Draft kept in this browser tab ──────────────────────────────────────────
// So a refresh or a slow network doesn't lose the answers. sessionStorage is
// cleared when the tab closes. The photo and the OTP token are never stored.

const DRAFT_KEY = "nitya_pandit_register_draft";

export interface RegisterDraft {
  form: RegisterForm;
  step: Step;
  /** The verified number, +91XXXXXXXXXX. */
  phone?: string;
  /** A photo had been chosen before the page reloaded. */
  hadPhoto?: boolean;
}

export function loadDraft(): RegisterDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as RegisterDraft;
    return { ...draft, form: { ...EMPTY_FORM, ...draft.form } };
  } catch {
    return null;
  }
}

export function saveDraft(draft: RegisterDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // private mode or storage full: the form still works, it just isn't kept
  }
}

export function clearDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // nothing to clear
  }
}

// ── Backend calls ───────────────────────────────────────────────────────────

export type NumberStatus = "new" | "partner" | "pending" | "declined" | "other_account";

export interface NumberCheck {
  phone: string;
  status: NumberStatus;
  appliedAt?: string;
  reason?: string;
}

export interface ApplicationReceipt {
  status: "pending";
  name: string;
  phone: string;
  appliedAt: string;
}

/** An error from the registration API, with the machine-readable `code` when the server sent one. */
export class RegisterError extends Error {
  status: number;
  code?: string;
  details?: { appliedAt?: string; reason?: string };
  fieldErrors: FieldErrors;

  constructor(message: string, status: number, code?: string, details?: RegisterError["details"], fieldErrors: FieldErrors = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.fieldErrors = fieldErrors;
  }
}

/** The number's state from an error's code (already_partner → partner, …), or null. */
export function statusFromError(err: unknown): NumberCheck["status"] | null {
  if (!(err instanceof RegisterError)) return null;
  switch (err.code) {
    case "already_partner":
      return "partner";
    case "application_pending":
      return "pending";
    case "application_declined":
      return "declined";
    case "number_in_use":
      return "other_account";
    default:
      return null;
  }
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), init);
  } catch {
    throw new RegisterError("Can't reach the server. Check your internet connection and try again.", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fieldErrors: FieldErrors = {};
    if (Array.isArray(body?.errors)) {
      for (const e of body.errors as { field?: string; message: string }[]) {
        const key = (e.field || "").split(".")[0] as keyof FieldErrors;
        if (key in FIELD_STEP && !fieldErrors[key]) fieldErrors[key] = e.message;
      }
    }
    throw new RegisterError(
      body?.message || "Something went wrong. Please try again.",
      res.status,
      typeof body?.code === "string" ? body.code : undefined,
      body?.details && typeof body.details === "object" ? body.details : undefined,
      fieldErrors
    );
  }
  return body.data as T;
}

/** After step 1: can this (just verified) number apply? */
export function checkNumber(idToken: string): Promise<NumberCheck> {
  return send<NumberCheck>("/pandit-applications/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
}

/** Sends the whole form, with the photo if one was chosen. */
export function submitApplication(idToken: string, form: RegisterForm, photo: File | null): Promise<ApplicationReceipt> {
  const answers = {
    idToken,
    name: form.name.trim(),
    email: form.email.trim().toLowerCase(),
    experienceYears: Number(form.experienceYears),
    languages: form.languages,
    specializations: form.specializations,
    bio: form.bio.trim(),
    city: form.city.trim(),
    state: form.state,
    pin: form.pin.trim(),
    address: form.address.trim(),
    confirmDetails: form.confirmDetails,
    acceptTerms: form.acceptTerms,
  };
  const body = new FormData();
  body.append("data", JSON.stringify(answers));
  if (photo) body.append("photo", photo);
  // No Content-Type header: the browser sets the multipart boundary itself.
  return send<ApplicationReceipt>("/pandit-applications", { method: "POST", body });
}
