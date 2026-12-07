// src/modules/pandit-admin/pandit-admin.schema.ts
//
// Checks for the Super Admin's Pandit partner API (/admin/pandits).
import { z } from "zod";
import { indianPhone, objectId, pageQuery } from "../../utils/validators";

const partnerStatus = z.enum(["pending_approval", "active", "inactive"]);
const rate = z.coerce.number().min(0, "Rate can't be below 0%").max(50, "Rate can't be above 50%");
const search = z.string().trim().max(60).optional();
const pin = z.union([z.string().trim().regex(/^[1-9]\d{5}$/, "PIN code is 6 digits"), z.literal("")]);
const list = (max: number, each: number) => z.array(z.string().trim().min(1).max(each)).max(max);
const years = z.preprocess(
  (v) => (v === "" || v === null ? null : typeof v === "string" ? Number(v) : v),
  z.number().int().min(0).max(80).nullable()
);

export const PanditIdParamSchema = z.object({ id: objectId() });
export const PayoutIdParamSchema = z.object({ payoutId: objectId() });
export const MethodIdParamSchema = z.object({ methodId: objectId() });

export const PanditListQuerySchema = z.object({
  status: partnerStatus.optional(),
  q: search,
  ...pageQuery(100, 20),
});

export const PanditCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  phone: indianPhone(),
  email: z.union([z.string().trim().toLowerCase().email(), z.literal("")]).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  pin: pin.optional(),
  commissionRate: rate.optional(),
  status: partnerStatus.optional(),
  experienceYears: years.optional(),
  languages: list(20, 40).optional(),
  specializations: list(30, 60).optional(),
});

export const PanditUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    email: z.union([z.string().trim().toLowerCase().email(), z.literal("")]).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    state: z.string().trim().max(60).optional(),
    address: z.string().trim().max(300).optional(),
    pin: pin.optional(),
    experienceYears: years.optional(),
    languages: list(20, 40).optional(),
    specializations: list(30, 60).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: "Nothing to update" });

export const PanditStatusSchema = z
  .object({
    status: partnerStatus.optional(),
    accountStatus: z.enum(["active", "blocked"]).optional(),
  })
  .refine((d) => d.status || d.accountStatus, { message: "Choose a status" });

export const RateSchema = z.object({ rate });

export const PanSchema = z.object({
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, "Enter a valid PAN, e.g. ABCDE1234F."),
});

/** approve: true, or false with a reason the Pandit will see. */
export const ReviewSchema = z
  .object({
    approve: z.boolean(),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .refine((d) => d.approve || d.reason, { message: "Give the reason the Pandit will see", path: ["reason"] });

export const ReasonSchema = z.object({ reason: z.string().trim().min(3).max(300) });

export const PayoutAdminListQuerySchema = z.object({
  status: z.enum(["processing", "processed", "rejected"]).optional(),
  kind: z.enum(["scheduled", "withdrawal"]).optional(),
  q: search,
  ...pageQuery(100, 20),
});

export const PayoutSentSchema = z.object({
  utr: z.string().trim().min(6, "Enter the bank reference (UTR)").max(40),
});

export const ProgramUpdateSchema = z
  .object({
    defaultRate: rate.optional(),
    approvalDays: z.coerce.number().int().min(0).max(90).optional(),
    payoutDayOfMonth: z.coerce.number().int().min(1).max(28).optional(),
    minPayout: z.coerce.number().min(0).max(100000).optional(),
    processingDays: z.coerce.number().int().min(0).max(30).optional(),
    withdrawalsEnabled: z.boolean().optional(),
    attributionMonths: z.coerce.number().int().min(0).max(120).optional(),
    referralWindowDays: z.coerce.number().int().min(1).max(365).optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), { message: "Nothing to update" });

export const AnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(1000),
  audience: z.enum(["active", "all"]).default("active"),
  /** A button to a dashboard page, e.g. { label: "View QR code", href: "/qr-code" }. */
  action: z
    .object({
      label: z.string().trim().min(2).max(40),
      href: z.string().trim().regex(/^\/[a-z0-9\-/?=&]*$/i, "Use a dashboard path such as /qr-code"),
    })
    .optional(),
});

// ── Registration applications (from panditji.nityasamagri.in/register) ──

export const ApplicationIdParamSchema = z.object({ applicationId: objectId() });

export const ApplicationListQuerySchema = z.object({
  status: z.enum(["pending", "approved", "declined"]).optional(),
  q: search,
  ...pageQuery(100, 20),
});

/** Approve: the commission rate is optional — the programme's default rate is used without it. */
export const ApplicationApproveSchema = z.object({ rate: rate.optional() });

export type PanditListQuery = z.infer<typeof PanditListQuerySchema>;
export type ApplicationListQuery = z.infer<typeof ApplicationListQuerySchema>;
export type PanditCreateInput = z.infer<typeof PanditCreateSchema>;
export type PanditUpdateInput = z.infer<typeof PanditUpdateSchema>;
export type PanditStatusInput = z.infer<typeof PanditStatusSchema>;
export type PayoutAdminListQuery = z.infer<typeof PayoutAdminListQuerySchema>;
export type ProgramUpdateInput = z.infer<typeof ProgramUpdateSchema>;
export type AnnouncementInput = z.infer<typeof AnnouncementSchema>;