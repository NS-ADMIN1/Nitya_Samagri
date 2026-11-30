// src/modules/pandit/referral.schema.ts
//
// The referral code the storefront sends: on the /r/<code> page, and with a
// new customer's sign-up. Only the shape is checked here; whether the code
// belongs to an active Pandit is checked in referral.service.ts.
import { z } from "zod";

export const ReferralSchema = z.object({
  code: z.string().trim().min(4).max(20),
  source: z.enum(["qr", "link"]).default("link"),
});

/** POST /referrals/visit */
export const ReferralVisitSchema = ReferralSchema;

export type ReferralBody = z.infer<typeof ReferralSchema>;
