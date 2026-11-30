// apps/panditji_DashBoard/components/commissions/RateCard.tsx
//
// The Pandit's commission rate, clearly marked read-only. Only the Super
// Admin can set or change it; the Pandit can ask for a review by email.

import Icon from "../ui/Icon";
import Skeleton from "../ui/Skeleton";
import { formatDate, formatPercent } from "../../lib/format";
import { SUPPORT } from "../../lib/theme";

interface RateCardProps {
  rate?: number;
  rateSince?: string;
  panditCode?: string;
  loading?: boolean;
}

export default function RateCard({ rate, rateSince, panditCode, loading = false }: RateCardProps) {
  const subject = encodeURIComponent(`Commission rate review${panditCode ? ` — ${panditCode}` : ""}`);
  return (
    <section aria-labelledby="rate-title" className="flex min-w-0 flex-col gap-3 rounded-2xl bg-navy p-5 text-white">
      <div className="flex items-center justify-between gap-3">
        <h2 id="rate-title" className="text-xs font-semibold tracking-[0.08em] text-gold">YOUR COMMISSION RATE</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-2.5 py-0.5 text-xs text-[#C9D1E4]">
          <Icon name="lock" size={14} />
          Read-only
        </span>
      </div>
      {loading || rate === undefined ? (
        <Skeleton className="h-14 w-28 opacity-30" />
      ) : (
        <span className="font-display text-[60px] font-bold leading-none text-gold">{formatPercent(rate)}</span>
      )}
      <p className="text-[#DDE2EE]">of every order placed by customers you refer, calculated automatically.</p>
      <p className="border-t border-white/15 pt-3 text-[13px] text-[#C9D1E4]">
        Set by Nitya Samagri admin{rateSince ? ` · ${formatPercent(rate)} since ${formatDate(rateSince)}` : ""}. Only the admin can change your rate.{" "}
        <a href={`mailto:${SUPPORT.email}?subject=${subject}`} className="font-semibold text-gold underline hover:text-gold">
          Request a review
        </a>
      </p>
    </section>
  );
}
