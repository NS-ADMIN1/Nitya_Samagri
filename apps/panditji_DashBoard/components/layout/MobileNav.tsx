"use client";

// apps/panditji_DashBoard/components/layout/MobileNav.tsx
//
// Phones only (below lg): a bottom bar with Home, My QR, Orders, Earnings
// and More. "More" opens a sheet with the full menu, Help & Support and
// Logout — so every page is two taps away with a thumb.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HELP_ITEM, MOBILE_TABS, NAV_ITEMS, isActive } from "../../lib/nav";
import Icon from "../ui/Icon";
import { useDialog } from "../ui/Modal";
import { useSignOut } from "./RequireAuth";

interface MobileNavProps {
  unread: number;
}

const TAB = "flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11.5px]";
const ROW = "flex min-h-[48px] items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium";

export default function MobileNav({ unread }: MobileNavProps) {
  const pathname = usePathname();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const onKeyDown = useDialog(open, () => setOpen(false), sheet);

  // Close the sheet after moving to another page.
  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white px-1 pb-[max(10px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
      >
        {MOBILE_TABS.map((tab) => {
          const on = isActive(tab, pathname);
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`${TAB} ${on ? "font-bold text-navy" : "font-medium text-slate"}`}
            >
              <Icon name={tab.icon} size={22} className={on ? "text-saffron-ink" : ""} />
              {tab.label}
            </Link>
          );
        })}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={`${TAB} relative font-medium text-slate`}
        >
          <Icon name="menu" size={22} />
          More
          {unread > 0 && <span aria-hidden className="absolute right-[26%] top-1.5 h-2.5 w-2.5 rounded-full bg-saffron" />}
        </button>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} className="absolute inset-0 h-full w-full cursor-default bg-navy/50" />
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col gap-0.5 overflow-y-auto rounded-t-[20px] bg-white px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-4 shadow-[0_-10px_40px_rgba(7,28,66,0.25)] outline-none"
          >
            <div className="flex items-center justify-between pb-2">
              <b className="text-base text-navy">Menu</b>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-mist text-navy"
              >
                <Icon name="x" size={18} />
              </button>
            </div>
            {NAV_ITEMS.map((item) => {
              const on = isActive(item, pathname);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={`${ROW} ${on ? "bg-gold-soft font-semibold text-navy" : "text-navy hover:bg-mist"}`}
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
            <a href={HELP_ITEM.href} className={`${ROW} text-navy hover:bg-mist`}>
              <Icon name={HELP_ITEM.icon} />
              {HELP_ITEM.label}
            </a>
            <button type="button" onClick={signOut} className={`${ROW} w-full text-danger hover:bg-danger-soft`}>
              <Icon name="logout" />
              Logout
            </button>
          </div>
        </div>
      )}
    </>
  );
}
