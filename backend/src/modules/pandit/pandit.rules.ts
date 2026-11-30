// src/modules/pandit/pandit.rules.ts
//
// The Pandit partner programme's rules as plain functions: money, dates,
// codes, masking and wording. Nothing here reads the database, so every
// rule is covered by tests/unit/panditRules.test.ts and the services only
// fetch data and apply these.
//
// Money is tracked as a running balance:
//   earned    = approved + paid commissions (negative adjustments included)
//   paid out  = payouts that are processing or processed
//   available = earned − paid out
// so a Pandit can withdraw any amount between the minimum and what is
// available, and a commission taken back after payment simply comes off
// the next payout. Commissions are then marked paid oldest first, as far
// as the money sent covers them (rowsToMarkPaid).
//
// All calendar rules use India time (UTC+5:30, no daylight saving).

// ── Money ─────────────────────────────────────────────────────────────

/** Round to the paisa (half away from zero). */
export function round2(n: number): number {
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
}

const RUPEES = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** ₹1,23,456.5 */
export function formatRupees(n: number): string {
  return `₹${RUPEES.format(n)}`;
}

/**
 * What a commission is worked out on: the items, after any coupon, without
 * GST or shipping. Returned items come off, along with their share of the
 * coupon.
 */
export function commissionBase(order: { subtotal: number; discount: number; returnedValue?: number }): number {
  const subtotal = Math.max(0, order.subtotal);
  if (subtotal === 0) return 0;
  const kept = Math.max(0, subtotal - Math.max(0, order.returnedValue ?? 0));
  const discount = Math.min(Math.max(0, order.discount), subtotal);
  return round2(Math.max(0, kept - discount * (kept / subtotal)));
}

export function commissionAmount(base: number, rate: number): number {
  return round2((base * rate) / 100);
}

// ── Referral window ───────────────────────────────────────────────────

/** Same day of the month, `months` later; the 31st becomes the month's last day when needed. */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/** Does an order still earn commission? attributionMonths 0 = every order, for good. */
export function withinAttribution(referredAt: Date, orderDate: Date, attributionMonths: number): boolean {
  if (!attributionMonths) return true;
  return orderDate.getTime() < addMonths(referredAt, attributionMonths).getTime();
}

// ── Orders ────────────────────────────────────────────────────────────

export const VOID_ORDER_STATUSES = ["cancelled", "returned", "refunded"];

export type OrderGroup = "in_progress" | "delivered" | "cancelled";

export const ORDER_GROUP_STATUSES: Record<OrderGroup, string[]> = {
  in_progress: ["pending", "confirmed", "processing", "ready_for_pickup", "shipped", "out_for_delivery", "NDR"],
  delivered: ["delivered"],
  cancelled: VOID_ORDER_STATUSES,
};

export function isVoidOrderStatus(status: string): boolean {
  return VOID_ORDER_STATUSES.includes(status);
}

export function orderGroup(status: string): OrderGroup {
  if (status === "delivered") return "delivered";
  return isVoidOrderStatus(status) ? "cancelled" : "in_progress";
}

export function voidReason(status: string): string {
  if (status === "returned") return "Order returned";
  if (status === "refunded") return "Order refunded";
  return "Order cancelled";
}

// ── Keeping a commission in step with its order ───────────────────────

export type CommissionStatus = "pending" | "approved" | "paid" | "void";

export interface SyncInput {
  /** The order as it is now. */
  orderStatus: string;
  /** commissionBase() of the order now, returns taken off. */
  base: number;
  now: Date;
  approvalDays: number;
  /** The order's commission row (kind "order"). */
  commission: {
    status: CommissionStatus;
    rate: number;
    orderAmount: number;
    amount: number;
    orderStatus: string;
    deliveredAt?: Date | null;
  };
  /** The order's adjustment row, if one exists. */
  adjustment?: { status: CommissionStatus; amount: number } | null;
}

