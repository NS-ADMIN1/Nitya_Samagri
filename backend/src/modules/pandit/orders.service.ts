// src/modules/pandit/orders.service.ts
//
// My Orders: the orders placed by customers the Pandit referred, one row per
// order with the commission it earns. Built from the Pandit's own commission
// rows, so a Pandit can only ever see their own customers' orders.
//
// No customer name, address, phone or items are sent — only the order
// number, dates, amount, status and commission.
import { Types } from "mongoose";
import { Commission } from "../../database/models/Commission";
import { OrderTimeline } from "../../database/models/OrderTimeline";
import { Payout } from "../../database/models/Payout";
import { AppError } from "../../utils/AppError";
import { CsvColumn, toCsv } from "../../utils/csv";
import { escapeRegex } from "../../utils/escapeRegex";
import {
  COMMISSION_STATUS_LABEL,
  EXPORT_LIMIT,
  istDateLabel,
  ORDER_STATUS_LABEL,
} from "./commission.service";
import { CommissionStatus, DateRangeKey, ORDER_GROUP_STATUSES, OrderGroup, orderGroup, rangeBounds, round2 } from "./pandit.rules";

export interface OrderListQuery {
  group?: OrderGroup;
  commission?: Exclude<CommissionStatus, "void">;
  range?: Exclude<DateRangeKey, "custom">;
  q?: string;
  sort: "date" | "amount";
  dir: "asc" | "desc";
  page: number;
  limit: number;
}

type OrderRow = {
  _id: Types.ObjectId;
  orderCode: string;
  orderDate: Date;
  orderAmount: number;
  rate: number;
  amount: number;
  orderStatus: string;
  status: CommissionStatus;
};

const SORT_FIELD = { date: "orderDate", amount: "orderAmount" } as const;

/** Everything but the group and commission filters. */
function baseFilter(panditId: Types.ObjectId, q: Pick<OrderListQuery, "range" | "q">) {
  const filter: Record<string, unknown> = { panditId, kind: "order" };
  const { start } = rangeBounds(q.range, new Date());
  if (start) filter.orderDate = { $gte: start };
  if (q.q?.trim()) filter.orderCode = { $regex: escapeRegex(q.q.trim()), $options: "i" };
  return filter;
}

const groupMatch = (group?: OrderGroup) => (group ? { orderStatus: { $in: ORDER_GROUP_STATUSES[group] } } : {});
const commissionMatch = (status?: string) => (status ? { status } : {});

function toOrderView(r: OrderRow) {
  return {
    id: String(r._id),
    orderId: r.orderCode,
    orderDate: r.orderDate,
    amount: r.orderAmount,
    rate: r.rate,
    commission: r.status === "void" ? 0 : r.amount,
    orderStatus: r.orderStatus,
    commissionStatus: r.status,
  };
}

/** Counts of rows per order group. */
async function groupCounts(match: Record<string, unknown>) {
  const rows = (await Commission.aggregate([{ $match: match }, { $group: { _id: "$orderStatus", n: { $sum: 1 } } }])) as {
    _id: string;
    n: number;
  }[];
  const counts: Record<"all" | OrderGroup, number> = { all: 0, in_progress: 0, delivered: 0, cancelled: 0 };
  for (const row of rows) {
    counts[orderGroup(row._id)] += row.n;
    counts.all += row.n;
  }
  return counts;
}

