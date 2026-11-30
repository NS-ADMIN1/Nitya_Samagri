// apps/panditji_DashBoard/components/earnings/NextPayoutCard.tsx
//
// "Next payout · ₹4,310 on 1 Dec 2026 to HDFC Bank ••••4521". Used on the
// dashboard (compact) and on My Earnings.

import Card from "../ui/Card";
import Button from "../ui/Button";
import Notice from "../ui/Notice";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { formatDate, formatINR } from "../../lib/format";

interface NextPayoutCardProps {
  payout?: { date: string; amount: number; methodLabel: string } | null;
  minimum?: number;
  loading?: boolean;
  /** Show the "View earnings & payouts" button (dashboard only). */
  showLink?: boolean;
}

export default function NextPayoutCard({ payout, minimum = 500, loading = false, showLink = true }: NextPayoutCardProps) {
  return (
    <Card as="section" aria-labelledby="next-payout-title" className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="next-payout-title" className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Next payout</h2>
        {payout && <StatusBadge tone="approved">Scheduled</StatusBadge>}
      </div>

      {loading ? (
        <>
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-3.5 w-48" />
        </>
      ) : payout ? (
        <>
          <span className="num text-[28px] font-bold leading-tight">{formatINR(payout.amount)}</span>
          <span className="text-slate">
            on <b className="text-navy">{formatDate(payout.date)}</b> to {payout.methodLabel}
          </span>
          <Notice tone="info">
            Commission approved before the payout date is added to it. Minimum payout is {formatINR(minimum)}.
          </Notice>
        </>
      ) : (
        <Notice tone="info">
          No payout is scheduled yet. One is set up once you have {formatINR(minimum)} of approved commission and a verified bank account or UPI ID.
        </Notice>
      )}

      {showLink && <Button variant="ghost" href="/earnings">View earnings &amp; payouts</Button>}
    </Card>
  );
}
