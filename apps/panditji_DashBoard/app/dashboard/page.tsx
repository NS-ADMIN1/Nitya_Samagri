"use client";

// apps/panditji_DashBoard/app/dashboard/page.tsx
//
// The overview: greeting, the eight headline numbers, the earnings chart,
// recent activity, the next payout and the QR card.
// Data: GET /pandit/dashboard and GET /pandit/me (see lib/dashboard.ts).

import PanditShell from "../../components/layout/PanditShell";
import CommissionSteps from "../../components/dashboard/CommissionSteps";
import EarningsChart from "../../components/dashboard/EarningsChart";
import QrMiniCard from "../../components/dashboard/QrMiniCard";
import RecentActivity from "../../components/dashboard/RecentActivity";
import StatsGrid from "../../components/dashboard/StatsGrid";
import WelcomeBanner from "../../components/dashboard/WelcomeBanner";
import NextPayoutCard from "../../components/earnings/NextPayoutCard";
import Button from "../../components/ui/Button";
import Notice from "../../components/ui/Notice";
import { useDashboard } from "../../lib/dashboard";
import { formatLongDate } from "../../lib/format";
import { getPanditSession } from "../../lib/panditAuth";
import { useMe } from "../../lib/profile";
import { useQr } from "../../lib/qr";

export default function DashboardPage() {
  return (
    <PanditShell title="Dashboard" subtitle={formatLongDate()}>
      <DashboardContent />
    </PanditShell>
  );
}

function DashboardContent() {
  const { data, error, isLoading, mutate } = useDashboard();
  const { data: me } = useMe();
  const { data: qr } = useQr();
  const stats = data?.stats;
  const loading = isLoading && !data;

  return (
    <>
      <WelcomeBanner
        name={me?.name || getPanditSession()?.user?.name || "Pandit ji"}
        panditCode={me?.panditCode}
        rate={me?.commissionRate}
        available={stats?.availableCommission}
        earnedToday={stats?.earnedToday}
        ordersToday={stats?.ordersToday}
        referralUrl={qr?.referralUrl}
        loading={loading}
      />

      {error && !data && (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your dashboard. Check your internet connection and try again. Your money is safe.
        </Notice>
      )}

      <StatsGrid stats={stats} joinedAt={me?.joinedAt} loading={loading} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <EarningsChart />
          <RecentActivity items={data?.recentActivity} loading={loading} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <NextPayoutCard payout={data?.nextPayout} minimum={data?.nextPayout?.minimum} loading={loading} />
          <QrMiniCard scans={stats?.qrScans} customers={stats?.qrRegistrations} />
          <CommissionSteps />
        </div>
      </div>
    </>
  );
}
