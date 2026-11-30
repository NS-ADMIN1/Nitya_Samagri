// apps/panditji_DashBoard/lib/profile.ts
//
// Who is signed in, their profile, payout accounts (bank / UPI) and
// verification checks.
//
//   GET   /pandit/me                       → { data: PanditMe }
//   GET   /pandit/profile                  → { data: { profile, verification } }
//   PATCH /pandit/profile                  ← ProfileUpdate
//   POST  /pandit/profile/photo            ← multipart "photo" (reviewed before it shows)
//   GET   /pandit/payout-methods           → { data: { methods } }
//   POST  /pandit/payout-methods/bank      ← { accountHolder, accountNumber, ifsc }
//   POST  /pandit/payout-methods/upi       ← { upiId }
//   POST  /pandit/sessions/logout-others   signs out every other device → { data: { accessToken, refreshToken } } for this one
//
// Bank and UPI details come back masked; the full numbers never reach the
// browser after they are submitted. Every change is verified by Nitya
// Samagri before money is sent, and payouts keep going to the current
// verified account until then.

import useSWR, { mutate } from "swr";
import { api, fetchData } from "./api";
import { setPanditSession } from "./panditAuth";
import type { PanditMe } from "./types";
import type { VerificationStatus } from "./status";

const P = "/api/v1/pandit";

// ── Signed-in Pandit ────────────────────────────────────────────────────────
export function useMe() {
  return useSWR<PanditMe>(`${P}/me`, fetchData, { revalidateOnFocus: true });
}

// ── Profile ─────────────────────────────────────────────────────────────────
export interface Profile {
  name: string;
  phone: string;
  phoneVerified: boolean;
  email?: string;
  emailVerified: boolean;
  address?: string;
  city: string;
  state: string;
  pin?: string;
  experienceYears?: number;
  languages: string[];
  specializations: string[];
  photoUrl?: string;
  /** "pending" while a new photo is being reviewed. */
  photoStatus: "approved" | "pending" | "none";
  partnerSince: string;
  /** 0–100, worked out by the backend. */
  completeness: number;
  /** What would complete the profile, e.g. "Add a UPI ID in your own name". */
  completenessHint?: string;
}

export type ProfileUpdate = Partial<Pick<Profile,
  "name" | "email" | "address" | "city" | "state" | "pin" | "experienceYears" | "languages" | "specializations">>;

export interface VerificationCheck {
  key: "mobile" | "email" | "pan" | "bank" | "upi" | "photo";
  label: string;
  /** Masked detail, e.g. "HDFC Bank ••••4521". */
  detail: string;
  status: VerificationStatus;
  /** Why it failed, in plain words. */
  reason?: string;
  updatedAt?: string;
}

export interface ProfileData {
  profile: Profile;
  verification: VerificationCheck[];
}

export function useProfile() {
  return useSWR<ProfileData>(`${P}/profile`, fetchData);
}

async function refreshProfile(): Promise<void> {
  await Promise.all([mutate(`${P}/profile`), mutate(`${P}/me`)]);
}

export async function updateProfile(update: ProfileUpdate): Promise<void> {
  await api.patch(`${P}/profile`, update);
  await refreshProfile();
}

export async function uploadPhoto(file: File): Promise<void> {
  const form = new FormData();
  form.append("photo", file);
  await api.upload(`${P}/profile/photo`, form);
  await refreshProfile();
}

export async function logoutOtherDevices(): Promise<void> {
  // Every session ends, this one included; the reply carries fresh tokens for
  // this device, which must replace the old ones or it is signed out too.
  const res = await api.post<{ data?: { accessToken?: string; refreshToken?: string } }>(`${P}/sessions/logout-others`);
  if (res?.data?.accessToken && res.data.refreshToken) {
    setPanditSession({ accessToken: res.data.accessToken, refreshToken: res.data.refreshToken });
  }
}

// ── Payout accounts ─────────────────────────────────────────────────────────
export interface PayoutMethod {
  id: string;
  type: "bank" | "upi";
  /** Display label, already masked: "HDFC Bank ••••4521" or "rakesh.mishra@okaxis". */
  label: string;
  holderName?: string;
  bankName?: string;
  /** Last 4 digits only. */
  accountLast4?: string;
  ifsc?: string;
  upiId?: string;
  status: VerificationStatus;
  /** Plain-words reason when status is "failed". */
  reason?: string;
  verifiedAt?: string;
  isDefault: boolean;
}

export function usePayoutMethods() {
  return useSWR<{ methods: PayoutMethod[] }>(`${P}/payout-methods`, fetchData);
}

async function refreshMethods(): Promise<void> {
  await Promise.all([mutate(`${P}/payout-methods`), refreshProfile(), mutate(`${P}/earnings`)]);
}

export interface BankAccountInput {
  accountHolder: string;
  accountNumber: string;
  ifsc: string;
}

export async function submitBankAccount(input: BankAccountInput): Promise<void> {
  await api.post(`${P}/payout-methods/bank`, input);
  await refreshMethods();
}

export async function submitUpi(upiId: string): Promise<void> {
  await api.post(`${P}/payout-methods/upi`, { upiId: upiId.trim() });
  await refreshMethods();
}

// ── Form checks (the backend checks again) ──────────────────────────────────
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UPI_PATTERN = /^[\w.\-]{2,}@[a-zA-Z]{2,}$/;
export const PIN_PATTERN = /^[1-9]\d{5}$/;

// ── Choices on the profile form ─────────────────────────────────────────────
export const LANGUAGE_OPTIONS = [
  "Hindi", "Sanskrit", "English", "Bhojpuri", "Maithili", "Awadhi",
  "Bengali", "Marathi", "Gujarati", "Punjabi", "Odia", "Telugu", "Tamil", "Kannada",
];

export const SPECIALIZATION_OPTIONS = [
  "Griha Pravesh", "Satyanarayan Katha", "Rudrabhishek", "Vivah Sanskar", "Havan",
  "Mundan Sanskar", "Navgraha Shanti", "Lakshmi Puja", "Ganesh Puja", "Pitru Paksha Shraddh",
];

/** 28 states and 8 union territories. */
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
  "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka",
  "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim",
  "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];