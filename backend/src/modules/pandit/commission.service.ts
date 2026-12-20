// src/modules/pandit/commission.service.ts
//
// Commissions: keeping each one in step with its order, approving them,
// and the My Commissions page (summary, list, CSV).
//
// When a commission is created
//   An order from a customer a Pandit referred earns commission once it is a
//   real order: cash on delivery at once, an online payment once it is paid.
//   The Pandit must be active, and (if the programme has a limit) the order
//   must fall inside the customer's referral window. The rate is the
//   Pandit's rate at that moment and never changes afterwards.
//
// Keeping it in step (syncCommissionForOrder)
//   Called after every order change (order and payment services) and again
//   every hour by jobs/panditCommissions.job.ts, so a missed call is caught.
//   What to change is decided by planCommissionSync() in pandit.rules.ts;
//   running it twice changes nothing.
//
// Approval (approveDueCommissions)
//   Once the order has been delivered for the programme's approval days and
//   no return is open, the commission is approved and counts towards payouts.
import { Types } from "mongoose";
import { Commission, ICommission } from "../../database/models/Commission";
import { Order } from "../../database/models/Order";
import { OrderItem } from "../../database/models/OrderItem";
import { OrderTimeline } from "../../database/models/OrderTimeline";
import { PanditProfile } from "../../database/models/PanditProfile";
import { Payout } from "../../database/models/Payout";
import { ReturnRequest } from "../../database/models/ReturnRequest";
import { User } from "../../database/models/User";
import { alertTeam } from "../../notifications/order.notifications";
import { AppError } from "../../utils/AppError";
import { CsvColumn, toCsv } from "../../utils/csv";
import { escapeRegex } from "../../utils/escapeRegex";
import { logger } from "../../utils/logger";
import { notifyPandit } from "./notification.service";
import {
  approvalDate,
  commissionAmount,
  commissionBase,
  CommissionStatus,
  DateRangeKey,
  formatRupees,
  isDueForApproval,
  isVoidOrderStatus,
  istParts,
  MONTHS,
  planCommissionSync,
  rangeBounds,
  round2,
  withinAttribution,
} from "./pandit.rules";
import { getProgram, ProgramRules } from "./program.service";

const OPEN_RETURN = ["requested", "approved", "picked_up"];
const APPROVE_BATCH = 500;
export const EXPORT_LIMIT = 5000;

type LeanOrder = {
  _id: Types.ObjectId;
  orderId: string;
  userId: Types.ObjectId;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod?: string;
  paymentStatus: string;
  refundAmount?: number;
  createdAt: Date;
};

const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

// ── Keeping commissions in step with orders ───────────────────────────

/**
 * What the commission is worked out on now: items after the coupon, less
 * anything returned and refunded (a refunded return request, or part of the
 * payment given back).
 */
async function currentBase(order: LeanOrder): Promise<number> {
  const returns = await ReturnRequest.find({ orderId: order._id, status: "refunded" }).select("orderItemId").lean();
  let returnedItems = 0;
  if (returns.length) {
    const items = await OrderItem.find({ _id: { $in: returns.map((r) => r.orderItemId) } }).select("total").lean();
    returnedItems = items.reduce((sum, i) => sum + i.total, 0);
  }
  const moneyBack =
    order.paymentStatus === "partially_refunded" && order.total > 0 ? (order.refundAmount ?? 0) * (order.subtotal / order.total) : 0;

  return commissionBase({ subtotal: order.subtotal, discount: order.discount, returnedValue: Math.max(returnedItems, moneyBack) });
}

/** When the order was delivered, from its timeline (falls back to now). */
async function deliveredAt(orderId: Types.ObjectId): Promise<Date> {
  const entry = await OrderTimeline.findOne({ orderId, status: "delivered" }).sort({ createdAt: 1 }).select("createdAt").lean();
  return entry?.createdAt ?? new Date();
}

