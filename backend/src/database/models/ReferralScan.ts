// src/database/models/ReferralScan.ts
//
// One row per scan of a Pandit's QR code (the storefront reports it from
// /r/<code>?s=qr). Shared links are not counted — only QR scans. A repeat
// scan from the same device within a short time is not stored again.
//
// No IP address or device details are kept: visitorKey is a one-way hash
// that changes every day, used only to spot those repeats.
import { Schema, model, Document, Types } from "mongoose";

export interface IReferralScan extends Document {
  /** The Pandit's User id. */
  panditId: Types.ObjectId;
  visitorKey: string;
  createdAt: Date;
}

const referralScanSchema = new Schema<IReferralScan>(
  {
    panditId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    visitorKey: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

referralScanSchema.index({ panditId: 1, createdAt: -1 });
referralScanSchema.index({ panditId: 1, visitorKey: 1, createdAt: -1 });

export const ReferralScan = model<IReferralScan>("ReferralScan", referralScanSchema);
