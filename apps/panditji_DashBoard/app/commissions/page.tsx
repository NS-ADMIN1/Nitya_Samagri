"use client";

// apps/panditji_DashBoard/app/commissions/page.tsx
//
// My Commissions: the rate (read-only), how a commission is calculated,
// where the money is now, and the full history, one row per order.
// Data: GET /pandit/commissions/summary and GET /pandit/commissions (lib/commissions.ts).

import PanditShell from "../../components/layout/PanditShell";
import CommissionCalculator from "../../components/commissions/CommissionCalculator";
import CommissionStages from "../../components/commissions/CommissionStages";
import CommissionTable from "../../components/commissions/CommissionTable";
import RateCard from "../../components/commissions/RateCard";
import { useCommissionSummary } from "../../lib/commissions";
import { useMe } from "../../lib/profile";

export default function CommissionsPage() {
  return (
    <PanditShell title="My Commissions" subtitle="Every order your customers place, the commission it earns, and where that money is now.">
      <CommissionsContent />
    </PanditShell>
  );
}

function CommissionsContent() {
  const { data: summary, isLoading } = useCommissionSummary();
  const { data: me } = useMe();
  const loading = isLoading && !summary;
  const rate = summary?.rate ?? me?.commissionRate;

  return (
    <>
      <div className="grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3">
        <RateCard rate={rate} rateSince={summary?.rateSince ?? me?.rateSince} panditCode={me?.panditCode} loading={loading && rate === undefined} />
        <CommissionCalculator rate={rate} />
        <CommissionStages summary={summary} loading={loading} />
      </div>
      <CommissionTable panditCode={me?.panditCode} joinedAt={me?.joinedAt} />
    </>
  );
}
