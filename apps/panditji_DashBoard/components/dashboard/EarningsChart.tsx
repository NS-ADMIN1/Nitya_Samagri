"use client";

// apps/panditji_DashBoard/components/dashboard/EarningsChart.tsx
//
// Earnings overview: Daily / Weekly / Monthly / Yearly bars. The current
// period is selected (saffron) to start with; tapping a bar shows its amount
// above the bars. Plain HTML bars, no chart package.

import { useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import Notice from "../ui/Notice";
import Skeleton from "../ui/Skeleton";
import Button from "../ui/Button";
import { PERIOD_LABEL, useEarningsChart, type EarningsPeriod } from "../../lib/dashboard";
import { formatINR } from "../../lib/format";

const PERIODS: EarningsPeriod[] = ["daily", "weekly", "monthly", "yearly"];

const FOOTNOTE: Record<EarningsPeriod, string> = {
  daily: "The last 14 days. Today's commission stays pending until the order is delivered and its return window closes.",
  weekly: "The last 12 weeks, Monday to Sunday. Tap any bar to see that week.",
  monthly: "Every month since you joined. Tap any bar to see that month.",
  yearly: "By Indian financial year (April–March). New years appear here as they begin.",
};

export default function EarningsChart() {
  const [period, setPeriod] = useState<EarningsPeriod>("weekly");
  const [picked, setPicked] = useState<number | null>(null);
  const { data, error, isLoading, mutate } = useEarningsChart(period);

  // While a new period loads, the previous bars stay (keepPreviousData) instead of flashing empty.
  const buckets = data?.buckets ?? [];
  const max = Math.max(1, ...buckets.map((b) => b.amount));
  const currentIndex = Math.max(0, buckets.findIndex((b) => b.current));
  const sel = picked !== null && picked < buckets.length ? picked : buckets.length ? (buckets.some((b) => b.current) ? currentIndex : buckets.length - 1) : -1;
  const selected = sel >= 0 ? buckets[sel] : undefined;
  const allZero = buckets.length > 0 && buckets.every((b) => b.amount === 0);

  function choose(next: EarningsPeriod) {
    setPeriod(next);
    setPicked(null);
  }

  return (
    <Card as="section" aria-labelledby="earnings-title" className="flex flex-col gap-4">
      <CardHeader
        id="earnings-title"
        title="Earnings overview"
        subtitle="Commission by order date · cancelled orders excluded"
        action={<FilterChips label="Earnings period" value={period} onChange={choose} options={PERIODS.map((p) => ({ id: p, label: PERIOD_LABEL[p] }))} />}
      />

      {error ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your earnings chart.
        </Notice>
      ) : isLoading && !buckets.length ? (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-[220px] w-full" />
        </div>
      ) : allZero ? (
        <EmptyState
          icon="qr"
          tone="saffron"
          title="No earnings in this period yet"
          text="When a family you serve orders with your QR code or link, your commission shows up here."
          action={<Button variant="gold" icon="whatsapp" href="/qr-code">Share my QR code</Button>}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-2.5" aria-live="polite">
            <span className="num text-[28px] font-bold">{formatINR(selected?.amount)}</span>
            <span className="text-sm text-slate">{selected ? `in ${selected.fullLabel}` : ""}</span>
          </div>
          <div className="flex h-[240px] items-end gap-1.5 border-b border-line px-1 sm:gap-2">
            {buckets.map((b, i) => {
              const on = i === sel;
              const height = b.amount ? Math.max(3, Math.round((b.amount / max) * 88)) : 1;
              return (
                <button
                  key={`${b.label}-${i}`}
                  type="button"
                  aria-label={`${b.fullLabel}: ${formatINR(b.amount)}`}
                  aria-pressed={on}
                  onClick={() => setPicked(i)}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className={`num whitespace-nowrap text-xs font-bold text-saffron-ink ${on ? "visible" : "invisible"}`}>{formatINR(b.amount)}</span>
                  <span
                    className={`w-full rounded-t-md transition-colors ${buckets.length === 1 ? "max-w-[120px]" : "max-w-[44px]"} ${on ? "bg-saffron" : b.amount ? "bg-navy hover:bg-navy-soft" : "bg-field"}`}
                    style={{ height: `${height}%` }}
                  />
                </button>
              );
            })}
          </div>
          <div className="-mt-2 flex gap-1.5 px-1 sm:gap-2" aria-hidden>
            {buckets.map((b, i) => (
              <span key={`${b.label}-l-${i}`} className="min-w-0 flex-1 truncate text-center text-xs text-slate">{b.label}</span>
            ))}
          </div>
          <Notice tone="info">{FOOTNOTE[period]}</Notice>
        </>
      )}
    </Card>
  );
}