/** A real order: cash on delivery, or paid online. */
function isRealOrder(order: LeanOrder): boolean {
  return order.paymentMethod === "cod" || ["paid", "partially_refunded"].includes(order.paymentStatus);
}

async function createCommission(order: LeanOrder, program: ProgramRules): Promise<void> {
  if (isVoidOrderStatus(order.status) || !isRealOrder(order)) return;

  // Everybody is a customer, so any account that was referred and then orders earns the Pandit commission.
  const customer = await User.findById(order.userId).select("referredBy referredAt").lean();
  if (!customer?.referredBy) return;
  if (!withinAttribution(customer.referredAt ?? order.createdAt, order.createdAt, program.attributionMonths)) return;

  const profile = await PanditProfile.findOne({ userId: customer.referredBy, partnerStatus: "active" }).select("commissionRate").lean();
  if (!profile) return;

  const rate = profile.commissionRate ?? program.defaultRate;
  const base = await currentBase(order);
  const amount = commissionAmount(base, rate);
  const delivered = order.status === "delivered" ? await deliveredAt(order._id) : undefined;

  try {
    await Commission.create({
      panditId: customer.referredBy,
      kind: "order",
      orderId: order._id,
      orderCode: order.orderId,
      customerId: order.userId,
      orderDate: order.createdAt,
      orderAmount: base,
      rate,
      amount,
      orderStatus: order.status,
      status: "pending",
      deliveredAt: delivered,
      expectedApprovalAt: delivered ? approvalDate(delivered, program.approvalDays) : undefined,
    });
  } catch (err) {
    if (isDuplicateKey(err)) return; // another sync created it a moment ago
    throw err;
  }

  notifyPandit(customer.referredBy, {
    type: "order",
    title: "Your customer placed an order",
    body: `Order ${order.orderId} earns you ${formatRupees(amount)}. It is approved once the order is delivered and the ${program.approvalDays}-day return window has closed.`,
    action: { label: "View orders", href: "/orders" },
  });
}

/**
 * Bring the commission for one order up to date with the order — creating
 * it, updating it, ending it or taking money back. Safe to run any number
 * of times, from anywhere.
 */
export async function syncCommissionForOrder(orderRef: Types.ObjectId | string): Promise<void> {
  const order = (await Order.findById(orderRef)
    .select("orderId userId status subtotal discount total paymentMethod paymentStatus refundAmount createdAt")
    .lean()) as LeanOrder | null;
  if (!order) return;

  const program = await getProgram();
  const rows = await Commission.find({ orderId: order._id }).lean();
  const row = rows.find((r) => r.kind === "order");
  const adjustment = rows.find((r) => r.kind === "adjustment") ?? null;

  if (!row) {
    await createCommission(order, program);
    return;
  }

  const steps = planCommissionSync({
    orderStatus: order.status,
    base: await currentBase(order),
    now: new Date(),
    approvalDays: program.approvalDays,
    commission: row,
    adjustment,
  });

  for (const step of steps) {
    if (step.type === "set") {
      const fields = { ...step.fields };
      if (fields.deliveredAt) {
        // Use the real delivery time, in case this sync runs late.
        fields.deliveredAt = await deliveredAt(order._id);
        fields.expectedApprovalAt = approvalDate(fields.deliveredAt, program.approvalDays);
      }
      await Commission.updateOne({ _id: row._id }, { $set: fields });
    } else if (step.type === "void") {
      const ended = await Commission.updateOne(
        { _id: row._id, status: { $in: ["pending", "approved"] } },
        { $set: { status: "void", voidReason: step.reason } }
      );
      if (ended.modifiedCount) {
        notifyPandit(row.panditId, {
          type: "commission",
          title: "Commission cancelled",
          body: `${step.reason} (${row.orderCode}), so its ${formatRupees(row.amount)} commission won't be paid.`,
          action: { label: "View commissions", href: "/commissions" },
        });
      }
    } else if (step.type === "adjust") {
      await adjustPaidCommission(row, step.amount, !adjustment);
    } else {
      alertTeam(order.orderId, `Pandit commission: ${step.message}`);
    }
  }
}

