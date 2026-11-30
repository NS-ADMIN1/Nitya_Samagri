// apps/panditji_DashBoard/lib/earnings.ts
//
// My Earnings and Payout History: balances, the next payout, payout rules,
// withdrawal requests and every payment made to the Pandit.
//
//   GET  /pandit/earnings                            → { data: Earnings }
//   GET  /pandit/payouts?status=&q=&page=&limit=     → { data: PayoutsPage }
//   POST /pandit/payouts/withdraw                    ← { amount, methodId } → { data: { payout } }
//   GET  /pandit/payouts/statement                   → PDF file
//
// Withdrawal requests only work when the Super Admin has turned them on
// (rules.withdrawalsEnabled). The backend checks the amount against the
// available balance and the minimum again; the checks here are only there to
// give a quick, clear message.

import useSWR, { mutate } from "swr";
import { api, fetchData, withQuery } from "./api";
import type { PayoutStatus } from "./status";
import type { Pagination } from "./types";

const P = "/api/v1/pandit";

export interface Balances {
  /** Lifetime commission. */
  total: number;
  /** Approved, not yet paid — can be withdrawn. */
  available: number;
  pending: number;
  /** Sum of processed payouts. */
  withdrawn: number;
  payoutCount: number;
}

export interface PayoutRules {
  minWithdrawal: number;
  /** Set by the Super Admin. */
  withdrawalsEnabled: boolean;
  /** Day of the month automatic payouts run, e.g. 1. */
  payoutDayOfMonth: number;
  /** Working days to process a withdrawal request. */
  processingDays: number;
}

export interface UpcomingPayout {
  date: string;
  amount: number;
  methodLabel: string;
}

export interface Earnings {
  balances: Balances;
  nextPayout: UpcomingPayout | null;
  rules: PayoutRules;
}

export function useEarnings() {
  return useSWR<Earnings>(`${P}/earnings`, fetchData);
}

export interface Payout {
  id: string;
  /** "PO-2611-0103" for monthly payouts, "WR-2611-0012" for withdrawal requests. */
  code: string;
  kind: "scheduled" | "withdrawal";
  date: string;
  amount: number;
  /** e.g. "HDFC Bank ••••4521" or "UPI · name@okaxis". */
  methodLabel: string;
  /** Bank transaction reference, once processed. */
  utr?: string;
  status: PayoutStatus;
  /** Plain-words detail: what it covers, or why it was rejected. */
  note?: string;
  expectedBy?: string;
}

export interface PayoutFilters {
  status: PayoutStatus | "all";
  q: string;
  page: number;
  limit: number;
}

export const DEFAULT_PAYOUT_FILTERS: PayoutFilters = { status: "all", q: "", page: 1, limit: 10 };

export interface PayoutsPage {
  payouts: Payout[];
  pagination: Pagination;
  counts: Record<"all" | PayoutStatus, number>;
}

export function usePayouts(filters: PayoutFilters) {
  const key = withQuery(`${P}/payouts`, {
    status: filters.status === "all" ? undefined : filters.status,
    q: filters.q.trim() || undefined,
    page: filters.page,
    limit: filters.limit,
  });
  return useSWR<PayoutsPage>(key, fetchData, { keepPreviousData: true });
}

/** Problem with a withdrawal amount in plain words, or null when it is fine. */
export function withdrawalError(amount: number, available: number, minimum: number): string | null {
  if (!amount) return "Enter the amount you want to withdraw.";
  if (amount < minimum) return `Minimum withdrawal is ₹${minimum.toLocaleString("en-IN")}.`;
  if (amount > available) return `You can withdraw up to ₹${available.toLocaleString("en-IN")} right now.`;
  return null;
}

export async function requestWithdrawal(amount: number, methodId: string): Promise<Payout> {
  const res = await api.post<{ data: { payout: Payout } }>(`${P}/payouts/withdraw`, { amount, methodId });
  await mutate((key) => typeof key === "string" && (key.startsWith(`${P}/payouts`) || key === `${P}/earnings` || key === `${P}/dashboard`));
  return res.data.payout;
}

export function downloadStatement(panditCode: string): Promise<void> {
  return api.download(`${P}/payouts/statement`, `${panditCode}-payout-statement.pdf`);
}
