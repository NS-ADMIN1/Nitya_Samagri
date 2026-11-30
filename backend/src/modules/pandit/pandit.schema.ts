// src/modules/pandit/pandit.schema.ts
//
// Checks for everything the Pandit Dashboard sends to /pandit/*. Filters
// that the dashboard leaves out fall back to the same defaults it uses.
import { z } from "zod";
import { PANDIT_NOTIFICATION_TYPES } from "../../database/models/PanditNotification";
import { objectId, pageQuery } from "../../utils/validators";
import { ACCOUNT_NUMBER_RE, IFSC_RE, UPI_RE } from "./pandit.rules";

const dir = z.enum(["asc", "desc"]).default("desc");
const search = z.string().trim().max(60).optional();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd");
/** "all" means no filter. */
const allMeansNone = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .union([z.enum(values), z.literal("all")])
    .optional()
    .transform((v) => (v === "all" ? undefined : (v as T | undefined)));
/** ?flag=1 / 0 / true / false */
const flag = (fallback: boolean) =>
  z
    .enum(["1", "0", "true", "false"])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === "1" || v === "true"));

// ── Dashboard ─────────────────────────────────────────────────────────

export const ChartQuerySchema = z.object({
  period: z.enum(["daily", "weekly", "monthly", "yearly"]).default("weekly"),
});

// ── Commissions ───────────────────────────────────────────────────────

const commissionFilters = {
  status: allMeansNone(["pending", "approved", "paid", "void"]),
  range: allMeansNone(["7d", "30d", "90d", "month", "custom"]),
  from: ymd.optional(),
  to: ymd.optional(),
  q: search,
  sort: z.enum(["date", "amount", "commission"]).default("date"),
  dir,
};
export const CommissionListQuerySchema = z.object({ ...commissionFilters, ...pageQuery(100, 10) });
export const CommissionExportQuerySchema = z.object(commissionFilters);

// ── Orders ────────────────────────────────────────────────────────────

const orderFilters = {
  group: allMeansNone(["in_progress", "delivered", "cancelled"]),
  commission: allMeansNone(["pending", "approved", "paid"]),
  range: allMeansNone(["7d", "30d", "90d", "month"]),
  q: search,
  sort: z.enum(["date", "amount"]).default("date"),
  dir,
};
export const OrderListQuerySchema = z.object({ ...orderFilters, ...pageQuery(100, 10) });
export const OrderExportQuerySchema = z.object(orderFilters);
export const OrderParamSchema = z.object({ orderId: z.string().trim().min(3).max(40) });

// ── Referrals ─────────────────────────────────────────────────────────

export const ReferralListQuerySchema = z.object({
  status: allMeansNone(["registered", "first_order", "repeat"]),
  source: allMeansNone(["qr", "link"]),
  range: allMeansNone(["month", "30d", "90d"]),
  q: search,
  sort: z.enum(["registered", "orders", "commission"]).default("registered"),
  dir,
  ...pageQuery(100, 10),
});

// ── Earnings and payouts ──────────────────────────────────────────────

export const PayoutListQuerySchema = z.object({
  status: allMeansNone(["processing", "processed", "rejected"]),
  q: search,
  ...pageQuery(100, 10),
});

export const WithdrawSchema = z.object({
  amount: z.coerce.number({ invalid_type_error: "Enter the amount you want to withdraw." }).positive("Enter the amount you want to withdraw.").max(10_000_000),
  methodId: objectId(),
});

// ── QR code ───────────────────────────────────────────────────────────

export const QrPngQuerySchema = z.object({
  style: z.enum(["classic", "navy", "saffron"]).default("classic"),
  showId: flag(true),
});

export const QrPdfQuerySchema = QrPngQuerySchema.extend({
  size: z.enum(["a6", "a5", "sticker"]).default("a6"),
});

// ── Profile ───────────────────────────────────────────────────────────

/** "" or null clears the number; anything else must be a whole number of years. */
const years = z.preprocess(
  (v) => (v === "" || v === null ? null : typeof v === "string" ? Number(v) : v),
  z.number().int("Enter whole years").min(0).max(80).nullable()
);

export const ProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    email: z.union([z.string().trim().toLowerCase().email(), z.literal("")]).optional(),
    address: z.string().trim().max(300).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    state: z.string().trim().max(60).optional(),
    pin: z.union([z.string().trim().regex(/^[1-9]\d{5}$/, "PIN code is 6 digits"), z.literal("")]).optional(),
    experienceYears: years.optional(),
    languages: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    specializations: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: "Nothing to update" });

export const BankAccountSchema = z.object({
  accountHolder: z.string().trim().min(2, "Enter the account holder's name as the bank has it.").max(120),
  accountNumber: z
    .string()
    .transform((s) => s.replace(/\s+/g, ""))
    .pipe(z.string().regex(ACCOUNT_NUMBER_RE, "Enter the account number (9 to 18 digits).")),
  ifsc: z.string().trim().toUpperCase().regex(IFSC_RE, "Enter a valid IFSC code, e.g. SBIN0001234."),
});

export const UpiSchema = z.object({
  upiId: z.string().trim().toLowerCase().regex(UPI_RE, "Enter a valid UPI ID, e.g. name@okaxis."),
});

// ── Notifications ─────────────────────────────────────────────────────

export const NotificationListQuerySchema = z.object({
  type: z.enum(PANDIT_NOTIFICATION_TYPES).optional(),
  unread: flag(false),
  ...pageQuery(50, 20),
});

export const NotificationIdParamSchema = z.object({ id: objectId() });

const channels = z.object({ whatsapp: z.boolean().optional(), email: z.boolean().optional() });

export const NotificationPrefsSchema = z.object({
  preferences: z.record(z.enum(PANDIT_NOTIFICATION_TYPES), channels),
});
