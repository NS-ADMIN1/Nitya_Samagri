"use client";

// apps/panditji_DashBoard/components/qr/QrPerformance.tsx
//
// Scan-to-commission numbers, for the QR code or for the referral link:
// scans → registered → placed an order, plus delivered orders and commission.
// Every number is recorded and counted by the backend.

import { useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import FilterChips from "../ui/FilterChips";
import Skeleton from "../ui/Skeleton";
import type { QrInfo, SourceStats } from "../../lib/qr";
import { formatCount, formatDate, formatINR, formatPercent } from "../../lib/format";

type Source = "qr" | "link";

function pct(part: number, whole: number | null): string {
  if (!whole) return "";
  return `${formatPercent(Math.round((part / whole) * 1000) / 10)}`;
}

function kpis(source: Source, s: SourceStats) {
  return [
    source === "qr"
      ? { label: "Total scans", value: formatCount(s.scans), sub: "Times your QR was scanned" }
      : { label: "Link opens", value: "—", sub: "Link clicks are not counted yet" },
    { label: "Customers registered", value: formatCount(s.registered), sub: s.scans ? `${pct(s.registered, s.scans)} of scans became customers` : "Joined using your link" },
    { label: "Successful orders", value: formatCount(s.successfulOrders), sub: `Delivered orders from ${source === "qr" ? "QR" : "link"} customers` },
    { label: "Commission earned", value: formatINR(s.commission), sub: `${formatPercent(s.commissionShare)} of your lifetime commission` },
  ];
}

function funnel(source: Source, s: SourceStats) {
  // `of` is how the step reads as a share of the one before it: "79% of registered".
  const steps = source === "qr" && s.scans !== null
    ? [{ label: "QR scans", of: "scans", value: s.scans }, { label: "Registered", of: "registered", value: s.registered }, { label: "Placed an order", of: "", value: s.ordered }]
    : [{ label: "Registered via link", of: "registered", value: s.registered }, { label: "Placed an order", of: "", value: s.ordered }];
  const top = Math.max(1, steps[0].value);
  return steps.map((step, i) => ({
    ...step,
    width: Math.max(4, (step.value / top) * 100),
    note: i === 0 ? "" : `${pct(step.value, steps[i - 1].value)} of ${steps[i - 1].of}`,
    color: ["bg-navy", "bg-gold", "bg-saffron"][i],
  }));
}

interface QrPerformanceProps {
  qr?: QrInfo;
  loading?: boolean;
}

export default function QrPerformance({ qr, loading = false }: QrPerformanceProps) {
  const [source, setSource] = useState<Source>("qr");
  const stats = qr?.stats[source];

  return (
    <Card as="section" aria-labelledby="perf-title" className="flex flex-col gap-5">
      <CardHeader
        id="perf-title"
        title="QR code performance"
        subtitle={qr ? `Since your QR code was issued on ${formatDate(qr.issuedAt)}` : undefined}
        action={
          <FilterChips
            label="Where customers came from"
            value={source}
            onChange={setSource}
            options={[{ id: "qr", label: "Via QR code" }, { id: "link", label: "Via referral link" }]}
          />
        }
      />

      {loading || !stats ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4" aria-busy>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-[14px]" />)}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
            {kpis(source, stats).map((k) => (
              <div key={k.label} className="flex flex-col gap-1.5 rounded-[14px] border border-[#EEEFF2] p-4">
                <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">{k.label}</span>
                <span className="num text-[26px] font-bold leading-tight">{k.value}</span>
                <span className="text-[13px] text-slate">{k.sub}</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">From scan to order</span>
            {funnel(source, stats).map((f) => (
              <div key={f.label} className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="w-[170px] font-medium">{f.label}</span>
                <div className="h-7 min-w-[200px] flex-1 overflow-hidden rounded-lg bg-mist" aria-hidden>
                  <div className={`h-full rounded-lg ${f.color}`} style={{ width: `${f.width}%` }} />
                </div>
                <span className="num w-[170px] text-right">
                  <b>{formatCount(f.value)}</b> <span className="text-[12.5px] text-slate">{f.note}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
