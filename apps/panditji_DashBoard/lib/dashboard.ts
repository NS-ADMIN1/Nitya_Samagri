// apps/panditji_DashBoard/lib/dashboard.ts
//
// The overview screen: headline numbers, the earnings chart and recent activity.
//
//   GET /pandit/dashboard                       → { data: Dashboard }
//   GET /pandit/earnings/chart?period=weekly    → { data: EarningsChart }
//
// Chart amounts are commission by order date, cancelled orders excluded.
// Weeks run Monday to Sunday; the yearly view follows the Indian financial
// year (April–March).

import useSWR from "swr";
import { fetchData } from "./api";
import type { ActivityItem } from "./types";

const P = "/api/v1/pandit";

export interface DashboardStats {
  /** Lifetime commission (pending + approved + paid). */
  totalEarnings: number;
  /** Approved and not yet paid — what can be withdrawn. */
  availableCommission: number;
  pendingCommission: number;
  paidCommission: number;
  payoutCount: number;
  customersReferred: number;
  newCustomersThisMonth: number;
  /** Delivered orders from referred customers. */
  successfulOrders: number;
  qrScans: number;
  /** Customers who registered after scanning the QR. */
  qrRegistrations: number;
  /** qrRegistrations ÷ qrScans × 100. */
  conversionRate: number;
  earnedToday: number;
  ordersToday: number;
}

export interface NextPayout {
  date: string;
  /** Estimate: approved balance so far; grows until the cut-off. */
  amount: number;
  /** e.g. "HDFC Bank ••••4521". */
  methodLabel: string;
  minimum: number;
}

export interface Dashboard {
  stats: DashboardStats;
  nextPayout: NextPayout | null;
  recentActivity: ActivityItem[];
}

export function useDashboard() {
  return useSWR<Dashboard>(`${P}/dashboard`, fetchData);
}

export type EarningsPeriod = "daily" | "weekly" | "monthly" | "yearly";

export const PERIOD_LABEL: Record<EarningsPeriod, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export interface ChartBucket {
  /** Short axis label: "17", "17 Nov", "Nov", "FY 2026–27". */
  label: string;
  /** Full label for the selected bar and screen readers: "17–23 Nov". */
  fullLabel: string;
  amount: number;
  /** The bucket that contains today. */
  current?: boolean;
}

export interface EarningsChart {
  period: EarningsPeriod;
  /** Oldest first: 14 days, 12 weeks, the months since joining, or financial years. */
  buckets: ChartBucket[];
}

export function useEarningsChart(period: EarningsPeriod) {
  return useSWR<EarningsChart>(`${P}/earnings/chart?period=${period}`, fetchData, { keepPreviousData: true });
}