type PaidRow = Pick<ICommission, "orderId" | "panditId" | "customerId" | "orderCode" | "orderDate" | "rate" | "orderStatus">;

/** Take back (part of) a commission that was already paid, from the next payout. */
async function adjustPaidCommission(row: PaidRow, amount: number, isNew: boolean) {
  if (amount === 0) {
    await Commission.updateOne({ orderId: row.orderId, kind: "adjustment", status: { $ne: "paid" } }, { $set: { status: "void", amount: 0 } });
    return;
  }

  const now = new Date();
  const set = { amount, status: "approved", approvedAt: now, orderStatus: row.orderStatus };
  const insert = {
    panditId: row.panditId,
    customerId: row.customerId,
    orderCode: row.orderCode,
    orderDate: row.orderDate,
    orderAmount: 0,
    rate: row.rate,
  };
  try {
    await Commission.updateOne({ orderId: row.orderId, kind: "adjustment" }, { $set: set, $setOnInsert: insert }, { upsert: true });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    await Commission.updateOne({ orderId: row.orderId, kind: "adjustment" }, { $set: set });
  }

  if (isNew) {
    notifyPandit(row.panditId, {
      type: "commission",
      title: "Commission taken back",
      body: `Order ${row.orderCode} was returned after its commission was paid. ${formatRupees(-amount)} will come off your next payout.`,
      action: { label: "View commissions", href: "/commissions" },
    });
  }
}

/** Fire-and-forget version for the order and payment services: a problem is logged, never thrown. */
export function syncCommissionInBackground(orderRef: Types.ObjectId | string): void {
  syncCommissionForOrder(orderRef).catch((err) =>
    logger.error("Pandit commission sync failed", { err, order: String(orderRef) })
  );
}

/** The hourly catch-up: every referred customer's order changed since `since`. */
export async function syncRecentOrders(since: Date): Promise<number> {
  const orders = await Order.find({ updatedAt: { $gte: since } }).select("_id userId").lean();
  if (!orders.length) return 0;

  const userIds = [...new Set(orders.map((o) => String(o.userId)))];
  const referred = await User.find({ _id: { $in: userIds }, referredBy: { $exists: true } }).select("_id").lean();
  const referredIds = new Set(referred.map((u) => String(u._id)));

  let synced = 0;
  for (const order of orders) {
    if (!referredIds.has(String(order.userId))) continue;
    try {
      await syncCommissionForOrder(order._id);
      synced++;
    } catch (err) {
      logger.error("Pandit commission sync failed", { err, order: String(order._id) });
    }
  }
  return synced;
}

/** Approve every pending commission whose return window has closed. Returns how many were approved. */
export async function approveDueCommissions(now = new Date()): Promise<number> {
  const due = await Commission.find({
    kind: "order",
    status: "pending",
    orderStatus: "delivered",
    expectedApprovalAt: { $lte: now },
  })
    .limit(APPROVE_BATCH)
    .select("orderId")
    .lean();
  if (!due.length) return 0;

  // First catch anything that changed on the order (a late return or refund).
  for (const c of due) await syncCommissionForOrder(c.orderId);

  const orderIds = due.map((c) => c.orderId);
  const [rows, openReturns] = await Promise.all([
    Commission.find({ orderId: { $in: orderIds }, kind: "order" }).select("panditId orderId status orderStatus expectedApprovalAt").lean(),
    ReturnRequest.distinct("orderId", { orderId: { $in: orderIds }, status: { $in: OPEN_RETURN } }),
  ]);
  const hasOpenReturn = new Set(openReturns.map(String));

  const byPandit = new Map<string, { total: number; count: number }>();
  for (const c of rows) {
    if (!isDueForApproval(c, now, hasOpenReturn.has(String(c.orderId)))) continue;
    const approved = await Commission.findOneAndUpdate(
      { _id: c._id, status: "pending", orderStatus: "delivered" },
      { $set: { status: "approved", approvedAt: now } },
      { new: true }
    )
      .select("panditId amount")
      .lean();
    if (!approved) continue;
    const key = String(approved.panditId);
    const sum = byPandit.get(key) ?? { total: 0, count: 0 };
    sum.total = round2(sum.total + approved.amount);
    sum.count++;
    byPandit.set(key, sum);
  }

  for (const [panditId, { total, count }] of byPandit) {
    notifyPandit(panditId, {
      type: "commission",
      title: "Commission approved",
      body: `${formatRupees(total)} from ${count} order${count === 1 ? "" : "s"} is approved and added to your available balance.`,
      action: { label: "View earnings", href: "/earnings" },
    });
  }
  return [...byPandit.values()].reduce((n, s) => n + s.count, 0);
}

