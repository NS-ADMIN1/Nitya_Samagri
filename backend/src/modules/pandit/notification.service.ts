// src/modules/pandit/notification.service.ts
//
// What a Pandit is told, and how:
//   • Dashboard — every notification, always (the bell and the Notifications page).
//   • Email     — per type, when the Pandit has it switched on and their email is verified.
//   • WhatsApp  — the choice is saved, but nothing is sent: there is no
//                 WhatsApp integration in the backend yet.
//
// notifyPandit() never throws and never waits for email, so a failed email
// can never fail a payout, an order or a sign-up.
import { Types } from "mongoose";
import { env } from "../../config/env";
import {
  PANDIT_NOTIFICATION_TYPES,
  PanditNotification,
  PanditNotificationType,
} from "../../database/models/PanditNotification";
import { DEFAULT_NOTIFICATION_PREFS, NotificationChannels, PanditProfile } from "../../database/models/PanditProfile";
import { User } from "../../database/models/User";
import { sendEmail } from "../../integrations/mail";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import { paginationMeta } from "../../utils/paginate";

export interface PanditMessage {
  type: PanditNotificationType;
  title: string;
  body: string;
  /** A dashboard path such as "/payouts" — never an outside address. */
  action?: { label: string; href: string };
}

type Id = string | Types.ObjectId;

// ── Sending ───────────────────────────────────────────────────────────

/** Tell one Pandit something. Runs in the background; problems are logged, never thrown. */
export function notifyPandit(userId: Id, message: PanditMessage): void {
  deliver(userId, message).catch((err) =>
    logger.error(`Pandit notification failed (${message.type}: ${message.title})`, { err, userId: String(userId) })
  );
}

/** The same message to many Pandits (an announcement). Returns how many it went to. */
export async function notifyPandits(userIds: Id[], message: PanditMessage): Promise<number> {
  for (const userId of userIds) notifyPandit(userId, message);
  return userIds.length;
}

async function deliver(userId: Id, message: PanditMessage): Promise<void> {
  const action = message.action && message.action.href.startsWith("/") ? message.action : undefined;
  await PanditNotification.create({ userId, type: message.type, title: message.title, body: message.body, action });

  const [profile, user] = await Promise.all([
    PanditProfile.findOne({ userId }).select("notificationPrefs").lean(),
    User.findById(userId).select("name email emailVerified status").lean(),
  ]);
  const channels = channelsFor(profile?.notificationPrefs, message.type);

  if (channels.email && user?.email && user.emailVerified && user.status === "active") {
    await sendEmail({ to: user.email, ...panditEmail(user.name, { ...message, action }) });
  }
}

function channelsFor(prefs: Partial<Record<PanditNotificationType, NotificationChannels>> | undefined, type: PanditNotificationType) {
  return { ...DEFAULT_NOTIFICATION_PREFS[type], ...(prefs?.[type] ?? {}) };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function panditEmail(name: string | undefined, m: PanditMessage) {
  const link = m.action ? `${env.PANDIT_APP_URL.replace(/\/+$/, "")}${m.action.href}` : undefined;
  const hello = name ? `Namaste ${name} ji,` : "Namaste,";
  const text = [hello, "", m.body, link ? `\n${m.action!.label}: ${link}` : "", "", "— Nitya Samagri"].join("\n");
  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222;font-size:15px;line-height:1.5;">
    <p>${escapeHtml(hello)}</p>
    <h2 style="color:#071C42;font-size:18px;margin:16px 0 8px;">${escapeHtml(m.title)}</h2>
    <p>${escapeHtml(m.body)}</p>
    ${
      link
        ? `<p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="background:#071C42;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;">${escapeHtml(m.action!.label)}</a></p>`
        : ""
    }
    <p style="color:#5D6580;font-size:13px;">You can change which emails you get under Profile → Notifications on your Pandit Dashboard.</p>
    <p>— Nitya Samagri</p>
  </div>`;
  return { subject: m.title, text, html };
}

// ── Notifications page ────────────────────────────────────────────────

export interface NotificationQuery {
  type?: PanditNotificationType;
  unread?: boolean;
  page: number;
  limit: number;
}

export async function listNotifications(userId: string, q: NotificationQuery) {
  const owner = new Types.ObjectId(userId);
  const filter: Record<string, unknown> = { userId: owner };
  if (q.type) filter.type = q.type;
  if (q.unread) filter.readAt = { $exists: false };

  const [rows, total, byType, unreadCount] = await Promise.all([
    PanditNotification.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    PanditNotification.countDocuments(filter),
    PanditNotification.aggregate([{ $match: { userId: owner } }, { $group: { _id: "$type", n: { $sum: 1 } } }]),
    PanditNotification.countDocuments({ userId: owner, readAt: { $exists: false } }),
  ]);

  const counts: Record<string, number> = { all: 0, unread: unreadCount };
  for (const type of PANDIT_NOTIFICATION_TYPES) counts[type] = 0;
  for (const row of byType as { _id: string; n: number }[]) {
    counts[row._id] = row.n;
    counts.all += row.n;
  }

  const { page, limit, pages } = paginationMeta(q.page, q.limit, total);
  return {
    notifications: rows.map((n: any) => ({
      id: String(n._id),
      type: n.type,
      title: n.title,
      body: n.body,
      createdAt: n.createdAt,
      read: Boolean(n.readAt),
      action: n.action ?? undefined,
    })),
    pagination: { page, limit, total, pages },
    unreadCount,
    counts,
  };
}

export async function unreadCount(userId: string): Promise<number> {
  return PanditNotification.countDocuments({ userId: new Types.ObjectId(userId), readAt: { $exists: false } });
}

export async function markRead(userId: string, notificationId: string): Promise<void> {
  if (!Types.ObjectId.isValid(notificationId)) throw new AppError("Notification not found", 404);
  const found = await PanditNotification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { readAt: new Date() } }
  ).select("_id");
  if (!found) throw new AppError("Notification not found", 404);
}

export async function markAllRead(userId: string): Promise<void> {
  await PanditNotification.updateMany({ userId, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
}

// ── WhatsApp / email choices ──────────────────────────────────────────

export type NotificationPreferences = Record<PanditNotificationType, NotificationChannels>;

export async function getPreferences(userId: string): Promise<{ preferences: NotificationPreferences }> {
  const profile = await PanditProfile.findOne({ userId }).select("notificationPrefs").lean();
  if (!profile) throw new AppError("Pandit profile not found", 404);
  const preferences = {} as NotificationPreferences;
  for (const type of PANDIT_NOTIFICATION_TYPES) preferences[type] = channelsFor(profile.notificationPrefs, type);
  return { preferences };
}

export async function updatePreferences(
  userId: string,
  changes: Partial<Record<PanditNotificationType, Partial<NotificationChannels>>>
): Promise<{ preferences: NotificationPreferences }> {
  const set: Record<string, boolean> = {};
  for (const type of PANDIT_NOTIFICATION_TYPES) {
    const c = changes[type];
    if (!c) continue;
    if (typeof c.whatsapp === "boolean") set[`notificationPrefs.${type}.whatsapp`] = c.whatsapp;
    if (typeof c.email === "boolean") set[`notificationPrefs.${type}.email`] = c.email;
  }
  if (Object.keys(set).length) {
    const updated = await PanditProfile.updateOne({ userId }, { $set: set });
    if (!updated.matchedCount) throw new AppError("Pandit profile not found", 404);
  }
  return getPreferences(userId);
}
