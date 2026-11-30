// apps/panditji_DashBoard/components/ui/StatusBadge.tsx
//
// A small coloured label for a status. The wording carries the meaning;
// the colour only reinforces it, so a status never depends on colour alone.
// Get the label and tone from lib/status.ts, e.g.
//   const meta = commissionStatusMeta(row.status);
//   <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>

import type { ReactNode } from "react";
import type { Tone } from "../../lib/status";

const TONE: Record<Tone, string> = {
  pending: "bg-pending-soft text-pending",
  approved: "bg-approved-soft text-approved",
  paid: "bg-paid-soft text-paid",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-mist text-slate",
  saffron: "bg-saffron-soft text-[#9A4508]",
};

interface StatusBadgeProps {
  tone: Tone;
  children: ReactNode;
  /** Hide the leading dot (for labels that are not a status, e.g. "Default"). */
  dot?: boolean;
  className?: string;
}

export default function StatusBadge({ tone, children, dot = true, className = "" }: StatusBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[3px] text-xs font-semibold ${TONE[tone]} ${className}`}>
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