// ── My Commissions ────────────────────────────────────────────────────

export const COMMISSION_STATUS_LABEL: Record<CommissionStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  paid: "Paid",
  void: "Void",
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "Placed",
  confirmed: "Confirmed",
  processing: "Packed",
  ready_for_pickup: "Ready to ship",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  NDR: "Delivery retry",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
  refunded: "Refunded",
};

/** 24 Nov 2026 (India time), for CSV files. */
export function istDateLabel(date?: Date | null): string {
  if (!date) return "";
  const p = istParts(date);
  return `${p.day} ${MONTHS[p.month]} ${p.year}`;
}

export async function getCommissionSummary(userId: string) {
  const panditId = new Types.ObjectId(userId);
  const [profile, program, byStatus] = await Promise.all([
    PanditProfile.findOne({ userId: panditId }).select("commissionRate rateSince partnerSince createdAt").lean(),
    getProgram(),
    Commission.aggregate([{ $match: { panditId } }, { $group: { _id: "$status", sum: { $sum: "$amount" } } }]),
  ]);
  if (!profile) throw new AppError("Pandit profile not found", 404);

  const sums: Record<string, number> = {};
  for (const row of byStatus as { _id: string; sum: number }[]) sums[row._id] = row.sum;
  const pending = round2(sums.pending ?? 0);
  const approved = round2(sums.approved ?? 0);
  const paid = round2(sums.paid ?? 0);

  return {
    rate: profile.commissionRate ?? program.defaultRate,
    rateSince: profile.rateSince ?? profile.partnerSince ?? profile.createdAt,
    lifetime: round2(pending + approved + paid),
    pending,
    approved,
    paid,
  };
}

export interface CommissionListQuery {
  status?: CommissionStatus;
  range?: DateRangeKey;
  from?: string;
  to?: string;
  q?: string;
  sort: "date" | "amount" | "commission";
  dir: "asc" | "desc";
  page: number;
  limit: number;
}

function listFilter(panditId: Types.ObjectId, q: Omit<CommissionListQuery, "page" | "limit" | "sort" | "dir">) {
  const filter: Record<string, unknown> = { panditId };
  const { start, end } = rangeBounds(q.range, new Date(), q.from, q.to);
  if (start || end) filter.orderDate = { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) };
  if (q.q?.trim()) filter.orderCode = { $regex: escapeRegex(q.q.trim()), $options: "i" };
  return filter;
}

const SORT_FIELD = { date: "orderDate", amount: "orderAmount", commission: "amount" } as const;

type CommissionRow = {
  _id: Types.ObjectId;
  orderCode: string;
  orderDate: Date;
  orderAmount: number;
  rate: number;
  amount: number;
  orderStatus: string;
  status: CommissionStatus;
  approvedAt?: Date;
  expectedApprovalAt?: Date;
  paidAt?: Date;
  payoutId?: Types.ObjectId;
};

async function payoutCodes(rows: CommissionRow[]): Promise<Map<string, string>> {
  const ids = rows.map((r) => r.payoutId).filter(Boolean);
  if (!ids.length) return new Map();
  const payouts = await Payout.find({ _id: { $in: ids } }).select("code").lean();
  return new Map(payouts.map((p) => [String(p._id), p.code]));
}

