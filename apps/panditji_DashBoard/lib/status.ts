// apps/panditji_DashBoard/lib/status.ts
//
// One place for how every status is worded and coloured in the portal:
// commissions, orders, payouts, referred customers and verification checks.
// The wording carries the meaning; colour only reinforces it.
// components/ui/StatusBadge.tsx turns a Tone into colours.

export type Tone = "pending" | "approved" | "paid" | "danger" | "neutral" | "saffron";

export interface StatusMeta {
  label: string;
  tone: Tone;
}

// ── Commission ───────────────────────────────────────────────────────────────
// pending  → order placed, not delivered yet, or the 7-day return window is open
// approved → return window closed; counts in the available balance
// paid     → included in a processed payout
// void     → order cancelled or returned; no commission
export type CommissionStatus = "pending" | "approved" | "paid" | "void";

export const COMMISSION_STATUS: Record<CommissionStatus, StatusMeta & { help: string }> = {
  pending:  { label: "Pending",  tone: "pending",  help: "Not delivered yet, or the return window is still open" },
  approved: { label: "Approved", tone: "approved", help: "Ready for your next payout" },
  paid:     { label: "Paid",     tone: "paid",     help: "Already in your bank account" },
  void:     { label: "Void",     tone: "danger",   help: "Order cancelled or returned, so no commission" },
};

export function commissionStatusMeta(status: string): StatusMeta {
  return COMMISSION_STATUS[status as CommissionStatus] || { label: status, tone: "neutral" };
}

// ── Order (the backend's Order.status values, worded for a Pandit) ──────────
export type OrderGroup = "in_progress" | "delivered" | "cancelled";

const ORDER_STATUS: Record<string, StatusMeta & { group: OrderGroup }> = {
  pending:          { label: "Placed",           tone: "neutral",  group: "in_progress" },
  confirmed:        { label: "Confirmed",        tone: "neutral",  group: "in_progress" },
  processing:       { label: "Packed",           tone: "neutral",  group: "in_progress" },
  ready_for_pickup: { label: "Ready to ship",    tone: "neutral",  group: "in_progress" },
  shipped:          { label: "Shipped",          tone: "approved", group: "in_progress" },
  out_for_delivery: { label: "Out for delivery", tone: "approved", group: "in_progress" },
  NDR:              { label: "Delivery retry",   tone: "pending",  group: "in_progress" },
  delivered:        { label: "Delivered",        tone: "paid",     group: "delivered" },
  cancelled:        { label: "Cancelled",        tone: "danger",   group: "cancelled" },
  returned:         { label: "Returned",         tone: "danger",   group: "cancelled" },
  refunded:         { label: "Refunded",         tone: "danger",   group: "cancelled" },
};

export function orderStatusMeta(status: string): StatusMeta & { group: OrderGroup } {
  return ORDER_STATUS[status] || { label: status, tone: "neutral", group: "in_progress" };
}

/** Filter chips on My Orders: one value per group. */
export const ORDER_GROUP_LABEL: Record<OrderGroup, string> = {
  in_progress: "Pending",
  delivered: "Completed",
  cancelled: "Cancelled",
};

// ── Payout ───────────────────────────────────────────────────────────────────
export type PayoutStatus = "processing" | "processed" | "rejected";

export const PAYOUT_STATUS: Record<PayoutStatus, StatusMeta> = {
  processing: { label: "Processing", tone: "pending" },
  processed:  { label: "Processed",  tone: "paid" },
  rejected:   { label: "Rejected",   tone: "danger" },
};

export function payoutStatusMeta(status: string): StatusMeta {
  return PAYOUT_STATUS[status as PayoutStatus] || { label: status, tone: "neutral" };
}

// ── Referred customer ───────────────────────────────────────────────────────
export type ReferralStatus = "registered" | "first_order" | "repeat";

export const REFERRAL_STATUS: Record<ReferralStatus, StatusMeta> = {
  registered:  { label: "Registered · no order yet", tone: "neutral" },
  first_order: { label: "First-time buyer",          tone: "saffron" },
  repeat:      { label: "Repeat customer",           tone: "paid" },
};

export function referralStatusMeta(status: string): StatusMeta {
  return REFERRAL_STATUS[status as ReferralStatus] || { label: status, tone: "neutral" };
}

/** How a customer was linked to the Pandit. */
export type ReferralSource = "qr" | "link";

export const REFERRAL_SOURCE_LABEL: Record<ReferralSource, string> = {
  qr: "QR code",
  link: "Referral link",
};

// ── Verification (bank, UPI, PAN, photo, mobile, email) ─────────────────────
export type VerificationStatus = "verified" | "pending" | "failed" | "not_added";

export const VERIFICATION_STATUS: Record<VerificationStatus, StatusMeta> = {
  verified:  { label: "Verified",            tone: "paid" },
  pending:   { label: "Verification pending", tone: "pending" },
  failed:    { label: "Verification failed",  tone: "danger" },
  not_added: { label: "Not added",            tone: "neutral" },
};

export function verificationStatusMeta(status: string): StatusMeta {
  return VERIFICATION_STATUS[status as VerificationStatus] || { label: status, tone: "neutral" };
}
