// apps/panditji_DashBoard/components/dashboard/StatsGrid.tsx
//
// The eight headline numbers on the dashboard. Every figure comes from the
// backend (GET /pandit/dashboard); nothing is added up here.

import StatCard from "../ui/StatCard";
import type { DashboardStats } from "../../lib/dashboard";
import { formatCount, formatDate, formatINR, formatPercent, plural } from "../../lib/format";

interface StatsGridProps {
  stats?: DashboardStats;
  joinedAt?: string;
  loading?: boolean;
}

export default function StatsGrid({ stats, joinedAt, loading = false }: StatsGridProps) {
  const s = stats;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
      <StatCard label="Total earnings" icon="rupee" tone="gold" loading={loading}
        value={formatINR(s?.totalEarnings)}
        sub={joinedAt ? `Lifetime commission since ${formatDate(joinedAt)}` : "Lifetime commission"} />
      <StatCard label="Available commission" icon="wallet" tone="green" loading={loading}
        value={formatINR(s?.availableCommission)} sub="Approved · ready to withdraw" />
      <StatCard label="Pending commission" icon="clock" tone="saffron" loading={loading}
        value={formatINR(s?.pendingCommission)} sub="Waiting for delivery + 7-day return window" />
      <StatCard label="Paid commission" icon="checkCircle" tone="navy" loading={loading}
        value={formatINR(s?.paidCommission)} sub={`Sent to your bank in ${plural(s?.payoutCount || 0, "payout")}`} />
      <StatCard label="Customers referred" icon="users" tone="navy" loading={loading}
        value={formatCount(s?.customersReferred)} sub={`+${formatCount(s?.newCustomersThisMonth)} joined this month`} />
      <StatCard label="Successful orders" icon="bag" tone="gold" loading={loading}
        value={formatCount(s?.successfulOrders)} sub="Delivered orders from your customers" />
      <StatCard label="Total QR scans" icon="scan" tone="saffron" loading={loading}
        value={formatCount(s?.qrScans)} sub="Since your QR code was issued" />
      <StatCard label="Conversion rate" icon="trend" tone="green" loading={loading}
        value={formatPercent(s?.conversionRate)}
        sub={`${formatCount(s?.qrRegistrations)} of ${formatCount(s?.qrScans)} scans became customers`} />
    </div>
  );
}
