// apps/panditji_DashBoard/components/referrals/ReferralStats.tsx
//
// Seven headline numbers for referred customers. All counted by the backend
// (GET /pandit/referrals/summary).

import Card from "../ui/Card";
import Skeleton from "../ui/Skeleton";
import type { ReferralSummary } from "../../lib/referrals";
import { formatCount, formatINR, formatPercent } from "../../lib/format";

interface ReferralStatsProps {
  summary?: ReferralSummary;
  rate?: number;
  loading?: boolean;
}

export default function ReferralStats({ summary: s, rate, loading = false }: ReferralStatsProps) {
  const items = [
    { label: "Total referred", value: formatCount(s?.total), sub: "Customers linked to you" },
    { label: "New this month", value: formatCount(s?.newThisMonth), sub: "Registered this month" },
    { label: "First-time buyers", value: formatCount(s?.firstTimeBuyers), sub: "Placed exactly 1 order" },
    { label: "Repeat customers", value: formatCount(s?.repeatCustomers), sub: "Placed 2 or more orders" },
    { label: "Orders from referrals", value: formatCount(s?.orders), sub: `${formatCount(s?.ordersDelivered)} delivered · ${formatCount(s?.ordersInProgress)} in progress` },
    { label: "Revenue generated", value: formatINR(s?.revenue), sub: "Order value, cancelled excluded" },
    { label: "Commission generated", value: formatINR(s?.commission), sub: rate !== undefined ? `Your ${formatPercent(rate)} of that revenue` : "Your share of that revenue" },
  ];
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
      {items.map((i) => (
        <Card key={i.label} className="flex flex-col gap-1.5 !p-[18px]">
          <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">{i.label}</span>
          {loading ? <Skeleton className="h-7 w-24" /> : <span className="num text-[26px] font-bold leading-tight">{i.value}</span>}
          <span className="text-[12.5px] text-slate">{i.sub}</span>
        </Card>
      ))}
    </div>
  );
}
