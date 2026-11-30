// apps/panditji_DashBoard/components/ui/Notice.tsx
//
// A short coloured message inside a page: information, a warning, an error
// (with an optional "Try again" button) or a success confirmation.

import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export type NoticeTone = "info" | "warning" | "error" | "success";

const TONE: Record<NoticeTone, { box: string; icon: IconName }> = {
  info: { box: "bg-[#EEF2F9] text-[#1E2F55]", icon: "info" },
  warning: { box: "bg-saffron-soft text-[#7A3A06]", icon: "alert" },
  error: { box: "bg-danger-soft text-[#8A1C14]", icon: "alert" },
  success: { box: "bg-paid-soft text-[#145A33]", icon: "checkCircle" },
};

interface NoticeProps {
  tone?: NoticeTone;
  /** Overrides the tone's icon, e.g. "shield" or "lock". */
  icon?: IconName;
  children: ReactNode;
  /** A button on the right, e.g. "Try again". */
  action?: ReactNode;
  className?: string;
}

export default function Notice({ tone = "info", icon, children, action, className = "" }: NoticeProps) {
  const t = TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : tone === "success" ? "status" : undefined}
      className={`flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-relaxed ${t.box} ${className}`}
    >
      <Icon name={icon || t.icon} size={18} className="mt-px" />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
