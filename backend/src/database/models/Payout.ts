// src/database/models/Payout.ts
//
// Money sent to a Pandit. Two kinds:
//   scheduled  — the monthly run on payout day, code PO-2612-0001 (year, month, number)
//   withdrawal — the Pandit asked for part of their available balance early, code WR-2611-0012
// A payout starts as processing; the team marks it processed (with the bank
// reference, UTR) or rejected (with a reason the Pandit sees). Processing
// and processed payouts come off the available balance; a rejected one
// puts the money back.
import { Schema, model, Document, Types } from "mongoose";

export type PayoutKind = "scheduled" | "withdrawal";
export type PayoutStatus = "processing" | "processed" | "rejected";

export interface IPayout extends Document {
  code: string;
  /** The Pandit's User id. */
  panditId: Types.ObjectId;
  kind: PayoutKind;
  /** Scheduled payouts only: the month they belong to, e.g. "2026-12". One per Pandit per month. */
  period?: string;
  amount: number;
  methodId: Types.ObjectId;
  /** Masked copy of where the money goes, e.g. "SBI ••••4821" — kept even if the account changes later. */
  methodLabel: string;
  status: PayoutStatus;
  /** Bank reference once the money is sent. */
  utr?: string;
  /** Reason shown to the Pandit when rejected. */
  note?: string;
  /** When the Pandit can expect the money (created + processing days). */
  expectedBy: Date;
  processedAt?: Date;
  processedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const payoutSchema = new Schema<IPayout>(
  {
    code: { type: String, required: true, unique: true },
    panditId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["scheduled", "withdrawal"], required: true },
    period: { type: String, match: /^\d{4}-\d{2}$/ },
    amount: { type: Number, required: true, min: 0 },
    methodId: { type: Schema.Types.ObjectId, ref: "PayoutMethod", required: true },
    methodLabel: { type: String, required: true },
    status: { type: String, enum: ["processing", "processed", "rejected"], default: "processing" },
    utr: { type: String, trim: true },
    note: { type: String, trim: true, maxlength: 500 },
    expectedBy: { type: Date, required: true },
    processedAt: { type: Date },
    processedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

payoutSchema.index({ panditId: 1, createdAt: -1 });
payoutSchema.index({ status: 1, createdAt: 1 });
// The monthly run can be repeated safely: a second scheduled payout for the same month is refused.
payoutSchema.index(
  { panditId: 1, period: 1 },
  { unique: true, partialFilterExpression: { kind: "scheduled" } }
);

export const Payout = model<IPayout>("Payout", payoutSchema);
