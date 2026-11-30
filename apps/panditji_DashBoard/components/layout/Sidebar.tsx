"use client";

// apps/panditji_DashBoard/components/layout/Sidebar.tsx
//
// The navy menu on the left, on tablets and computers (lg and up). On
// phones it is hidden and MobileNav takes over. Every Pandit sees the same
// items (lib/nav.ts); the active page is gold.

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HELP_ITEM, NAV_ITEMS, isActive } from "../../lib/nav";
import { BRAND, SUPPORT } from "../../lib/theme";
import Icon from "../ui/Icon";
import { useSignOut } from "./RequireAuth";

interface SidebarProps {
  unread: number;
}

const ITEM = "flex min-h-[44px] items-center gap-3 rounded-[10px] px-3 text-sm";

export default function Sidebar({ unread }: SidebarProps) {
  const pathname = usePathname();
  const signOut = useSignOut();

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 hidden h-screen w-[256px] shrink-0 flex-col gap-0.5 overflow-y-auto bg-navy px-3.5 py-5 text-[#C9D1E4] lg:flex"
    >
      <Link href="/dashboard" className="mb-3.5 flex items-center gap-3 border-b border-gold/30 px-2 pb-5 pt-1 text-white hover:text-white">
        <span className="flex rounded-[10px] bg-white px-2 py-1.5">
          <Image src={BRAND.logoMark} alt="" width={249} height={157} className="h-[26px] w-auto" priority />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="font-display text-[15px] font-bold tracking-[0.08em]">NITYA SAMAGRI</span>
          <span className="text-xs tracking-[0.04em] text-gold">{BRAND.panel}</span>
        </span>
      </Link>

      {NAV_ITEMS.map((item) => {
        const on = isActive(item, pathname);
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={`${ITEM} ${on ? "bg-gold font-semibold text-navy hover:text-navy" : "font-medium hover:bg-white/[0.07] hover:text-white"}`}
          >
            <Icon name={item.icon} />
            {item.label}
            {item.showUnread && unread > 0 && (
              <span className="num ml-auto rounded-full bg-saffron px-2 py-px text-[11px] font-bold text-navy">
                {unread}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </Link>
        );
      })}

      <div className="min-h-4 flex-1" />

      <a href={HELP_ITEM.href} className={`${ITEM} font-medium hover:bg-white/[0.07] hover:text-white`}>
        <Icon name={HELP_ITEM.icon} />
        {HELP_ITEM.label}
      </a>
      <button type="button" onClick={signOut} className={`${ITEM} w-full font-medium hover:bg-white/[0.07] hover:text-white`}>
        <Icon name="logout" />
        Logout
      </button>

      <div className="mx-1 mt-3 rounded-xl bg-white/[0.06] p-3.5 text-[12.5px] leading-relaxed">
        <b className="text-white">Need help?</b>
        <br />
        {SUPPORT.email}
        <br />
        <a href={SUPPORT.phoneHref} className="text-[#C9D1E4] hover:text-white">{SUPPORT.phone}</a> · {SUPPORT.hours}
      </div>
    </nav>
  );
}
