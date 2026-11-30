// apps/panditji_DashBoard/lib/orders.ts
//
// My Orders: orders placed by customers the Pandit referred, with the
// commission each one earns.
//
//   GET /pandit/orders?group=&commission=&range=&q=&sort=&dir=&page=&limit=
//                                              → { data: OrdersPage }
//   GET /pandit/orders/:orderId                → { data: { order: PanditOrderDetail } }
//   GET /pandit/orders/export?…same filters…   → CSV file
//
// Customer name, address and items are not sent, to protect customer privacy.

import useSWR from "swr";
import { api, fetchData, withQuery } from "./api";
import type { CommissionStatus, OrderGroup } from "./status";
import type { DateRange, Pagination, SortDir } from "./types";

const P = "/api/v1/pandit/orders";

export interface PanditOrder {
  id: string;
  /** e.g. "NS-ORD-56118". */
  orderId: string;
  orderDate: string;
  amount: number;
  /** Commission rate applied, in percent. */
  rate: number;
  commission: number;
  /** Backend Order.status. */
  orderStatus: string;
  commissionStatus: CommissionStatus;
}

export interface PanditOrderDetail extends PanditOrder {
  shippedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  approvedAt?: string;
  expectedApprovalAt?: string;
  paidAt?: string;
  payoutCode?: string;
}

export type OrderSort = "date" | "amount";

export interface OrderFilters {
  group: OrderGroup | "all";
  commission: Exclude<CommissionStatus, "void"> | "all";
  range: Exclude<DateRange, "custom">;
  q: string;
  sort: OrderSort;
  dir: SortDir;
  page: number;
  limit: number;
}

export const DEFAULT_ORDER_FILTERS: OrderFilters = {
  group: "all", commission: "all", range: "all", q: "", sort: "date", dir: "desc", page: 1, limit: 10,
};

export interface OrdersPage {
  orders: PanditOrder[];
  pagination: Pagination;
  /** Chip counts. `group` ignores the group filter; `commission` ignores the commission filter. */
  counts: {
    group: Record<"all" | OrderGroup, number>;
    commission: Record<"all" | Exclude<CommissionStatus, "void">, number>;
  };
  /** Totals for the rows that match every filter. */
  totals: { orders: number; amount: number; commission: number };
  /** Lifetime counts for the four cards at the top. */
  overall: Record<"all" | OrderGroup, number>;
}

function query(f: OrderFilters, withPage = true) {
  return {
    group: f.group === "all" ? undefined : f.group,
    commission: f.commission === "all" ? undefined : f.commission,
    range: f.range === "all" ? undefined : f.range,
    q: f.q.trim() || undefined,
    sort: f.sort,
    dir: f.dir,
    page: withPage ? f.page : undefined,
    limit: withPage ? f.limit : undefined,
  };
}

export function useOrders(filters: OrderFilters) {
  return useSWR<OrdersPage>(withQuery(P, query(filters)), fetchData, { keepPreviousData: true });
}

/** One order's details for the side panel; `null` key skips the request. */
export function useOrder(orderId: string | null) {
  return useSWR<{ order: PanditOrderDetail }>(orderId ? `${P}/${encodeURIComponent(orderId)}` : null, fetchData);
}

export function exportOrders(filters: OrderFilters, panditCode: string): Promise<void> {
  return api.download(withQuery(`${P}/export`, query(filters, false)), `${panditCode}-orders.csv`);
}