function toCommissionView(r: CommissionRow, codes: Map<string, string>) {
  return {
    id: String(r._id),
    orderId: r.orderCode,
    orderDate: r.orderDate,
    orderAmount: r.orderAmount,
    rate: r.rate,
    amount: r.status === "void" ? 0 : r.amount,
    orderStatus: r.orderStatus,
    status: r.status,
    approvedAt: r.approvedAt,
    expectedApprovalAt: r.status === "pending" ? r.expectedApprovalAt : undefined,
    paidAt: r.paidAt,
    payoutCode: r.payoutId ? codes.get(String(r.payoutId)) : undefined,
  };
}

export async function listCommissions(userId: string, q: CommissionListQuery) {
  const panditId = new Types.ObjectId(userId);
  const base = listFilter(panditId, q);
  const filter = q.status ? { ...base, status: q.status } : base;
  const dir = q.dir === "asc" ? 1 : -1;

  const [rows, byStatus, totals] = await Promise.all([
    Commission.find(filter)
      .sort({ [SORT_FIELD[q.sort]]: dir, _id: dir })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Commission.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    Commission.aggregate([
      { $match: filter },
      { $group: { _id: null, n: { $sum: 1 }, sum: { $sum: { $cond: [{ $eq: ["$status", "void"] }, 0, "$amount"] } } } },
    ]),
  ]);

  const counts: Record<string, number> = { all: 0, pending: 0, approved: 0, paid: 0, void: 0 };
  for (const row of byStatus as { _id: string; n: number }[]) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }
  const total = (totals as { n: number; sum: number }[])[0];
  const codes = await payoutCodes(rows as CommissionRow[]);

  return {
    commissions: (rows as CommissionRow[]).map((r) => toCommissionView(r, codes)),
    pagination: { page: q.page, limit: q.limit, total: total?.n ?? 0, pages: Math.ceil((total?.n ?? 0) / q.limit) },
    counts,
    totals: { orders: total?.n ?? 0, commission: round2(total?.sum ?? 0) },
  };
}

/** GET /pandit/commissions/export — the same filters, every row (up to EXPORT_LIMIT), as CSV. */
export async function exportCommissionsCsv(userId: string, q: Omit<CommissionListQuery, "page" | "limit">): Promise<string> {
  const panditId = new Types.ObjectId(userId);
  const base = listFilter(panditId, q);
  const filter = q.status ? { ...base, status: q.status } : base;
  const dir = q.dir === "asc" ? 1 : -1;

  const rows = (await Commission.find(filter)
    .sort({ [SORT_FIELD[q.sort]]: dir, _id: dir })
    .limit(EXPORT_LIMIT)
    .lean()) as CommissionRow[];
  const codes = await payoutCodes(rows);
  const views = rows.map((r) => toCommissionView(r, codes));

  const columns: CsvColumn<(typeof views)[number]>[] = [
    { label: "Order", value: (r) => r.orderId },
    { label: "Order date", value: (r) => istDateLabel(r.orderDate) },
    { label: "Order amount (₹)", value: (r) => r.orderAmount },
    { label: "Rate (%)", value: (r) => r.rate },
    { label: "Commission (₹)", value: (r) => r.amount },
    { label: "Order status", value: (r) => ORDER_STATUS_LABEL[r.orderStatus] ?? r.orderStatus },
    { label: "Commission status", value: (r) => COMMISSION_STATUS_LABEL[r.status] },
    { label: "Expected approval", value: (r) => istDateLabel(r.expectedApprovalAt) },
    { label: "Approved on", value: (r) => istDateLabel(r.approvedAt) },
    { label: "Paid on", value: (r) => istDateLabel(r.paidAt) },
    { label: "Payout", value: (r) => r.payoutCode ?? "" },
  ];
  return toCsv(columns, views);
}