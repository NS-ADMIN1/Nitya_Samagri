"use client";

// apps/panditji_DashBoard/components/dashboard/RecentActivity.tsx
//
// The latest commissions, referrals, orders and payouts, newest first, with
// a filter. The wording of each line comes from the backend; the icon and
// badge are chosen here from the event and status.

import { useState } from "react";
import Card, { CardHeader } from "../ui/Card";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import Icon, { type IconName } from "../ui/Icon";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import Button from "../ui/Button";
import type { ActivityItem, ActivityType } from "../../lib/types";
import { commissionStatusMeta, orderStatusMeta, payoutStatusMeta, type StatusMeta } from "../../lib/status";
import { formatINR, formatINRGain, formatWhen } from "../../lib/format";

const FILTERS: { id: "all" | ActivityType; label: string }[] = [
  { id: "all", label: "All" },
  { id: "commission", label: "Commissions" },
  { id: "referral", label: "Referrals" },
  { id: "order", label: "Orders" },
  { id: "payout", label: "Payouts" },
];

const ICON_TONE = {
  saffron: "bg-saffron-soft text-saffron-ink",
  green: "bg-paid-soft text-paid",
  gold: "bg-gold-soft text-gold-ink",
  navy: "bg-[#E9EDF5] text-navy",
  red: "bg-danger-soft text-danger",
};

function look(item: ActivityItem): { icon: IconName; tone: keyof typeof ICON_TONE } {
  switch (item.event) {
    case "commission_approved": return { icon: "checkCircle", tone: "green" };
    case "payout_rejected": return { icon: "alert", tone: "red" };
    case "referral_qr": return { icon: "scan", tone: "navy" };
  }
  switch (item.type) {
    case "commission": return { icon: "rupee", tone: "saffron" };
    case "order": return { icon: "bag", tone: "gold" };
    case "referral": return { icon: "users", tone: "navy" };
    default: return { icon: "bank", tone: "green" };
  }
}

function badge(item: ActivityItem): StatusMeta | null {
  if (item.type === "referral") return { label: item.event === "referral_qr" ? "QR scan" : "Referral", tone: "saffron" };
  if (!item.status) return null;
  if (item.type === "commission") return commissionStatusMeta(item.status);
  if (item.type === "order") return orderStatusMeta(item.status);
  return payoutStatusMeta(item.status);
}

function amountText(item: ActivityItem): string {
  if (item.amount === undefined || item.amount === null) return "";
  return item.type === "commission" ? formatINRGain(item.amount) : formatINR(item.amount);
}

interface RecentActivityProps {
  items?: ActivityItem[];
  loading?: boolean;
}

export default function RecentActivity({ items = [], loading = false }: RecentActivityProps) {
  const [filter, setFilter] = useState<"all" | ActivityType>("all");
  const shown = items.filter((i) => filter === "all" || i.type === filter);

  return (
    <Card as="section" aria-labelledby="activity-title" className="flex flex-col">
      <CardHeader
        id="activity-title"
        title="Recent activity"
        action={<FilterChips label="Activity type" value={filter} onChange={setFilter} options={FILTERS} size="sm" />}
      />

      {loading ? (
        <div className="flex flex-col gap-5 py-2" aria-busy>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3.5">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="flex flex-1 flex-col gap-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon="bell"
          title={filter === "all" ? "No activity yet" : "Nothing of this kind yet"}
          text="New referrals, orders, commissions and payouts will appear here."
        />
      ) : (
        <ul className="flex flex-col">
          {shown.map((item) => {
            const l = look(item);
            const b = badge(item);
            return (
              <li key={item.id} className="flex items-start gap-3.5 border-b border-[#EEEFF2] py-3.5 last:border-b-0">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${ICON_TONE[l.tone]}`}>
                  <Icon name={l.icon} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b className="font-semibold">{item.title}</b>
                  <span className="text-[13px] text-slate">{item.detail}</span>
                </div>
                <div className="flex flex-col items-end gap-1 text-right">
                  {amountText(item) && <b className="num font-semibold">{amountText(item)}</b>}
                  {b && <StatusBadge tone={b.tone}>{b.label}</StatusBadge>}
                  <span className="text-xs text-muted">{formatWhen(item.createdAt)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3">
        <Button variant="quiet" size="sm" href="/notifications" iconRight="arrowRight" className="px-0">See all notifications</Button>
      </div>
    </Card>
  );
}
