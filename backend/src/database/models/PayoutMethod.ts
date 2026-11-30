// src/database/models/PayoutMethod.ts
//
// Where a Pandit's money goes: a bank account or a UPI ID. Every new entry
// starts as pending and the team verifies it before money is sent; until
// then payouts keep going to the current verified method. When a new method
// of the same type is verified, the old one is retired (kept for the
// payout history, hidden from the dashboard).
//
// The full account number is stored encrypted (utils/crypto.ts) and is never
// read by the Pandit routes — only the last 4 digits are shown.
import { Schema, model, Document, Types } from "mongoose";

export type PayoutMethodType = "bank" | "upi";
export type PayoutMethodStatus = "pending" | "verified" | "failed";

export interface IPayoutMethod extends Document {
  /** The Pandit's User id. */
  panditId: Types.ObjectId;
  type: PayoutMethodType;
  // Bank
  holderName?: string;
  bankName?: string;
  accountNumberEnc?: string;
  accountLast4?: string;
  ifsc?: string;
  // UPI
  upiId?: string;
  status: PayoutMethodStatus;
  /** Why it failed, shown to the Pandit. */
  reason?: string;
  verifiedAt?: Date;
  verifiedBy?: Types.ObjectId;
  /** The verified method payouts go to. At most one per Pandit. */
  isDefault: boolean;
  retiredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const payoutMethodSchema = new Schema<IPayoutMethod>(
  {
    panditId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["bank", "upi"], required: true },
    holderName: { type: String, trim: true, maxlength: 120 },
    bankName: { type: String, trim: true, maxlength: 120 },
    accountNumberEnc: { type: String, select: false },
    accountLast4: { type: String, match: /^\d{4}$/ },
    ifsc: { type: String, uppercase: true, trim: true, match: /^[A-Z]{4}0[A-Z0-9]{6}$/ },
    upiId: { type: String, lowercase: true, trim: true, maxlength: 100 },
    status: { type: String, enum: ["pending", "verified", "failed"], default: "pending" },
    reason: { type: String, trim: true, maxlength: 300 },
    verifiedAt: { type: Date },
    verifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
    isDefault: { type: Boolean, default: false },
    retiredAt: { type: Date },
  },
  { timestamps: true }
);

payoutMethodSchema.index({ panditId: 1, retiredAt: 1, createdAt: -1 });
payoutMethodSchema.index({ status: 1, createdAt: 1 });
// Only one default per Pandit.
payoutMethodSchema.index({ panditId: 1 }, { unique: true, partialFilterExpression: { isDefault: true } });

export const PayoutMethod = model<IPayoutMethod>("PayoutMethod", payoutMethodSchema);
