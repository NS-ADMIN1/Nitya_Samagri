// src/modules/pandit/dashboard.service.ts
//
// The Pandit Dashboard's overview: headline numbers, the next payout,
// recent activity and the earnings chart. Read only; every number comes
// from the Pandit's own commissions, payouts, referred customers and scans.
//
// Customers appear by first name and last initial only.
import { Types } from "mongoose";
import { Commission } from "../../database/models/Commission";
import { PanditProfile } from "../../database/models/PanditProfile";
import { Payout } from "../../database/models/Payout";
import { ReferralScan } from "../../database/models/ReferralScan";
import { User } from "../../database/models/User";
import { balancesFor, nextPayoutFor } from "./ledger.service";
import {
  ChartPeriod,
  chartBuckets,
  customerDisplayName,
  istDate,
  istParts,
  percentOf,
  round2,
  startOfIstDay,
} from "./pandit.rules";
import { getProgram } from "./program.service";

const RECENT_ITEMS = 8;

export async function getDashboard(userId: string) {
  const panditId = new Types.ObjectId(userId);
  const now = new Date();
  const today = startOfIstDay(now);
  const p = istParts(now);
  const monthStart = istDate(p.year, p.month, 1);

  const [program, money, customersReferred, newCustomersThisMonth, successfulOrders, qrScans, qrRegistrations, todayRows, recentActivity] =
    await Promise.all([
      getProgram(),
      balancesFor(panditId),
      User.countDocuments({ referredBy: panditId }),
      User.countDocuments({ referredBy: panditId, referredAt: { $gte: monthStart } }),
      Commission.countDocuments({ panditId, kind: "order", orderStatus: "delivered" }),
      ReferralScan.countDocuments({ panditId }),
      User.countDocuments({ referredBy: panditId, referralSource: "qr" }),
      Commission.aggregate([
        { $match: { panditId, kind: "order", status: { $ne: "void" }, orderDate: { $gte: today } } },
        { $group: { _id: null, sum: { $sum: "$amount" }, n: { $sum: 1 } } },
      ]),
      recentActivityFor(panditId),
    ]);

  const todayTotals = (todayRows as { sum: number; n: number }[])[0];

  return {
    stats: {
      totalEarnings: money.total,
      availableCommission: money.available,
      pendingCommission: money.pending,
      paidCommission: money.withdrawn,
      payoutCount: money.payoutCount,
      customersReferred,
      newCustomersThisMonth,
      successfulOrders,
      qrScans,
      qrRegistrations,
      conversionRate: percentOf(qrRegistrations, qrScans),
      earnedToday: round2(todayTotals?.sum ?? 0),
      ordersToday: todayTotals?.n ?? 0,
    },
    nextPayout: await nextPayoutFor(panditId, money.available, program),
    recentActivity,
  };
}

interface ActivityItem {
  id: string;
  type: "commission" | "referral" | "order" | "payout";
  event: string;
  title: string;
  detail: string;
  amount?: number;
  status?: string;
  createdAt: Date;
}

/** The latest happenings across commissions, new customers and payouts, newest first. */
async function recentActivityFor(panditId: Types.ObjectId): Promise<ActivityItem[]> {
  const [earned, approved, joined, payouts] = await Promise.all([
    Commission.find({ panditId, kind: "order" })
      .sort({ createdAt: -1 })
      .limit(RECENT_ITEMS)
      .select("orderCode amount rate status createdAt")
      .lean(),
    Commission.find({ panditId, kind: "order", approvedAt: { $exists: true } })
      .sort({ approvedAt: -1 })
      .limit(RECENT_ITEMS)
      .select("orderCode amount approvedAt")
      .lean(),
    User.find({ referredBy: panditId })
      .sort({ referredAt: -1 })
      .limit(RECENT_ITEMS)
      .select("name referralSource referredAt")
      .lean(),
    Payout.find({ panditId, status: { $in: ["processed", "rejected"] } })
      .sort({ processedAt: -1 })
      .limit(RECENT_ITEMS)
      .select("code amount methodLabel status note processedAt updatedAt")
      .lean(),
  ]);

  const items: ActivityItem[] = [
    ...earned.map((c) => ({
      id: `earned-${c._id}`,
      type: "commission" as const,
      event: "commission_earned",
      title: "Commission earned",
      detail: `Order ${c.orderCode} · ${c.rate}% commission`,
      amount: c.amount,
      status: c.status,
      createdAt: c.createdAt,
    })),
    ...approved.map((c) => ({
      id: `approved-${c._id}`,
      type: "commission" as const,
      event: "commission_approved",
      title: "Commission approved",
      detail: `Order ${c.orderCode} · ready for payout`,
      amount: c.amount,
      status: "approved",
      createdAt: c.approvedAt as Date,
    })),
    ...joined.map((u) => {
      const qr = u.referralSource === "qr";
      return {
        id: `joined-${u._id}`,
        type: "referral" as const,
        event: qr ? "referral_qr" : "referral_link",
        title: "New customer joined",
        detail: `${customerDisplayName(u.name)} · ${qr ? "scanned your QR code" : "used your link"}`,
        createdAt: u.referredAt as Date,
      };
    }),
    ...payouts.map((po) => {
      const sent = po.status === "processed";
      return {
        id: `payout-${po._id}`,
        type: "payout" as const,
        event: sent ? "payout_processed" : "payout_rejected",
        title: sent ? "Payout sent" : "Payout rejected",
        detail: sent ? `${po.code} to ${po.methodLabel}` : `${po.code} · ${po.note || "Please contact Nitya Samagri"}`,
        amount: po.amount,
        status: po.status,
        createdAt: (po.processedAt ?? po.updatedAt) as Date,
      };
    }),
  ];

  return items
    .filter((i) => i.createdAt)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, RECENT_ITEMS);
}

/**
 * GET /pandit/earnings/chart — commission by order date, cancelled orders
 * left out: 14 days, 12 weeks, the months since joining, or financial years.
 */
export async function getEarningsChart(userId: string, period: ChartPeriod) {
  const panditId = new Types.ObjectId(userId);
  const profile = await PanditProfile.findOne({ userId: panditId }).select("partnerSince createdAt").lean();
  const now = new Date();
  const buckets = chartBuckets(period, now, profile?.partnerSince ?? profile?.createdAt ?? now);
  const from = buckets[0].start;
  const to = buckets[buckets.length - 1].end;

  // Totals per India-time day, then into the chart's bars.
  const days = (await Commission.aggregate([
    { $match: { panditId, status: { $ne: "void" }, orderDate: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$orderDate", timezone: "+05:30" } },
        sum: { $sum: "$amount" },
      },
    },
  ])) as { _id: string; sum: number }[];

  const sums = buckets.map(() => 0);
  for (const day of days) {
    const [y, m, d] = day._id.split("-").map(Number);
    const at = istDate(y, m - 1, d).getTime();
    const i = buckets.findIndex((b) => at >= b.start.getTime() && at < b.end.getTime());
    if (i >= 0) sums[i] += day.sum;
  }

  return {
    period,
    buckets: buckets.map((b, i) => ({
      label: b.label,
      fullLabel: b.fullLabel,
      amount: Math.max(0, round2(sums[i])),
      ...(b.current ? { current: true } : {}),
    })),
  };
}
