// src/modules/auth/auth.routes.ts
//
// Sign-up, login (OTP / emailed code only), sessions and the signed-in
// person's own profile.
// (The admin customer list at /auth/admin/users is the customers module.)
import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  CustomerOtpVerifySchema,
  EmailOtpSendSchema,
  EmailOtpVerifySchema,
  OtpVerifySchema,
  PanditEmailCodeSendSchema,
  PanditEmailCodeVerifySchema,
  RefreshSchema,
  RegisterSchema,
  StaffEmailCodeSendSchema,
  StaffEmailCodeVerifySchema,
  UpdateProfileSchema,
} from "./auth.schema";
import * as authController from "./auth.controller";

const router = Router();

// Sign-up needs a verified mobile (Firebase OTP) or a verified email (code below).
// A sign-up (or a first phone OTP) may carry a Pandit referral code: { referral: { code, source } }.
router.post("/email-otp/send",   validate(EmailOtpSendSchema), authController.sendEmailOtp);
router.post("/email-otp/verify", validate(EmailOtpVerifySchema), authController.verifyEmailOtp);
// Storefront "Use Email-ID": the code logs in a customer, or starts a sign-up
// for an email with no account (the reply then carries an emailToken).
router.post("/email-login/send",   validate(EmailOtpSendSchema), authController.sendEmailLoginCode);
router.post("/email-login/verify", validate(EmailOtpVerifySchema), authController.verifyEmailLogin);
router.post("/register",   validate(RegisterSchema), authController.register);
router.post("/otp/verify", validate(CustomerOtpVerifySchema), authController.verifyOtp);

// Admin panel sign-in — OTP only, no passwords. An emailed code to an
// @nityasamagri.in / @adminns.in address, or a Firebase mobile OTP.
// Only existing staff accounts get in.
router.post("/staff/email-code/send",   validate(StaffEmailCodeSendSchema), authController.sendStaffEmailCode);
router.post("/staff/email-code/verify", validate(StaffEmailCodeVerifySchema), authController.verifyStaffEmailCode);
router.post("/staff/otp/verify",        validate(OtpVerifySchema), authController.verifyStaffOtp);

// Pandit Dashboard sign-in — OTP only. An emailed code to the Pandit's
// verified email, or a Firebase mobile OTP. Only Pandit accounts the team
// has set up get in; nothing is created here.
router.post("/pandit/email-code/send",   validate(PanditEmailCodeSendSchema), authController.sendPanditEmailCode);
router.post("/pandit/email-code/verify", validate(PanditEmailCodeVerifySchema), authController.verifyPanditEmailCode);
router.post("/pandit/otp/verify",        validate(OtpVerifySchema), authController.verifyPanditOtp);

router.post("/refresh",    validate(RefreshSchema), authController.refresh);
router.post("/logout",     authenticate, authController.logout);

router.get("/me",   authenticate, authController.me);
router.patch("/me", authenticate, validate(UpdateProfileSchema), authController.updateMe);
// A customer changes (or confirms) their email: a code goes to the new
// address, and only the right code makes it the account's email. Saving a
// profile (PATCH /me) can never replace a confirmed email.
router.post("/me/email/code",   authenticate, validate(EmailOtpSendSchema), authController.sendMyEmailCode);
router.post("/me/email/verify", authenticate, validate(EmailOtpVerifySchema), authController.verifyMyEmail);

export default router;