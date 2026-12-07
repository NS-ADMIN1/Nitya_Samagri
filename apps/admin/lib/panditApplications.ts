// apps/admin/lib/panditApplications.ts
//
// Pandit registration applications sent from panditji.nityasamagri.in/register,
// for the Pandit partners → Applications page. Needs the partners.manage
// permission (the Super Admin has it; give it to others on Team & roles).
//
//   GET  /admin/pandits/applications?status=&q=&page=&limit=   → { applications, pagination, counts }
//   GET  /admin/pandits/applications/:id                       → one application (+ who reviewed it)
//   POST /admin/pandits/applications/:id/approve  { rate? }    → creates the Pandit (Pandit ID, rate, QR)
//   POST /admin/pandits/applications/:id/decline  { reason }   → the Pandit sees the reason at sign-in
//
// Approving uses the same backend code as adding a Pandit by hand, so the new
// Pandit can sign in at once with the mobile number they applied with.

import useSWR, { mutate } from "swr";
import { api } from "./api";
import type { Pagination } from "./orders";
import type { PillTone } from "../components/ui/StatusPill";

export const APPLICATIONS_PREFIX = "/api/v1/admin/pandits/applications";

export type ApplicationStatus = "pending" | "approved" | "declined";

export interface PanditApplication {
  id: string;
  status: ApplicationStatus;
  name: string;
  /** +91XXXXXXXXXX, proven with an OTP when they applied. */
  phone: string;
  /** Typed by the applicant, not verified; confirmed by link after approval. */
  email?: string;
  experienceYears: number;
  languages: string[];
  specializations: string[];
  bio?: string;
  photoUrl?: string;
  city: string;
  state: string;
  pin: string;
  address?: string;
  /** The team's reason, when declined. */
  reason?: string;
  reviewedAt?: string;
  /** Name of the staff member who reviewed it (detail only). */
  reviewedBy?: string;
  /** The Pandit account made on approval, and its Pandit ID ("NSP-1043"). */
  panditId?: string;
  panditCode?: string;
  appliedAt: string;
}

export interface ApplicationCounts {
  all: number;
  pending: number;
  approved: number;
  declined: number;
}

export interface ApplicationList {
  applications: PanditApplication[];
  pagination: Pagination;
  counts: ApplicationCounts;
}

export interface ApprovedPandit {
  id: string;
  name: string;
  panditCode: string;
  commissionRate?: number;
  status: string;
}

export interface ApproveResult {
  application: PanditApplication;
  pandit: ApprovedPandit;
  /** Things that didn't work after the account was made, e.g. the email confirmation. */
  warnings: string[];
}

export const APPLICATION_STATUS: Record<ApplicationStatus, { label: string; tone: PillTone }> = {
  pending: { label: "Waiting", tone: "orange" },
  approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "red" },
};

export function applicationsUrl(params: { status?: ApplicationStatus; q?: string; page?: number; limit?: number }): string {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.q) qs.set("q", params.q);
  qs.set("page", String(params.page || 1));
  qs.set("limit", String(params.limit || 20));
  return `${APPLICATIONS_PREFIX}?${qs.toString()}`;
}

export const applicationsFetcher = (url: string) => api.get<{ data: ApplicationList }>(url).then((r) => r.data);

export const applicationUrl = (id: string) => `${APPLICATIONS_PREFIX}/${encodeURIComponent(id)}`;
export const applicationFetcher = (url: string) => api.get<{ data: PanditApplication }>(url).then((r) => r.data);

/**
 * How many applications are waiting, for the menu and the tab. `undefined`
 * while loading, when switched off, or when the role has no access.
 * Checks again every minute.
 */
export function usePendingApplications(enabled = true): number | undefined {
  const { data } = useSWR(enabled ? applicationsUrl({ status: "pending", page: 1, limit: 1 }) : null, applicationsFetcher, {
    refreshInterval: 60_000,
    shouldRetryOnError: false,
  });
  return data?.counts.pending;
}

/** The programme's default commission rate (%), shown on the Approve form. */
export function useDefaultRate(): number | undefined {
  const { data } = useSWR(
    "/api/v1/admin/pandits/program",
    (url: string) => api.get<{ data: { defaultRate: number } }>(url).then((r) => r.data),
    { shouldRetryOnError: false },
  );
  return data?.defaultRate;
}

/** Reload every list, count and open application after a change. */
async function refreshApplications(): Promise<void> {
  await mutate((key) => typeof key === "string" && key.startsWith(APPLICATIONS_PREFIX));
}

/** Approve: creates the Pandit. Leave `rate` out to use the programme's default rate. */
export async function approveApplication(id: string, rate?: number): Promise<ApproveResult> {
  const res = await api.post<{ data: ApproveResult }>(`${applicationUrl(id)}/approve`, rate === undefined ? {} : { rate });
  await refreshApplications();
  return res.data;
}

/** Decline with a reason the applicant will see when they try to sign in. */
export async function declineApplication(id: string, reason: string): Promise<PanditApplication> {
  const res = await api.post<{ data: PanditApplication }>(`${applicationUrl(id)}/decline`, { reason: reason.trim() });
  await refreshApplications();
  return res.data;
}

/** "+919876543210" → "+91 98765 43210" */
export function showPhone(phone: string): string {
  const d = phone.replace(/^\+91/, "");
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone;
}