export type SyncStep =
  /** Update fields on the commission row. */
  | { type: "set"; fields: Partial<{ orderStatus: string; orderAmount: number; amount: number; deliveredAt: Date; expectedApprovalAt: Date }> }
  /** The order was cancelled, returned or refunded before payment: the commission ends. */
  | { type: "void"; reason: string }
  /** Money already paid on this order is too much: make the adjustment row this (negative) amount; 0 removes it. */
  | { type: "adjust"; amount: number }
  /** Can't be fixed automatically — tell the team. */
  | { type: "alert"; message: string };

export function approvalDate(deliveredAt: Date, approvalDays: number): Date {
  return new Date(deliveredAt.getTime() + approvalDays * DAY_MS);
}

/**
 * What to change so a commission matches its order. Running it again with
 * the same input returns nothing, so the sync can run as often as needed.
 */
export function planCommissionSync(input: SyncInput): SyncStep[] {
  const { commission: c, orderStatus, now } = input;
  const steps: SyncStep[] = [];
  const fields: Extract<SyncStep, { type: "set" }>["fields"] = {};
  if (orderStatus !== c.orderStatus) fields.orderStatus = orderStatus;

  const voided = isVoidOrderStatus(orderStatus);
  const base = voided ? 0 : round2(input.base);
  const amountNow = commissionAmount(base, c.rate);

  if (c.status === "pending" || c.status === "approved") {
    if (voided) {
      steps.push({ type: "void", reason: voidReason(orderStatus) });
    } else {
      if (base !== c.orderAmount) {
        fields.orderAmount = base;
        fields.amount = amountNow;
      }
      if (c.status === "pending" && orderStatus === "delivered" && !c.deliveredAt) {
        fields.deliveredAt = now;
        fields.expectedApprovalAt = approvalDate(now, input.approvalDays);
      }
    }
  } else if (c.status === "paid") {
    const owed = round2(Math.min(0, amountNow - c.amount));
    const current = input.adjustment && input.adjustment.status !== "void" ? input.adjustment.amount : 0;
    if (owed !== current) {
      if (input.adjustment && input.adjustment.status === "paid") {
        steps.push({
          type: "alert",
          message: `Commission adjustment already settled; a further ${formatRupees(round2(current - owed))} needs a manual adjustment`,
        });
      } else {
        steps.push({ type: "adjust", amount: owed });
      }
    }
  }
  // A void commission stays void.

  if (Object.keys(fields).length) steps.unshift({ type: "set", fields });
  return steps;
}

/** A pending commission is approved once its order has been delivered long enough and no return is open. */
export function isDueForApproval(
  c: { status: CommissionStatus; orderStatus: string; expectedApprovalAt?: Date | null },
  now: Date,
  hasOpenReturn: boolean
): boolean {
  return (
    c.status === "pending" &&
    c.orderStatus === "delivered" &&
    Boolean(c.expectedApprovalAt) &&
    (c.expectedApprovalAt as Date).getTime() <= now.getTime() &&
    !hasOpenReturn
  );
}

// ── Balance ───────────────────────────────────────────────────────────

export interface LedgerTotals {
  /** Pending commissions. */
  pending: number;
  /** Approved + paid commissions, adjustments included. */
  earned: number;
  /** Payouts processed (money sent). */
  paidOut: number;
  /** Payouts still processing. */
  inPayout: number;
}

export interface Balances {
  /** Everything earned that still counts: pending + approved + paid. */
  total: number;
  /** Can be withdrawn or paid out now. */
  available: number;
  pending: number;
  /** Money already sent. */
  withdrawn: number;
  /** Taken back after payment and not yet recovered; comes off future commission. */
  owed: number;
}

export function balances(t: LedgerTotals): Balances {
  const free = round2(t.earned - t.paidOut - t.inPayout);
  return {
    total: round2(t.pending + t.earned),
    available: Math.max(0, free),
    pending: round2(t.pending),
    withdrawn: round2(t.paidOut),
    owed: Math.max(0, round2(-free)),
  };
}

