// apps/panditji_DashBoard/components/ui/StatCard.tsx
//
// One headline number with its label, an icon and one line of context —
// the eight cards on the dashboard and the balance cards on My Earnings.

import type { ReactNode } from "react";
import Card from "./Card";
import Icon, { type IconName } from "./Icon";
import Skeleton from "./Skeleton";

export type StatTone = "gold" | "green" | "saffron" | "navy" | "red";

const ICON_TONE: Record<StatTone, string> = {
  gold: "bg-gold-soft text-gold-ink",
  green: "bg-paid-soft text-paid",
  saffron: "bg-saffron-soft text-saffron-ink",
  navy: "bg-[#E9EDF5] text-navy",
  red: "bg-danger-soft text-danger",
};

interface StatCardProps {
  label: string;
  /** Already formatted, e.g. "₹30,953" or "9.1%". */
  value: string;
  /** One line of context under the number. */
  sub?: ReactNode;
  icon: IconName;
  tone?: StatTone;
  /** Saffron panel for the one number the Pandit can act on (available balance). */
  highlight?: boolean;
  loading?: boolean;
  /** A button under the number, e.g. "Withdraw". */
  action?: ReactNode;
}

export default function StatCard({ label, value, sub, icon, tone = "navy", highlight = false, loading = false, action }: StatCardProps) {
  return (
    <Card tone={highlight ? "saffron" : "white"} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold uppercase tracking-[0.05em] ${highlight ? "text-[#9A4508]" : "text-muted"}`}>{label}</span>
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${ICON_TONE[tone]}`}>
          <Icon name={icon} />
        </span>
      </div>
      {loading ? (
        <Skeleton className="h-8 w-32" />
      ) : (
        <span className="num text-[28px] font-bold leading-tight tracking-[-0.01em] text-navy">{value}</span>
      )}
      {sub && <span className="text-[13px] text-slate">{loading ? <Skeleton className="h-3 w-40" /> : sub}</span>}
      {action && !loading && <div className="mt-1">{action}</div>}
    </Card>
  );
}
