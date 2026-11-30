// apps/panditji_DashBoard/lib/commissions.ts
//
// My Commissions: the rate card, where the money is, and one row per order.
//
//   GET /pandit/commissions/summary                     → { data: CommissionSummary }
//   GET /pandit/commissions?status=&range=&from=&to=&q=&sort=&dir=&page=&limit=
//                                                       → { data: CommissionsPage }
//   GET /pandit/commissions/export?…same filters…       → CSV file
//
// The commission on each order is worked out by the backend from the rate
// that applied when the order was placed. The Pandit can see the rate but
// never change it — only the Super Admin can.

import useSWR from "swr";
import { api, fetchData, withQuery } from "./api";
import type { CommissionStatus } from "./status";
import type { DateRange, Pagination, SortDir } from "./types";

const P = "/api/v1/pandit/commissions";

export interface CommissionSummary {
  /** Current rate in percent. */
  rate: number;
  rateSince: string;
  lifetime: number;
  pending: number;
  approved: number;
  paid: number;
}

export interface Commission {
  id: string;
  /** e.g. "NS-ORD-56118". */
  orderId: string;
  orderDate: string;
  orderAmount: number;
  /** Rate applied to this order, in percent. */
  rate: number;
  /** 0 when void. */
  amount: number;
  /** Backend Order.status. */
  orderStatus: string;
  status: CommissionStatus;
  approvedAt?: string;
  /** When approval is expected (delivered orders still in the return window). */
  expectedApprovalAt?: string;
  paidAt?: string;
  payoutCode?: string;
}

export type CommissionSort = "date" | "amount" | "commission";

export interface CommissionFilters {
  status: CommissionStatus | "all";
  range: DateRange;
  /** yyyy-mm-dd, only with range "custom". */
  from?: string;
  to?: string;
  q: string;
  sort: CommissionSort;
  dir: SortDir;
  page: number;
  limit: number;
}

export const DEFAULT_COMMISSION_FILTERS: CommissionFilters = {
  status: "all", range: "all", q: "", sort: "date", dir: "desc", page: 1, limit: 10,
};

export interface CommissionsPage {
  commissions: Commission[];
  pagination: Pagination;
  /** Rows per status for the current date range and search (status filter ignored). */
  counts: Record<"all" | CommissionStatus, number>;
  /** Totals for the rows that match every filter. */
  totals: { orders: number; commission: number };
}

function query(f: CommissionFilters, withPage = true) {
  return {
    status: f.status === "all" ? undefined : f.status,
    range: f.range === "all" ? undefined : f.range,
    from: f.range === "custom" ? f.from : undefined,
    to: f.range === "custom" ? f.to : undefined,
    q: f.q.trim() || undefined,
    sort: f.sort,
    dir: f.dir,
    page: withPage ? f.page : undefined,
    limit: withPage ? f.limit : undefined,
  };
}

export function useCommissionSummary() {
  return useSWR<CommissionSummary>(`${P}/summary`, fetchData);
}

export function useCommissions(filters: CommissionFilters) {
  return useSWR<CommissionsPage>(withQuery(P, query(filters)), fetchData, { keepPreviousData: true });
}

export function exportCommissions(filters: CommissionFilters, panditCode: string): Promise<void> {
  return api.download(withQuery(`${P}/export`, query(filters, false)), `${panditCode}-commissions.csv`);
}

/** Example shown in the calculator. The real figure always comes from the backend. */
export function exampleCommission(orderAmount: number, rate: number): number {
  return Math.round(orderAmount * rate) / 100;
}
