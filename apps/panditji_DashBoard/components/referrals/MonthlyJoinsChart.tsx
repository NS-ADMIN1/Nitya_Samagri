// apps/panditji_DashBoard/components/referrals/MonthlyJoinsChart.tsx
//
// New customers each month since joining (the current month in saffron).
// Plain HTML bars, no chart package.

import Card, { CardHeader } from "../ui/Card";
import Skeleton from "../ui/Skeleton";
import type { ReferralSummary } from "../../lib/referrals";

interface MonthlyJoinsChartProps {
  months?: ReferralSummary["byMonth"];
  loading?: boolean;
}

export default function MonthlyJoinsChart({ months = [], loading = false }: MonthlyJoinsChartProps) {
  const max = Math.max(1, ...months.map((m) => m.count));
  return (
    <Card as="section" aria-labelledby="joins-title" className="flex flex-col gap-4">
      <CardHeader id="joins-title" title="New customers each month" subtitle="By registration date · this month is so far" />
      {loading ? (
        <Skeleton className="h-[200px] w-full" />
      ) : months.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate">No customers have joined through you yet.</p>
      ) : (
        <>
          <ul className="flex h-[200px] items-end gap-2.5 border-b border-line px-1.5 sm:gap-3.5">
            {months.map((m) => (
              <li key={m.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" aria-label={`${m.label}: ${m.count} new customers`}>
                <b className="num text-[13px]">{m.count}</b>
                <span
                  aria-hidden
                  className={`w-full max-w-[48px] rounded-t-md ${m.current ? "bg-saffron" : "bg-navy"}`}
                  style={{ height: `${m.count ? Math.max(3, Math.round((m.count / max) * 80)) : 1}%` }}
                />
              </li>
            ))}
          </ul>
          <div className="-mt-2 flex gap-2.5 px-1.5 sm:gap-3.5" aria-hidden>
            {months.map((m) => (
              <span key={m.label} className="min-w-0 flex-1 truncate text-center text-xs text-slate">{m.label}</span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
