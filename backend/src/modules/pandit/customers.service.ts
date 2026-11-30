// src/modules/pandit/customers.service.ts
//
// My Referrals: the customers who joined through the Pandit's QR code or
// link, how far each has got (registered, first order, repeat) and the
// commission they have brought in.
//
// Customer privacy: only a display name (first name + last initial) and a
// customer ID leave this file — never a phone number, email, address or
// what they bought.
import { Types } from "mongoose";
import { Commission } from "../../database/models/Commission";
import { PanditProfile } from "../../database/models/PanditProfile";
import { User } from "../../database/models/User";
import {
  chartBuckets,
  customerCode,
  customerDisplayName,
  DateRangeKey,
  istDate,
  istParts,
  rangeBounds,
  ReferralStatus,
  referralStatus,
  round2,
} from "./pandit.rules";

export type ReferralSource = "qr" | "link";

export interface CustomerStats {
  /** Orders placed, cancelled ones left out. */
  orders: number;
  delivered: number;
  /** Item value of those orders. */
  revenue: number;
  /** Commission from them (pending, approved or paid; adjustments included). */
  commission: number;
}

/** Every referred customer's order numbers, by customer id. */
export async function customerOrderStats(panditId: Types.ObjectId): Promise<Map<string, CustomerStats>> {
  const rows = (await Commission.aggregate([
    { $match: { panditId, status: { $ne: "void" } } },
    {
      $group: {
        _id: "$customerId",
        orders: { $sum: { $cond: [{ $eq: ["$kind", "order"] }, 1, 0] } },
        delivered: {
          $sum: { $cond: [{ $and: [{ $eq: ["$kind", "order"] }, { $eq: ["$orderStatus", "delivered"] }] }, 1, 0] },
        },
        revenue: { $sum: { $cond: [{ $eq: ["$kind", "order"] }, "$orderAmount", 0] } },
        commission: { $sum: "$amount" },
      },
    },
  ])) as ({ _id: Types.ObjectId } & CustomerStats)[];
  return new Map(rows.map((r) => [String(r._id), r]));
}

interface CustomerRow {
  id: string;
  customerCode: string;
  displayName: string;
  registeredAt: Date;
  source: ReferralSource;
  orders: number;
  status: ReferralStatus;
  commission: number;
  delivered: number;
  revenue: number;
}

/** Every customer this Pandit referred, with their numbers. */
async function referredCustomers(panditId: Types.ObjectId): Promise<CustomerRow[]> {
  const [users, stats] = await Promise.all([
    User.find({ referredBy: panditId }).select("name referralSource referredAt createdAt").lean(),
    customerOrderStats(panditId),
  ]);
  return users.map((u) => {
    const s = stats.get(String(u._id));
    const orders = s?.orders ?? 0;
    return {
      id: String(u._id),
      customerCode: customerCode(String(u._id)),
      displayName: customerDisplayName(u.name),
      registeredAt: u.referredAt ?? u.createdAt,
      source: (u.referralSource ?? "link") as ReferralSource,
      orders,
      status: referralStatus(orders),
      commission: round2(s?.commission ?? 0),
      delivered: s?.delivered ?? 0,
      revenue: round2(s?.revenue ?? 0),
    };
  });
}

/** GET /pandit/referrals/summary */
export async function getReferralSummary(userId: string) {
  const panditId = new Types.ObjectId(userId);
  const now = new Date();
  const p = istParts(now);
  const monthStart = istDate(p.year, p.month, 1);

  const [rows, profile] = await Promise.all([
    referredCustomers(panditId),
    PanditProfile.findOne({ userId: panditId }).select("partnerSince createdAt").lean(),
  ]);

  const months = chartBuckets("monthly", now, profile?.partnerSince ?? profile?.createdAt ?? now);
  const sum = (pick: (r: CustomerRow) => number) => rows.reduce((n, r) => n + pick(r), 0);

  return {
    total: rows.length,
    newThisMonth: rows.filter((r) => r.registeredAt >= monthStart).length,
    firstTimeBuyers: rows.filter((r) => r.status === "first_order").length,
    repeatCustomers: rows.filter((r) => r.status === "repeat").length,
    noOrderYet: rows.filter((r) => r.status === "registered").length,
    orders: sum((r) => r.orders),
    ordersDelivered: sum((r) => r.delivered),
    ordersInProgress: sum((r) => r.orders - r.delivered),
    revenue: round2(sum((r) => r.revenue)),
    commission: round2(sum((r) => r.commission)),
    bySource: {
      qr: rows.filter((r) => r.source === "qr").length,
      link: rows.filter((r) => r.source === "link").length,
    },
    byMonth: months.map((m) => ({
      label: m.label,
      count: rows.filter((r) => r.registeredAt >= m.start && r.registeredAt < m.end).length,
      ...(m.current ? { current: true } : {}),
    })),
  };
}

export interface ReferralListQuery {
  status?: ReferralStatus;
  source?: ReferralSource;
  range?: Exclude<DateRangeKey, "custom" | "7d">;
  q?: string;
  sort: "registered" | "orders" | "commission";
  dir: "asc" | "desc";
  page: number;
  limit: number;
}

const SORT_VALUE: Record<ReferralListQuery["sort"], (r: CustomerRow) => number> = {
  registered: (r) => r.registeredAt.getTime(),
  orders: (r) => r.orders,
  commission: (r) => r.commission,
};

/** GET /pandit/referrals — filtered, sorted and paged here (a Pandit's customers fit easily in memory). */
export async function listReferrals(userId: string, q: ReferralListQuery) {
  const panditId = new Types.ObjectId(userId);
  const { start } = rangeBounds(q.range, new Date());
  const search = q.q?.trim().toLowerCase();

  // Everything but the status filter (the status chips count these).
  const base = (await referredCustomers(panditId)).filter(
    (r) =>
      (!q.source || r.source === q.source) &&
      (!start || r.registeredAt >= start) &&
      (!search || r.customerCode.toLowerCase().includes(search) || r.displayName.toLowerCase().includes(search))
  );

  const counts: Record<"all" | ReferralStatus, number> = { all: base.length, registered: 0, first_order: 0, repeat: 0 };
  for (const r of base) counts[r.status]++;

  const rows = q.status ? base.filter((r) => r.status === q.status) : base;
  const dir = q.dir === "asc" ? 1 : -1;
  const value = SORT_VALUE[q.sort];
  rows.sort((a, b) => (value(a) - value(b)) * dir || (a.registeredAt.getTime() - b.registeredAt.getTime()) * -1);

  const page = rows.slice((q.page - 1) * q.limit, q.page * q.limit);
  return {
    customers: page.map((r) => ({
      id: r.id,
      customerCode: r.customerCode,
      displayName: r.displayName,
      registeredAt: r.registeredAt,
      source: r.source,
      orders: r.orders,
      status: r.status,
      commission: r.commission,
    })),
    pagination: { page: q.page, limit: q.limit, total: rows.length, pages: Math.ceil(rows.length / q.limit) },
    counts,
    totals: { commission: round2(rows.reduce((n, r) => n + r.commission, 0)) },
  };
}
