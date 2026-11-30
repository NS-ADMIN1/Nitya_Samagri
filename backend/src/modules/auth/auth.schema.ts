// src/modules/auth/auth.schema.ts
import { z } from "zod";
import { indianPhone, staffEmail } from "../../utils/validators";
import { ReferralSchema } from "../pandit/referral.schema";

// A Pandit's referral code, sent by the storefront with a new customer's
// sign-up. A malformed one is dropped rather than failing the sign-up.
const optionalReferral = ReferralSchema.optional().catch(undefined);

// A new account must prove the mobile number OR the email first:
//   • idToken    — Firebase ID token from a phone-OTP check
//   • emailToken — from POST /auth/email-otp/verify or /auth/email-login/verify
//                  (needs `email` too)
// The storefront is OTP-only, so the password is optional: an account
// created without one logs in with a mobile OTP or an emailed code.
export const RegisterSchema = z
  .object({
    name:       z.string().min(2).max(60),
    phone:      indianPhone(),
    email:      z.string().trim().toLowerCase().email().optional(),
    password:   z.string().min(8).max(72).optional(),
    idToken:    z.string().min(1).optional(),
    emailToken: z.string().min(1).optional(),
    referral:   optionalReferral,
  })
  .refine((d) => !!d.idToken || !!d.emailToken, {
    message: "Verify your mobile number or email before creating an account",
    path: ["verification"],
  })
  .refine((d) => !d.emailToken || !!d.email, {
    message: "Enter the email address you verified",
    path: ["email"],
  });

export const EmailOtpSendSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const EmailOtpVerifySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code:  z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

// ── Staff (admin panel) login — OTP only, no passwords ───────────────────────
// Email: a 6-digit code sent to an @nityasamagri.in / @adminns.in address.
// Mobile: the Firebase phone-OTP ID token (same as the storefront's).
export const StaffEmailCodeSendSchema = z.object({
  email: staffEmail(),
});

export const StaffEmailCodeVerifySchema = z.object({
  email: staffEmail(),
  code:  z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

// The customer finishes OTP entry in the Firebase client SDK and sends us
// the ID token it returns.
export const OtpVerifySchema = z.object({
  idToken: z.string().min(1),
});

// Storefront phone OTP: a first sign-in creates the account, so it may
// carry the Pandit referral code the visitor arrived with.
export const CustomerOtpVerifySchema = OtpVerifySchema.extend({
  referral: optionalReferral,
});

// ── Pandit Dashboard login — OTP only, no passwords ──────────────────────────
// Email: a 6-digit code sent to the Pandit's verified email (any domain).
// Mobile: the Firebase phone-OTP ID token (OtpVerifySchema).
export const PanditEmailCodeSendSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const PanditEmailCodeVerifySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code:  z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const RefreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const UpdateProfileSchema = z
  .object({
    name:  z.string().trim().min(2).max(60).optional(),
    email: z.string().email().optional(),
  })
  .refine((d) => d.name !== undefined || d.email !== undefined, { message: "Nothing to update" });

export type RegisterInput      = z.infer<typeof RegisterSchema>;
export type StaffEmailCodeVerifyInput = z.infer<typeof StaffEmailCodeVerifySchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type EmailOtpVerifyInput = z.infer<typeof EmailOtpVerifySchema>;
export type PanditEmailCodeVerifyInput = z.infer<typeof PanditEmailCodeVerifySchema>;