/**
 * Which approved commissions to mark paid after money is sent. `rows` are
 * every approved and paid commission, NEWEST first; `unpaid` is earned −
 * processed payouts. The newest rows that make up the unpaid amount stay
 * approved; everything older is covered.
 */
export function rowsToMarkPaid(
  rows: { id: string; amount: number; status: "approved" | "paid" }[],
  unpaid: number
): string[] {
  let remaining = round2(unpaid);
  const ids: string[] = [];
  for (const row of rows) {
    if (remaining > 0) {
      remaining = round2(remaining - row.amount);
      continue;
    }
    if (row.status === "approved") ids.push(row.id);
  }
  return ids;
}

// ── Withdrawals ───────────────────────────────────────────────────────

/** The problem with a withdrawal request in plain words, or null when it is fine. */
export function withdrawalProblem(r: {
  amount: number;
  available: number;
  minimum: number;
  enabled: boolean;
  methodVerified: boolean;
}): string | null {
  if (!r.enabled) return "Withdrawals are paused right now. Your balance will be paid on payout day.";
  if (!Number.isFinite(r.amount) || r.amount <= 0) return "Enter the amount you want to withdraw.";
  if (round2(r.amount) !== r.amount) return "Enter the amount in rupees and paise only.";
  if (r.amount < r.minimum) return `Minimum withdrawal is ${formatRupees(r.minimum)}.`;
  if (r.amount > r.available) return `You can withdraw up to ${formatRupees(r.available)} right now.`;
  if (!r.methodVerified) return "Choose a verified bank account or UPI ID.";
  return null;
}

// ── India time ────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Calendar parts of a moment in India time. month is 0–11, weekday 0 = Sunday. */
export function istParts(date: Date) {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    weekday: d.getUTCDay(),
  };
}

/** The moment a given India-time date and hour begins. Month overflow rolls over (month 12 = next January). */
export function istDate(year: number, month: number, day: number, hour = 0): Date {
  return new Date(Date.UTC(year, month, day, hour) - IST_OFFSET_MS);
}

export function startOfIstDay(date: Date): Date {
  const p = istParts(date);
  return istDate(p.year, p.month, p.day);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Skip Saturdays and Sundays (public holidays are not known here). */
export function addWorkingDays(from: Date, days: number): Date {
  let d = new Date(from.getTime());
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    const wd = istParts(d).weekday;
    if (wd !== 0 && wd !== 6) left--;
  }
  return d;
}

// ── Payout schedule and codes ─────────────────────────────────────────

