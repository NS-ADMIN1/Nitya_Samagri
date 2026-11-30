// apps/panditji_DashBoard/components/ui/EmptyState.tsx
//
// What a list or card shows when there is nothing in it: an icon, one line
// saying so, one line on what to do, and (optionally) the button that does it.

import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
  /** Saffron circle for "get started" states (no commissions yet). */
  tone?: "navy" | "saffron";
}

export default function EmptyState({ icon = "search", title, text, action, tone = "navy" }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2.5 px-5 py-12 text-center text-slate">
      <span
        className={`flex h-14 w-14 items-center justify-center rounded-full ${tone === "saffron" ? "bg-saffron-soft text-saffron-ink" : "bg-[#E9EDF5] text-navy"}`}
      >
        <Icon name={icon} size={26} />
      </span>
      <p className="text-base font-semibold text-navy">{title}</p>
      {text && <p className="max-w-[420px] text-sm">{text}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
