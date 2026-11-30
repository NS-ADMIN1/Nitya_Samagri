// apps/panditji_DashBoard/components/earnings/BalanceCards.tsx
//
// Total earnings, available balance (with the Withdraw button), pending
// balance and total withdrawn. Figures from GET /pandit/earnings.

import type { ReactNode } from "react";
import StatCard from "../ui/StatCard";
import type { Balances } from "../../lib/earnings";
import { formatDate, formatINR, plural } from "../../lib/format";

interface BalanceCardsProps {
  balances?: Balances;
  joinedAt?: string;
  loading?: boolean;
  /** The Withdraw button (or nothing when withdrawals are off). */
  withdrawAction?: ReactNode;
}

export default function BalanceCards({ balances, joinedAt, loading = false, withdrawAction }: BalanceCardsProps) {
  const b = balances;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
      <StatCard label="Total earnings" icon="rupee" tone="gold" loading={loading}
        value={formatINR(b?.total)} sub={joinedAt ? `Lifetime commission since ${formatDate(joinedAt)}` : "Lifetime commission"} />
      <StatCard label="Available balance" icon="wallet" tone="saffron" highlight loading={loading}
        value={formatINR(b?.available)} sub="Approved and ready to withdraw" action={withdrawAction} />
      <StatCard label="Pending balance" icon="clock" tone="navy" loading={loading}
        value={formatINR(b?.pending)} sub="Becomes available after delivery + 7 days" />
      <StatCard label="Total withdrawn" icon="checkCircle" tone="green" loading={loading}
        value={formatINR(b?.withdrawn)} sub={`Paid to you in ${plural(b?.payoutCount || 0, "payout")}`} />
    </div>
  );
}
