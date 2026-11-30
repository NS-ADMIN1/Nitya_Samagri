// apps/panditji_DashBoard/components/ui/Card.tsx — the panel every section sits in.

import type { ReactNode } from "react";

export type CardTone = "white" | "saffron" | "navy";

const TONE: Record<CardTone, string> = {
  white: "border-line bg-white text-navy",
  // Highlight panels: the available balance, the QR card on the dashboard
  saffron: "border-saffron-line bg-[#FFF7EE] text-navy",
  // The welcome banner and the commission-rate card
  navy: "border-navy bg-navy text-white",
};

interface CardProps {
  children: ReactNode;
  tone?: CardTone;
  /** Set false for cards that hold a full-width table. */
  padded?: boolean;
  className?: string;
  /** Use "section" when the card has its own heading (pair with aria-labelledby). */
  as?: "div" | "section";
  "aria-labelledby"?: string;
}

export default function Card({ children, tone = "white", padded = true, className = "", as = "div", ...aria }: CardProps) {
  const Tag = as;
  return (
    <Tag className={`min-w-0 rounded-2xl border ${TONE[tone]} ${padded ? "p-5" : "overflow-hidden"} ${className}`} {...aria}>
      {children}
    </Tag>
  );
}

interface CardHeaderProps {
  title: string;
  /** id for the heading, so the card can point aria-labelledby at it. */
  id?: string;
  subtitle?: ReactNode;
  /** Button, link or filter shown on the right. */
  action?: ReactNode;
}

export function CardHeader({ title, id, subtitle, action }: CardHeaderProps) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-[17px] font-semibold text-navy">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-slate">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
