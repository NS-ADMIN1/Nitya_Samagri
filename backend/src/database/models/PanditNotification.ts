// src/database/models/PanditNotification.ts
//
// What a Pandit sees on the Notifications page and behind the bell. One
// document per Pandit per message; an announcement to every Pandit is
// copied to each of them, so "read" is always per person. Notifications
// are removed automatically a year after they were sent.
import { Schema, model, Document, Types } from "mongoose";

export const PANDIT_NOTIFICATION_TYPES = ["referral", "order", "commission", "payout", "account", "announcement"] as const;
export type PanditNotificationType = (typeof PANDIT_NOTIFICATION_TYPES)[number];

export interface IPanditNotification extends Document {
  /** The Pandit's User id. */
  userId: Types.ObjectId;
  type: PanditNotificationType;
  title: string;
  body: string;
  /** Optional button, e.g. { label: "View payout", href: "/payouts" } — a dashboard path, never an outside link. */
  action?: { label: string; href: string };
  readAt?: Date;
  createdAt: Date;
}

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const panditNotificationSchema = new Schema<IPanditNotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: PANDIT_NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
    action: {
      type: new Schema({ label: { type: String, required: true }, href: { type: String, required: true } }, { _id: false }),
      required: false,
    },
    readAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

panditNotificationSchema.index({ userId: 1, createdAt: -1 });
panditNotificationSchema.index({ userId: 1, readAt: 1 });
panditNotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: ONE_YEAR_SECONDS });

export const PanditNotification = model<IPanditNotification>("PanditNotification", panditNotificationSchema);
