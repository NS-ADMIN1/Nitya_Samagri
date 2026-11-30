// src/database/models/PanditProfile.ts
//
// One profile per Pandit (a User with role "pandit"). The first block is the
// original booking profile; the second is the partner programme behind the
// Pandit Dashboard (Pandit ID, commission rate, QR card, verification).
// Every partner field is optional or has a default, so profiles saved before
// the programme existed stay valid.
import { Schema, model, Document, Types } from "mongoose";
import { PANDIT_NOTIFICATION_TYPES, PanditNotificationType } from "./PanditNotification";

export type PartnerStatus = "pending_approval" | "active" | "inactive";
export type CheckStatus = "not_added" | "pending" | "verified" | "failed";

export interface NotificationChannels {
  whatsapp: boolean;
  email: boolean;
}

export interface IPanditProfile extends Document {
  userId: Types.ObjectId; // links to User with role "pandit"
  bio?: string;
  languages: string[];
  experienceYears?: number;
  city: string;
  photoUrl?: string;
  isVerified: boolean;
  isActive: boolean;
  rating: number;
  ratingCount: number;

  // ── Partner programme ────────────────────────────────────
  /** Public Pandit ID printed on the QR card, e.g. "NSP-1042". Never changes. */
  panditCode?: string;
  /** pending_approval until the team activates the Pandit; inactive stops new referrals and commissions. */
  partnerStatus: PartnerStatus;
  partnerSince?: Date;
  /** Commission % on referred orders. Each order keeps the rate it was placed at. */
  commissionRate?: number;
  rateSince?: Date;
  rateHistory: { rate: number; from: Date; setBy?: Types.ObjectId }[];
  /** When the current QR card was issued. */
  qrIssuedAt?: Date;
  address?: string;
  state?: string;
  pin?: string;
  specializations: string[];
  /** A new email the Pandit entered; used only once they open the link sent to it. */
  pendingEmail?: string;
  pendingEmailSentAt?: Date;
  /** A new photo waits in pendingPhotoUrl until the team approves it. */
  photoStatus: "approved" | "pending" | "none";
  pendingPhotoUrl?: string;
  photoReason?: string;
  /** PAN is entered and checked by the team. Only the last 4 characters are ever shown. */
  pan: {
    numberEnc?: string;
    last4?: string;
    status: CheckStatus;
    reason?: string;
    updatedAt?: Date;
  };
  /** Extra channels per notification type. The dashboard bell always gets every notification. */
  notificationPrefs: Record<PanditNotificationType, NotificationChannels>;

  createdAt: Date;
  updatedAt: Date;
}

/** Starting choices: quiet for everyday events, loud for money and account changes. */
export const DEFAULT_NOTIFICATION_PREFS: Record<PanditNotificationType, NotificationChannels> = {
  referral: { whatsapp: false, email: false },
  order: { whatsapp: false, email: false },
  commission: { whatsapp: false, email: true },
  payout: { whatsapp: true, email: true },
  account: { whatsapp: true, email: true },
  announcement: { whatsapp: false, email: true },
};

const channelsFor = (type: PanditNotificationType) =>
  new Schema(
    {
      whatsapp: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFS[type].whatsapp },
      email: { type: Boolean, default: DEFAULT_NOTIFICATION_PREFS[type].email },
    },
    { _id: false }
  );

const notificationPrefsSchema = new Schema(
  Object.fromEntries(PANDIT_NOTIFICATION_TYPES.map((type) => [type, { type: channelsFor(type), default: () => ({}) }])),
  { _id: false }
);

const panditProfileSchema = new Schema<IPanditProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    bio: { type: String },
    languages: [{ type: String }],
    experienceYears: { type: Number, min: 0 },
    city: { type: String, required: true, index: true },
    photoUrl: { type: String },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    rating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },

    // ── Partner programme ────────────────────────────────────
    panditCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    partnerStatus: {
      type: String,
      enum: ["pending_approval", "active", "inactive"],
      default: "pending_approval",
      index: true,
    },
    partnerSince: { type: Date },
    commissionRate: { type: Number, min: 0, max: 50 },
    rateSince: { type: Date },
    rateHistory: [
      new Schema(
        {
          rate: { type: Number, required: true },
          from: { type: Date, required: true },
          setBy: { type: Schema.Types.ObjectId, ref: "User" },
        },
        { _id: false }
      ),
    ],
    qrIssuedAt: { type: Date },
    address: { type: String, trim: true, maxlength: 300 },
    state: { type: String, trim: true, maxlength: 80 },
    pin: { type: String, trim: true, match: /^\d{6}$/ },
    specializations: [{ type: String, trim: true }],
    pendingEmail: { type: String, lowercase: true, trim: true },
    pendingEmailSentAt: { type: Date },
    photoStatus: { type: String, enum: ["approved", "pending", "none"], default: "none" },
    pendingPhotoUrl: { type: String },
    photoReason: { type: String, trim: true },
    pan: {
      numberEnc: { type: String, select: false },
      last4: { type: String },
      status: { type: String, enum: ["not_added", "pending", "verified", "failed"], default: "not_added" },
      reason: { type: String, trim: true },
      updatedAt: { type: Date },
    },
    notificationPrefs: { type: notificationPrefsSchema, default: () => ({}) },
  },
  { timestamps: true }
);

export const PanditProfile = model<IPanditProfile>("PanditProfile", panditProfileSchema);