// src/database/models/PanditProgram.ts
//
// The rules of the Pandit partner programme — one document for the whole
// shop (key: "pandit-program"), changed by the Super Admin. Every number the
// Pandit Dashboard shows about approval, payouts and withdrawals comes from
// here, so a rule can change without a code release.
import { Schema, model, Document } from "mongoose";

export interface IPanditProgram extends Document {
  key: string;
  /** Commission % a new Pandit starts on (each Pandit can then have their own). */
  defaultRate: number;
  /** Days after delivery before a commission is approved (the return window). */
  approvalDays: number;
  /** Day of the month the scheduled payout runs (1–28). */
  payoutDayOfMonth: number;
  /** Smallest amount paid out or withdrawn; less than this carries forward. */
  minPayout: number;
  /** Working days the team takes to send a payout or withdrawal. */
  processingDays: number;
  /** Pandits may ask for their available balance before payout day. */
  withdrawalsEnabled: boolean;
  /**
   * How long a referred customer's orders earn commission, in months from
   * the day they signed up. 0 = every order, for as long as they shop.
   */
  attributionMonths: number;
  /** Days the storefront remembers a referral code before sign-up. */
  referralWindowDays: number;
  createdAt: Date;
  updatedAt: Date;
}

export const PANDIT_PROGRAM_KEY = "pandit-program";

const panditProgramSchema = new Schema<IPanditProgram>(
  {
    key: { type: String, required: true, unique: true, default: PANDIT_PROGRAM_KEY },
    defaultRate: { type: Number, default: 5, min: 0, max: 50 },
    approvalDays: { type: Number, default: 7, min: 0, max: 90 },
    payoutDayOfMonth: { type: Number, default: 1, min: 1, max: 28 },
    minPayout: { type: Number, default: 500, min: 0 },
    processingDays: { type: Number, default: 2, min: 0, max: 30 },
    withdrawalsEnabled: { type: Boolean, default: true },
    attributionMonths: { type: Number, default: 0, min: 0, max: 120 },
    referralWindowDays: { type: Number, default: 30, min: 1, max: 365 },
  },
  { timestamps: true }
);

export const PanditProgram = model<IPanditProgram>("PanditProgram", panditProgramSchema);
