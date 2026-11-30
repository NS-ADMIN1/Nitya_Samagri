"use client";

// apps/panditji_DashBoard/components/orders/OrderStats.tsx
//
// Four lifetime counts — all, pending, completed, cancelled. Each card is a
// button that filters the table below to that group.

import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import type { OrderGroup, Tone } from "../../lib/status";
import { formatCount } from "../../lib/format";

type Group = "all" | OrderGroup;

const CARDS: { id: Group; label: string; sub: string; tag: string; tone: Tone }[] = [
  { id: "all", label: "All orders", sub: "From customers you referred", tag: "Total", tone: "neutral" },
  { id: "in_progress", label: "Pending orders", sub: "Being packed or on the way", tag: "In progress", tone: "pending" },
  { id: "delivered", label: "Completed", sub: "Delivered successfully", tag: "Delivered", tone: "paid" },
  { id: "cancelled", label: "Cancelled", sub: "Cancelled or returned · no commission", tag: "Cancelled", tone: "danger" },
];

interface OrderStatsProps {
  overall?: Record<Group, number>;
  active: Group;
  onPick: (group: Group) => void;
  loading?: boolean;
}

export default function OrderStats({ overall, active, onPick, loading = false }: OrderStatsProps) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
      {CARDS.map((c) => {
        const on = active === c.id;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(c.id)}
            className={`flex flex-col items-start gap-2 rounded-2xl bg-white p-5 text-left transition-colors ${on ? "border-2 border-navy" : "border border-line hover:border-navy"}`}
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">{c.label}</span>
              <StatusBadge tone={c.tone}>{c.tag}</StatusBadge>
            </span>
            {loading ? <Skeleton className="h-8 w-20" /> : <span className="num text-[28px] font-bold leading-tight">{formatCount(overall?.[c.id])}</span>}
            <span className="text-[13px] text-slate">{c.sub}</span>
          </button>
        );
      })}
    </div>
  );
}
