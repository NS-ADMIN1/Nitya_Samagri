// apps/panditji_DashBoard/lib/referrals.ts
//
// My Referrals: customers linked to the Pandit through the QR code or link.
//
//   GET /pandit/referrals/summary                       → { data: ReferralSummary }
//   GET /pandit/referrals?status=&source=&range=&q=&sort=&dir=&page=&limit=
//                                                       → { data: ReferralsPage }
//
// Customer privacy: the backend sends only a display name (first name + last
// initial, e.g. "Ramesh T.") and the customer ID. Phone numbers, addresses,
// what they bought and how they paid never reach the portal.

import useSWR from "swr";
import { fetchData, withQuery } from "./api";
import type { ReferralSource, ReferralStatus } from "./status";
import type { DateRange, Pagination, SortDir } from "./types";

const P = "/api/v1/pandit/referrals";

export interface ReferralSummary {
  total: number;
  newThisMonth: number;
  firstTimeBuyers: number;
  repeatCustomers: number;
  noOrderYet: number;
  /** Orders from referred customers, cancelled excluded. */
  orders: number;
  ordersDelivered: number;
  ordersInProgress: number;
  /** Order value of those orders. */
  revenue: number;
  commission: number;
  bySource: Record<ReferralSource, number>;
  /** New customers per month since joining, oldest first. */
  byMonth: { label: string; count: number; current?: boolean }[];
}

export interface ReferredCustomer {
  id: string;
  /** e.g. "NSC-20921". */
  customerCode: string;
  /** First name + last initial, e.g. "Ramesh T.". */
  displayName: string;
  registeredAt: string;
  source: ReferralSource;
  /** Orders placed, cancelled excluded. */
  orders: number;
  status: ReferralStatus;
  commission: number;
}

export type ReferralSort = "registered" | "orders" | "commission";

export interface ReferralFilters {
  status: ReferralStatus | "all";
  source: ReferralSource | "all";
  range: Exclude<DateRange, "custom" | "7d">;
  q: string;
  sort: ReferralSort;
  dir: SortDir;
  page: number;
  limit: number;
}

export const DEFAULT_REFERRAL_FILTERS: ReferralFilters = {
  status: "all", source: "all", range: "all", q: "", sort: "registered", dir: "desc", page: 1, limit: 10,
};

export interface ReferralsPage {
  customers: ReferredCustomer[];
  pagination: Pagination;
  /** Per status, for the current source, date range and search. */
  counts: Record<"all" | ReferralStatus, number>;
  totals: { commission: number };
}

export function useReferralSummary() {
  return useSWR<ReferralSummary>(`${P}/summary`, fetchData);
}

export function useReferrals(f: ReferralFilters) {
  const key = withQuery(P, {
    status: f.status === "all" ? undefined : f.status,
    source: f.source === "all" ? undefined : f.source,
    range: f.range === "all" ? undefined : f.range,
    q: f.q.trim() || undefined,
    sort: f.sort,
    dir: f.dir,
    page: f.page,
    limit: f.limit,
  });
  return useSWR<ReferralsPage>(key, fetchData, { keepPreviousData: true });
}
