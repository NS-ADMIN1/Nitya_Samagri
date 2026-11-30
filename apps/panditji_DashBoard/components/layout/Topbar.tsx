// apps/panditji_DashBoard/components/layout/Topbar.tsx
//
// Page title, one line of context and the page's own buttons on the left;
// the notification bell and the Pandit's name on the right. On phones the
// name collapses to the photo/initials.

import Link from "next/link";
import type { ReactNode } from "react";
import Avatar from "../ui/Avatar";
import Icon from "../ui/Icon";

interface TopbarProps {
  title: string;
  subtitle?: ReactNode;
  /** The page's main buttons. Keep to one or two. */
  actions?: ReactNode;
  name: string;
  panditCode?: string;
  photoUrl?: string;
  unread: number;
}

export default function Topbar({ title, subtitle, actions, name, panditCode, photoUrl, unread }: TopbarProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[24px] font-semibold leading-tight text-navy sm:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {actions}
        <Link
          href="/notifications"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-white text-navy hover:border-navy"
        >
          <Icon name="bell" />
          {unread > 0 && (
            <span aria-hidden className="num absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-offwhite bg-saffron px-1 text-[11px] font-bold text-navy">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>
        <Link
          href="/profile"
          aria-label={`My profile: ${name}`}
          className="flex items-center gap-2.5 rounded-full border border-line bg-white p-1 text-[13px] leading-tight text-navy hover:border-navy sm:pr-3.5"
        >
          <Avatar name={name} photoUrl={photoUrl} />
          <span className="hidden sm:block">
            <b className="block font-semibold">{name}</b>
            {panditCode && <span className="text-xs text-muted">{panditCode}</span>}
          </span>
        </Link>
      </div>
    </header>
  );
}