export async function listOrders(userId: string, q: OrderListQuery) {
  const panditId = new Types.ObjectId(userId);
  const base = baseFilter(panditId, q);
  const filter = { ...base, ...groupMatch(q.group), ...commissionMatch(q.commission) };
  const dir = q.dir === "asc" ? 1 : -1;

  const [rows, byGroup, byCommission, totals, overall] = await Promise.all([
    Commission.find(filter)
      .sort({ [SORT_FIELD[q.sort]]: dir, _id: dir })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    groupCounts({ ...base, ...commissionMatch(q.commission) }),
    Commission.aggregate([
      { $match: { ...base, ...groupMatch(q.group), status: { $ne: "void" } } },
      { $group: { _id: "$status", n: { $sum: 1 } } },
    ]),
    Commission.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          n: { $sum: 1 },
          amount: { $sum: "$orderAmount" },
          commission: { $sum: { $cond: [{ $eq: ["$status", "void"] }, 0, "$amount"] } },
        },
      },
    ]),
    groupCounts({ panditId, kind: "order" }),
  ]);

  const commissionCounts: Record<"all" | "pending" | "approved" | "paid", number> = { all: 0, pending: 0, approved: 0, paid: 0 };
  for (const row of byCommission as { _id: "pending" | "approved" | "paid"; n: number }[]) {
    commissionCounts[row._id] = row.n;
    commissionCounts.all += row.n;
  }
  const total = (totals as { n: number; amount: number; commission: number }[])[0];

  return {
    orders: (rows as OrderRow[]).map(toOrderView),
    pagination: { page: q.page, limit: q.limit, total: total?.n ?? 0, pages: Math.ceil((total?.n ?? 0) / q.limit) },
    counts: { group: byGroup, commission: commissionCounts },
    totals: { orders: total?.n ?? 0, amount: round2(total?.amount ?? 0), commission: round2(total?.commission ?? 0) },
    overall,
  };
}

/** GET /pandit/orders/:orderId — one of the Pandit's own orders, with its dates. */
export async function getOrder(userId: string, orderCode: string) {
  const row = await Commission.findOne({ panditId: new Types.ObjectId(userId), kind: "order", orderCode }).lean();
  if (!row) throw new AppError("Order not found", 404);

  const [timeline, payout] = await Promise.all([
    OrderTimeline.find({ orderId: row.orderId }).sort({ createdAt: 1 }).select("status createdAt").lean(),
    row.payoutId ? Payout.findById(row.payoutId).select("code").lean() : null,
  ]);
  const firstAt = (statuses: string[]) => timeline.find((t) => statuses.includes(t.status))?.createdAt;

  return {
    order: {
      ...toOrderView(row as OrderRow),
      shippedAt: firstAt(["shipped"]),
      deliveredAt: row.deliveredAt ?? firstAt(["delivered"]),
      cancelledAt: firstAt(["cancelled", "returned", "refunded"]),
      approvedAt: row.approvedAt,
      expectedApprovalAt: row.status === "pending" ? row.expectedApprovalAt : undefined,
      paidAt: row.paidAt,
      payoutCode: payout?.code,
    },
  };
}

/** GET /pandit/orders/export — the same filters, every row (up to EXPORT_LIMIT), as CSV. */
export async function exportOrdersCsv(userId: string, q: Omit<OrderListQuery, "page" | "limit">): Promise<string> {
  const panditId = new Types.ObjectId(userId);
  const filter = { ...baseFilter(panditId, q), ...groupMatch(q.group), ...commissionMatch(q.commission) };
  const dir = q.dir === "asc" ? 1 : -1;

  const rows = (await Commission.find(filter)
    .sort({ [SORT_FIELD[q.sort]]: dir, _id: dir })
    .limit(EXPORT_LIMIT)
    .lean()) as OrderRow[];
  const views = rows.map(toOrderView);

  const columns: CsvColumn<(typeof views)[number]>[] = [
    { label: "Order", value: (r) => r.orderId },
    { label: "Order date", value: (r) => istDateLabel(r.orderDate) },
    { label: "Amount (₹)", value: (r) => r.amount },
    { label: "Rate (%)", value: (r) => r.rate },
    { label: "Commission (₹)", value: (r) => r.commission },
    { label: "Order status", value: (r) => ORDER_STATUS_LABEL[r.orderStatus] ?? r.orderStatus },
    { label: "Commission status", value: (r) => COMMISSION_STATUS_LABEL[r.commissionStatus] },
  ];
  return toCsv(columns, views);
}
