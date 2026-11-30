// src/database/models/Commission.ts
//
// The Pandit's money ledger: one row per order placed by a customer they
// referred. It moves pending → approved → paid, or ends as void when the
// order is cancelled, returned or refunded before the money was paid.
//
// Money is a running balance (see modules/pandit/pandit.rules.ts): approved
// and paid rows are what the Pandit has earned, payouts are what was sent.
// Approved rows are marked paid, oldest first, once the money sent covers
// them.
//
// If an order is returned after its commission was paid, the paid row is
// left alone and a second row of kind "adjustment" with a negative amount
// takes it back from the next payout. The unique index allows at most one
// of each kind per order, so running the sync twice can never count an
// order twice.
import { Schema, model, Document, Types } from "mongoose";

export type CommissionStatus = "pending" | "approved" | "paid" | "void";
export type CommissionKind = "order" | "adjustment";

export interface ICommission extends Document {
  /** The Pandit's User id. */
  panditId: Types.ObjectId;
  kind: CommissionKind;
  /** The order's database id. */
  orderId: Types.ObjectId;
  /** The order number customers see, e.g. NS-20260917-0001. */
  orderCode: string;
  customerId: Types.ObjectId;
  orderDate: Date;
  /** What the commission is worked out on: items after any coupon, without GST or shipping. */
  orderAmount: number;
  /** Commission % fixed when the order was placed. */
  rate: number;
  /** Rupees, to the paisa. Negative for an adjustment. */
  amount: number;
  /** A copy of the order's status, kept in step by the sync, for lists and filters. */
  orderStatus: string;
  status: CommissionStatus;
  voidReason?: string;
  deliveredAt?: Date;
  /** deliveredAt + the programme's approval days. */
  expectedApprovalAt?: Date;
  approvedAt?: Date;
  /** The payout that completed paying this row (set when it is marked paid). */
  payoutId?: Types.ObjectId;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const commissionSchema = new Schema<ICommission>(
  {
    panditId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["order", "adjustment"], default: "order" },
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    orderCode: { type: String, required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderDate: { type: Date, required: true },
    orderAmount: { type: Number, required: true, min: 0 },
    rate: { type: Number, required: true, min: 0, max: 50 },
    amount: { type: Number, required: true },
    orderStatus: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "paid", "void"], default: "pending" },
    voidReason: { type: String },
    deliveredAt: { type: Date },
    expectedApprovalAt: { type: Date },
    approvedAt: { type: Date },
    payoutId: { type: Schema.Types.ObjectId, ref: "Payout" },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

commissionSchema.index({ orderId: 1, kind: 1 }, { unique: true });
commissionSchema.index({ panditId: 1, orderDate: -1 });
commissionSchema.index({ panditId: 1, status: 1 });
commissionSchema.index({ panditId: 1, customerId: 1 });
commissionSchema.index({ payoutId: 1 }, { partialFilterExpression: { payoutId: { $exists: true } } });
// The hourly job: pending commissions whose approval date has come.
commissionSchema.index({ status: 1, expectedApprovalAt: 1 });

export const Commission = model<ICommission>("Commission", commissionSchema);
