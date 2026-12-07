// src/database/models/PanditApplication.ts
//
// A Pandit's application to join the partner programme, sent from the
// registration form on the Pandit Dashboard (panditji.nityasamagri.in/register).
//
// It is NOT an account. Nothing here can sign in. When the team approves it,
// modules/pandit-admin/applications.service.ts creates the real Pandit
// account (User with role "pandit" + PanditProfile with a Pandit ID) through
// the same code the Super Admin's "Add Pandit" uses, and links it here.
//
// One application per mobile number: the number was proven with a Firebase
// OTP when it was sent. A declined application stays, with the team's
// reason, so the applicant is told why when they try to sign in.
import { Schema, model, Document, Types } from "mongoose";

export const APPLICATION_STATUSES = ["pending", "approved", "declined"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface IPanditApplication extends Document {
  /** +91XXXXXXXXXX, proven with a Firebase OTP. */
  phone: string;
  firebaseUid?: string;

  name: string;
  /** As typed by the applicant — not verified. Confirmed by link after approval. */
  email?: string;
  experienceYears: number;
  languages: string[];
  specializations: string[];
  bio?: string;
  /** Optional photo on S3; checked by the team before it is shown anywhere. */
  photoUrl?: string;

  city: string;
  state: string;
  pin: string;
  address?: string;

  status: ApplicationStatus;
  /** The team's reason when declined — shown to the applicant. */
  reason?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  /** The Pandit account created on approval. */
  panditUserId?: Types.ObjectId;

  /** When the applicant ticked "details are true" and "I agree to the terms". */
  termsAcceptedAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

const panditApplicationSchema = new Schema<IPanditApplication>(
  {
    phone: { type: String, required: true, unique: true, trim: true, match: /^\+91[6-9]\d{9}$/ },
    firebaseUid: { type: String },

    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, lowercase: true, trim: true, maxlength: 120 },
    experienceYears: { type: Number, required: true, min: 0, max: 80 },
    languages: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
    specializations: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
    bio: { type: String, trim: true, maxlength: 300 },
    photoUrl: { type: String },

    city: { type: String, required: true, trim: true, maxlength: 60 },
    state: { type: String, required: true, trim: true, maxlength: 60 },
    pin: { type: String, required: true, trim: true, match: /^[1-9]\d{5}$/ },
    address: { type: String, trim: true, maxlength: 300 },

    status: { type: String, enum: APPLICATION_STATUSES, default: "pending", index: true },
    reason: { type: String, trim: true, maxlength: 300 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    panditUserId: { type: Schema.Types.ObjectId, ref: "User" },

    termsAcceptedAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// The team's list: newest first within each status.
panditApplicationSchema.index({ status: 1, createdAt: -1 });

export const PanditApplication = model<IPanditApplication>("PanditApplication", panditApplicationSchema);