/** "2026-12" — the month a scheduled payout belongs to. */
export function payoutPeriod(date: Date): string {
  const p = istParts(date);
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}`;
}

/** "2612" — year and month in payout codes. */
export function yymm(date: Date): string {
  const p = istParts(date);
  return `${String(p.year % 100).padStart(2, "0")}${String(p.month + 1).padStart(2, "0")}`;
}

/** PO-2612-0001 for a monthly payout, WR-2611-0012 for a withdrawal. */
export function payoutCode(kind: "scheduled" | "withdrawal", date: Date, seq: number): string {
  return `${kind === "scheduled" ? "PO" : "WR"}-${yymm(date)}-${String(seq).padStart(4, "0")}`;
}

/** Counter key for payout codes, one series per kind per month. */
export function payoutCounterKey(kind: "scheduled" | "withdrawal", date: Date): string {
  return `${kind === "scheduled" ? "payout" : "withdrawal"}:${yymm(date)}`;
}

/** Has this month's payout day come (India time)? The run itself happens once per month. */
export function monthlyRunDue(now: Date, payoutDayOfMonth: number): boolean {
  return istParts(now).day >= payoutDayOfMonth;
}

/** When the next scheduled payout runs. `ranThisMonth`: this month's run is already done. */
export function nextPayoutDate(now: Date, payoutDayOfMonth: number, ranThisMonth: boolean): Date {
  const p = istParts(now);
  if (p.day < payoutDayOfMonth) return istDate(p.year, p.month, payoutDayOfMonth);
  if (!ranThisMonth) return startOfIstDay(now);
  return istDate(p.year, p.month + 1, payoutDayOfMonth);
}

// ── Date ranges (list filters) ────────────────────────────────────────

export type DateRangeKey = "all" | "7d" | "30d" | "90d" | "month" | "custom";

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseYmd(s?: string): Date | undefined {
  const m = s ? YMD.exec(s) : null;
  if (!m) return undefined;
  return istDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Start (inclusive) and end (exclusive) of a list filter, India time. Custom dates are yyyy-mm-dd, both days included. */
export function rangeBounds(range: DateRangeKey | undefined, now: Date, from?: string, to?: string): { start?: Date; end?: Date } {
  const today = startOfIstDay(now);
  switch (range) {
    case "7d":
      return { start: addDays(today, -6) };
    case "30d":
      return { start: addDays(today, -29) };
    case "90d":
      return { start: addDays(today, -89) };
    case "month": {
      const p = istParts(now);
      return { start: istDate(p.year, p.month, 1) };
    }
    case "custom": {
      const start = parseYmd(from);
      const last = parseYmd(to);
      return { start, end: last ? addDays(last, 1) : undefined };
    }
    default:
      return {};
  }
}

// ── Charts ────────────────────────────────────────────────────────────

export type ChartPeriod = "daily" | "weekly" | "monthly" | "yearly";

export interface Bucket {
  label: string;
  fullLabel: string;
  start: Date;
  /** Exclusive. */
  end: Date;
  current: boolean;
}

/** Monthly charts start from the month the Pandit joined, at most this many months back. */
export const MAX_CHART_MONTHS = 36;

function monthBucket(year: number, month: number, now: Date): Bucket {
  const start = istDate(year, month, 1);
  const end = istDate(year, month + 1, 1);
  const p = istParts(start);
  return {
    label: MONTHS[p.month],
    fullLabel: `${MONTHS_LONG[p.month]} ${p.year}`,
    start,
    end,
    current: now >= start && now < end,
  };
}

/** The last `count` months, oldest first, ending with this month. */
export function lastMonths(now: Date, count: number): Bucket[] {
  const p = istParts(now);
  const out: Bucket[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(monthBucket(p.year, p.month - i, now));
  return out;
}

function financialYearStart(date: Date): number {
  const p = istParts(date);
  return p.month >= 3 ? p.year : p.year - 1;
}

/** Chart bars, oldest first: 14 days, 12 weeks (Monday–Sunday), months since joining, or financial years. */
export function chartBuckets(period: ChartPeriod, now: Date, joinedAt: Date): Bucket[] {
  const today = startOfIstDay(now);
  const out: Bucket[] = [];

  if (period === "daily") {
    for (let i = 13; i >= 0; i--) {
      const start = addDays(today, -i);
      const p = istParts(start);
      out.push({
        label: String(p.day),
        fullLabel: `${WEEKDAYS[p.weekday]}, ${p.day} ${MONTHS[p.month]} ${p.year}`,
        start,
        end: addDays(start, 1),
        current: i === 0,
      });
    }
    return out;
  }

  if (period === "weekly") {
    const sinceMonday = (istParts(today).weekday + 6) % 7;
    const thisWeek = addDays(today, -sinceMonday);
    for (let i = 11; i >= 0; i--) {
      const start = addDays(thisWeek, -7 * i);
      const end = addDays(start, 7);
      const a = istParts(start);
      const b = istParts(addDays(start, 6));
      const fullLabel =
        a.month === b.month ? `${a.day}–${b.day} ${MONTHS[a.month]}` : `${a.day} ${MONTHS[a.month]} – ${b.day} ${MONTHS[b.month]}`;
      out.push({ label: `${a.day} ${MONTHS[a.month]}`, fullLabel, start, end, current: i === 0 });
    }
    return out;
  }

  if (period === "monthly") {
    const p = istParts(now);
    const j = istParts(joinedAt.getTime() > now.getTime() ? now : joinedAt);
    const span = (p.year - j.year) * 12 + (p.month - j.month) + 1;
    return lastMonths(now, Math.min(Math.max(span, 1), MAX_CHART_MONTHS));
  }

  // yearly — Indian financial year, April to March
  const last = financialYearStart(now);
  const first = Math.min(financialYearStart(joinedAt), last);
  for (let y = first; y <= last; y++) {
    const start = istDate(y, 3, 1);
    const end = istDate(y + 1, 3, 1);
    out.push({
      label: `FY ${y}–${String((y + 1) % 100).padStart(2, "0")}`,
      fullLabel: `April ${y} – March ${y + 1}`,
      start,
      end,
      current: y === last,
    });
  }
  return out;
}

// ── Codes and links ───────────────────────────────────────────────────

/** NSP-1001, NSP-1002, … from a running number. */
export function formatPanditCode(seq: number): string {
  return `NSP-${1000 + seq}`;
}

/** Accepts "NSP-1042", "nsp1042" or "NSP 1042"; anything else is null. */
export function normalizePanditCode(input: string): string | null {
  const m = /^\s*NSP[\s-]?(\d{4,6})\s*$/i.exec(input ?? "");
  return m ? `NSP-${m[1]}` : null;
}

/** https://nityasamagri.in/r/NSP1042 — with ?s=qr for the address inside the QR code. */
export function referralUrl(storeUrl: string, panditCode: string, source?: "qr"): string {
  const base = storeUrl.replace(/\/+$/, "");
  return `${base}/r/${panditCode.replace("-", "")}${source === "qr" ? "?s=qr" : ""}`;
}

/** The ID a Pandit sees for a customer, e.g. NSC-7F3A21 — no name, phone or email. */
export function customerCode(userId: string): string {
  return `NSC-${String(userId).slice(-6).toUpperCase()}`;
}

/** First name and last initial ("Asha S."); "Customer" when there is no real name. */
export function customerDisplayName(name?: string | null): string {
  const clean = (name ?? "").trim();
  if (!clean || clean === "New User" || /@|\d{4,}/.test(clean)) return "Customer";
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  const initial = firstGrapheme(last).toLocaleUpperCase("en-IN");
  return `${parts[0]} ${initial}.`;
}

function firstGrapheme(word: string): string {
  const seg = new Intl.Segmenter("en", { granularity: "grapheme" }).segment(word)[Symbol.iterator]().next();
  return seg.done ? "" : seg.value.segment;
}

export type ReferralStatus = "registered" | "first_order" | "repeat";

export function referralStatus(orders: number): ReferralStatus {
  if (orders <= 0) return "registered";
  return orders === 1 ? "first_order" : "repeat";
}

/** Share of `whole`, to one decimal place: 12.5 means 12.5 %. */
export function percentOf(part: number, whole: number): number {
  if (!whole) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

// ── Bank, UPI and PAN ─────────────────────────────────────────────────

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ACCOUNT_NUMBER_RE = /^\d{9,18}$/;
export const UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

export function maskAccount(last4?: string | null): string {
  return last4 ? `••••${last4}` : "";
}

/** ramesh@okaxis → ra•••@okaxis */
export function maskUpi(upiId?: string | null): string {
  if (!upiId) return "";
  const [name, handle] = upiId.split("@");
  const shown = name.length > 2 ? name.slice(0, 2) : name.slice(0, 1);
  return `${shown}•••@${handle ?? ""}`;
}

/** ABCDE1234F → ••••••234F */
export function maskPan(last4?: string | null): string {
  return last4 ? `••••••${last4}` : "";
}

/** "SBI ••••4821" or "UPI ra•••@okaxis" — what the dashboard and payouts show. */
export function payoutMethodLabel(m: { type: "bank" | "upi"; bankName?: string | null; accountLast4?: string | null; upiId?: string | null }): string {
  if (m.type === "upi") return `UPI ${maskUpi(m.upiId)}`;
  return `${m.bankName?.trim() || "Bank"} ${maskAccount(m.accountLast4)}`;
}
