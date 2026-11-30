// apps/panditji_DashBoard/lib/notifications.ts
//
// The notification centre and the Pandit's WhatsApp / email choices.
//
//   GET   /pandit/notifications?type=&unread=1&page=&limit=  → { data: NotificationsPage }
//   PATCH /pandit/notifications/:id/read
//   POST  /pandit/notifications/read-all
//   GET   /pandit/notification-preferences                   → { data: { preferences } }
//   PATCH /pandit/notification-preferences                   ← { preferences }
//
// In-app notifications are always on; only WhatsApp and email can be turned off.

import useSWR, { mutate } from "swr";
import { api, fetchData, withQuery } from "./api";
import type { Pagination } from "./types";

const P = "/api/v1/pandit";

export type NotificationType = "referral" | "order" | "commission" | "payout" | "account" | "announcement";

export const NOTIFICATION_TYPE_LABEL: Record<NotificationType, string> = {
  referral: "New referral",
  order: "Order",
  commission: "Commission",
  payout: "Payout",
  account: "Profile",
  announcement: "Announcement",
};

/** Filter chips, in the design's order. */
export const NOTIFICATION_FILTERS: { id: "all" | "unread" | NotificationType; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "referral", label: "Referrals" },
  { id: "order", label: "Orders" },
  { id: "commission", label: "Commissions" },
  { id: "payout", label: "Payouts" },
  { id: "account", label: "Profile" },
  { id: "announcement", label: "Announcements" },
];

export interface PanditNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  /** Where the link on the notification goes, e.g. { label: "View order", href: "/orders" }. */
  action?: { label: string; href: string };
}

export interface NotificationsPage {
  notifications: PanditNotification[];
  pagination: Pagination;
  unreadCount: number;
  counts: Record<"all" | "unread" | NotificationType, number>;
}

export function useNotifications(filter: "all" | "unread" | NotificationType, page = 1) {
  const key = withQuery(`${P}/notifications`, {
    type: filter === "all" || filter === "unread" ? undefined : filter,
    unread: filter === "unread" ? 1 : undefined,
    page,
    limit: 20,
  });
  return useSWR<NotificationsPage>(key, fetchData, { keepPreviousData: true });
}

/** Refreshes every notification list plus the unread count in the menu. */
async function refreshAll(): Promise<void> {
  await mutate((key) => typeof key === "string" && (key.startsWith(`${P}/notifications`) || key === `${P}/me`));
}

export async function markRead(id: string): Promise<void> {
  await api.patch(`${P}/notifications/${encodeURIComponent(id)}/read`);
  await refreshAll();
}

export async function markAllRead(): Promise<void> {
  await api.post(`${P}/notifications/read-all`);
  await refreshAll();
}

// ── WhatsApp / email choices ────────────────────────────────────────────────
export type ChannelChoice = { whatsapp: boolean; email: boolean };
export type NotificationPreferences = Record<NotificationType, ChannelChoice>;

export function useNotificationPreferences() {
  return useSWR<{ preferences: NotificationPreferences }>(`${P}/notification-preferences`, fetchData);
}

export async function updateNotificationPreferences(preferences: NotificationPreferences): Promise<void> {
  await api.patch(`${P}/notification-preferences`, { preferences });
  await mutate(`${P}/notification-preferences`);
}
