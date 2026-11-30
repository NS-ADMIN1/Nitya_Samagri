"use client";

// apps/panditji_DashBoard/components/dashboard/WelcomeBanner.tsx
//
// Navy greeting at the top of the dashboard: name, Pandit ID, the
// commission rate (read-only), the three most useful buttons, and what was
// earned today.

import Button from "../ui/Button";
import Icon from "../ui/Icon";
import Skeleton from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import { formatINR, formatPercent, plural } from "../../lib/format";

interface WelcomeBannerProps {
  name: string;
  panditCode?: string;
  rate?: number;
  available?: number;
  earnedToday?: number;
  ordersToday?: number;
  referralUrl?: string;
  loading?: boolean;
}

export default function WelcomeBanner({ name, panditCode, rate, available, earnedToday, ordersToday, referralUrl, loading }: WelcomeBannerProps) {
  const toast = useToast();

  async function copyLink() {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      toast(`Referral link copied: ${referralUrl.replace(/^https?:\/\//, "")}`);
    } catch {
      toast("Couldn't copy here. Open My QR Code to copy your link.", "error");
    }
  }

  return (
    <section aria-label="Welcome" className="relative flex flex-wrap items-center justify-between gap-6 overflow-hidden rounded-[20px] bg-navy px-6 py-7 text-white sm:px-8">
      <Mandala />
      <div className="relative flex max-w-[640px] flex-col gap-2.5">
        <span className="text-xs font-semibold tracking-[0.16em] text-gold">PANDIT PARTNER · NITYA SAMAGRI</span>
        <h2 className="font-display text-[26px] font-semibold leading-tight text-white sm:text-[30px]">Namaste, {name}</h2>
        <p className="text-[15px] text-[#DDE2EE]">
          {panditCode && (
            <>
              Pandit ID <b className="text-white">{panditCode}</b> ·{" "}
            </>
          )}
          Your commission rate is <b className="text-gold">{rate !== undefined ? formatPercent(rate) : "—"}</b> of every order your customers place{" "}
          <span className="ml-1 inline-flex items-center gap-1 text-xs text-[#C9D1E4]">
            <Icon name="lock" size={14} />
            set by Nitya Samagri
          </span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2.5">
          <Button variant="gold" icon="qr" href="/qr-code">Share my QR code</Button>
          <Button variant="onDark" icon="wallet" href="/earnings">
            {available !== undefined ? `Withdraw ${formatINR(available)}` : "My earnings"}
          </Button>
          <Button variant="onDark" icon="link" onClick={copyLink} disabled={!referralUrl}>Copy referral link</Button>
        </div>
      </div>
      <div className="relative flex min-w-[220px] flex-col gap-1 rounded-2xl border border-gold/35 bg-white/[0.07] px-5 py-4">
        <span className="text-xs tracking-[0.05em] text-[#C9D1E4]">EARNED TODAY</span>
        {loading ? (
          <Skeleton className="my-1 h-8 w-24 opacity-30" />
        ) : (
          <span className="num text-[30px] font-bold">{formatINR(earnedToday)}</span>
        )}
        <span className="text-[13px] text-[#C9D1E4]">
          {ordersToday ? `from ${plural(ordersToday, "new order")} · pending` : "No new orders yet today"}
        </span>
      </div>
    </section>
  );
}

/** Faint gold mandala in the corner. Decorative only. */
function Mandala() {
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden
      fill="none"
      stroke="#D6AF43"
      strokeWidth={1}
      className="pointer-events-none absolute -right-10 -top-12 h-[300px] w-[300px] opacity-[0.22]"
    >
      <circle cx="100" cy="100" r="14" />
      <circle cx="100" cy="100" r="24" />
      <circle cx="100" cy="100" r="80" />
      {petals.map((deg) => (
        <ellipse key={deg} cx="100" cy="52" rx="11" ry="26" transform={`rotate(${deg} 100 100)`} />
      ))}
    </svg>
  );
}
