"use client";

// apps/panditji_DashBoard/components/notifications/NotificationList.tsx
//
// The notification centre: filter chips (with counts), notifications grouped
// by day, unread ones highlighted, "Mark as read" on each and "Mark all as
// read" at the top. Each notification links to the page it is about.

import Link from "next/link";
import { useState } from "react";
import Button from "../ui/Button";
import Card, { CardHeader } from "../ui/Card";
import EmptyState from "../ui/EmptyState";
import FilterChips from "../ui/FilterChips";
import Icon, { type IconName } from "../ui/Icon";
import Notice from "../ui/Notice";
import Pager from "../ui/Pager";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import {
  NOTIFICATION_FILTERS,
  NOTIFICATION_TYPE_LABEL,
  markAllRead,
  markRead,
  useNotifications,
  type NotificationType,
  type PanditNotification,
} from "../../lib/notifications";
import type { Tone } from "../../lib/status";
import { formatWhen } from "../../lib/format";

const LOOK: Record<NotificationType, { icon: IconName; box: string; tone: Tone }> = {
  referral: { icon: "users", box: "bg-[#E9EDF5] text-navy", tone: "saffron" },
  order: { icon: "bag", box: "bg-gold-soft text-gold-ink", tone: "neutral" },
  commission: { icon: "rupee", box: "bg-saffron-soft text-saffron-ink", tone: "pending" },
  payout: { icon: "bank", box: "bg-paid-soft text-paid", tone: "paid" },
  account: { icon: "shield", box: "bg-[#E9EDF5] text-navy", tone: "approved" },
  announcement: { icon: "megaphone", box: "bg-gold-soft text-gold-ink", tone: "neutral" },
};

/** "Today", "Yesterday", "Earlier this month", or the month name ("October 2026"). */
function groupLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return "Earlier this month";
  return d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

function group(items: PanditNotification[]): { label: string; items: PanditNotification[] }[] {
  const out: { label: string; items: PanditNotification[] }[] = [];
  for (const n of items) {
    const label = groupLabel(n.createdAt);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(n);
    else out.push({ label, items: [n] });
  }
  return out;
}

export default function NotificationList() {
  const toast = useToast();
  const [filter, setFilter] = useState<"all" | "unread" | NotificationType>("all");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const { data, error, isLoading, mutate } = useNotifications(filter, page);

  async function readOne(id: string) {
    try {
      await markRead(id);
    } catch {
      toast("Could not mark it as read. Please try again.", "error");
    }
  }

  async function readAll() {
    setBusy(true);
    try {
      await markAllRead();
      toast("All notifications marked as read");
    } catch {
      toast("Could not mark them as read. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  const unread = data?.unreadCount ?? 0;
  const items = data?.notifications || [];

  return (
    <Card as="section" aria-labelledby="notif-title" className="flex flex-col gap-3.5">
      <CardHeader
        id="notif-title"
        title="All notifications"
        subtitle={data ? (unread ? `${unread} unread` : "All read") : undefined}
        action={<Button variant="ghost" icon="check" onClick={readAll} loading={busy} loadingText="Marking…" disabled={!unread}>Mark all as read</Button>}
      />
      <FilterChips
        label="Notification type"
        value={filter}
        onChange={(f) => { setFilter(f); setPage(1); }}
        options={NOTIFICATION_FILTERS.map((f) => ({ ...f, count: data?.counts[f.id] }))}
      />

      {error && !data ? (
        <Notice tone="error" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => mutate()}>Try again</Button>}>
          We could not load your notifications.
        </Notice>
      ) : isLoading && !data ? (
        <div className="flex flex-col gap-3" aria-busy>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon="bell"
          title={filter === "unread" ? "You are all caught up" : "No notifications here"}
          text="New referrals, orders, commissions and payouts will appear in this list."
        />
      ) : (
        <>
          {group(items).map((g) => (
            <div key={g.label} className="flex flex-col">
              <h3 className="pb-1.5 pt-3 text-xs font-semibold uppercase tracking-[0.05em] text-muted">{g.label}</h3>
              <ul className="flex flex-col gap-1.5">
                {g.items.map((n) => {
                  const look = LOOK[n.type] || LOOK.announcement;
                  return (
                    <li
                      key={n.id}
                      className={`flex items-start gap-3.5 rounded-xl border p-3.5 ${n.read ? "border-[#EEEFF2] bg-white" : "border-saffron-line bg-[#FFF9F1]"}`}
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${look.box}`}>
                        <Icon name={look.icon} />
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="font-semibold">{n.title}</b>
                          <StatusBadge tone={look.tone}>{NOTIFICATION_TYPE_LABEL[n.type]}</StatusBadge>
                          {!n.read && <span className="sr-only">(unread)</span>}
                        </div>
                        <p className="text-[13.5px] text-slate">{n.body}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                          <span className="text-muted">{formatWhen(n.createdAt)}</span>
                          {n.action && (
                            <Link href={n.action.href} onClick={() => { if (!n.read) void readOne(n.id); }} className="font-semibold underline">
                              {n.action.label}
                            </Link>
                          )}
                          {!n.read && (
                            <button type="button" onClick={() => readOne(n.id)} className="min-h-[32px] font-semibold text-slate underline hover:text-navy">
                              Mark as read
                            </button>
                          )}
                        </div>
                      </div>
                      {!n.read && <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-saffron" />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {data && <Pager page={data.pagination.page} limit={data.pagination.limit} total={data.pagination.total} onPage={setPage} />}
        </>
      )}
    </Card>
  );
}
