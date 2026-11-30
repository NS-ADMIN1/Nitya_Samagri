"use client";

// apps/panditji_DashBoard/app/referrals/page.tsx
//
// My Referrals: customers who joined Nitya Samagri through the Pandit's QR
// code or link — totals, new customers per month, QR vs link, and the list.
// Data: GET /pandit/referrals/summary and GET /pandit/referrals (lib/referrals.ts).

import PanditShell from "../../components/layout/PanditShell";
import MonthlyJoinsChart from "../../components/referrals/MonthlyJoinsChart";
import ReferralStats from "../../components/referrals/ReferralStats";
import ReferralTable from "../../components/referrals/ReferralTable";
import SourceSplit from "../../components/referrals/SourceSplit";
import Button from "../../components/ui/Button";
import Notice from "../../components/ui/Notice";
import { useMe } from "../../lib/profile";
import { useReferralSummary } from "../../lib/referrals";

export default function ReferralsPage() {
  return (
    <PanditShell title="My Referrals" subtitle="Customers who joined Nitya Samagri through your QR code or link.">
      <ReferralsContent />
    </PanditShell>
  );
}

function ReferralsContent() {
  const { data, error, isLoading, mutate } = useReferralSummary();
  const { data: me } = useMe();
  const loading = isLoading && !data;

  return (
    <>
      {error && !data && (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your referral numbers. Check your internet connection and try again.
        </Notice>
      )}

      <ReferralStats summary={data} rate={me?.commissionRate} loading={loading} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <MonthlyJoinsChart months={data?.byMonth} loading={loading} />
        <div className="flex min-w-0 flex-col gap-6">
          <SourceSplit qr={data?.bySource.qr} link={data?.bySource.link} loading={loading} />
          <Notice tone="info" icon="shield">
            <b>Customer privacy.</b> You see only the first name, last initial and customer ID. Phone numbers, addresses, what they
            bought and how they paid are never shown to Pandits.
          </Notice>
        </div>
      </div>

      <ReferralTable total={data?.total} />
    </>
  );
}