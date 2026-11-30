"use client";

// apps/panditji_DashBoard/app/login/page.tsx
//
// Pandit sign-in. Navy brand panel on the left (on top on phones), the OTP
// card on the right. Already signed-in Pandits go straight to the dashboard.

import { useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import OtpLoginForm from "../../components/login/OtpLoginForm";
import Icon, { type IconName } from "../../components/ui/Icon";
import { isPanditAuthed } from "../../lib/panditAuth";
import { BRAND, SUPPORT } from "../../lib/theme";

const POINTS: { icon: IconName; text: string }[] = [
  { icon: "qr", text: "Your own QR code and link to share" },
  { icon: "percent", text: "Commission shown for every single order" },
  { icon: "bank", text: "Payouts straight to your bank account" },
];

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    if (isPanditAuthed()) router.replace("/dashboard");
  }, [router]);

  return (
    <div className="flex min-h-screen flex-col bg-offwhite font-sans text-navy lg:flex-row">
      <section className="relative flex flex-col justify-between gap-8 overflow-hidden bg-navy px-6 py-8 text-white sm:px-12 lg:min-h-screen lg:flex-1 lg:py-12">
        <Mandala />
        <div className="relative flex items-center gap-3.5">
          <span className="flex rounded-xl bg-white px-2.5 py-2">
            <Image src={BRAND.logoMark} alt={BRAND.name} width={249} height={157} className="h-9 w-auto" priority />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-xl font-bold tracking-[0.08em]">NITYA SAMAGRI</span>
            <span className="text-[13px] tracking-[0.04em] text-gold">{BRAND.panel}</span>
          </span>
        </div>

        <div className="relative flex max-w-[520px] flex-col gap-5">
          <h1 className="font-display text-[32px] font-semibold leading-[1.15] text-white sm:text-[44px]">
            Guide your devotees.
            <br />
            <span className="text-gold">Earn on every order.</span>
          </h1>
          <p className="text-base leading-relaxed text-[#DDE2EE] sm:text-[17px]">
            When the families you serve order pooja samagri from Nitya Samagri with your QR code, you earn a commission on every order.
          </p>
          <ul className="hidden flex-col gap-3.5 sm:flex">
            {POINTS.map((p) => (
              <li key={p.icon} className="flex items-center gap-3.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/15 text-gold">
                  <Icon name={p.icon} />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative hidden text-[13px] text-[#C9D1E4] lg:block">
          Since 2026 · Noida, Uttar Pradesh · {SUPPORT.email}
        </p>
      </section>

      <section className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <OtpLoginForm />
      </section>
    </div>
  );
}

/** Faint gold mandala behind the brand panel. Decorative only. */
function Mandala() {
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden
      fill="none"
      stroke="#D6AF43"
      strokeWidth={1}
      className="pointer-events-none absolute -bottom-48 -right-44 h-[560px] w-[560px] opacity-[0.16]"
    >
      <circle cx="100" cy="100" r="14" />
      <circle cx="100" cy="100" r="24" />
      <circle cx="100" cy="100" r="80" />
      <circle cx="100" cy="100" r="96" />
      {petals.map((deg) => (
        <ellipse key={`a${deg}`} cx="100" cy="52" rx="11" ry="26" transform={`rotate(${deg} 100 100)`} />
      ))}
      {petals.map((deg) => (
        <ellipse key={`b${deg}`} cx="100" cy="20" rx="7" ry="14" transform={`rotate(${deg + 15} 100 100)`} />
      ))}
    </svg>
  );
}
