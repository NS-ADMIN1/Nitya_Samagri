// src/modules/auth/auth.controller.ts
import { Request, Response } from "express";
import { asyncHandler } from "../../middlewares/async.middleware";
import * as authService from "./auth.service";

// POST /api/v1/auth/register
export const register = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.register(req.body);
  res.status(201).json({ success: true, message: "Registration successful.", data });
});

// POST /api/v1/auth/email-otp/send
export const sendEmailOtp = asyncHandler(async (req: Request, res: Response) => {
  await authService.sendEmailCode(req.body.email);
  res.json({ success: true, message: "We've sent a 6-digit code to your email." });
});

// POST /api/v1/auth/email-otp/verify
export const verifyEmailOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.verifyEmailCode(req.body);
  res.json({ success: true, data });
});

// POST /api/v1/auth/email-login/send
export const sendEmailLoginCode = asyncHandler(async (req: Request, res: Response) => {
  await authService.sendEmailCode(req.body.email, "login");
  res.json({ success: true, message: "We've sent a 6-digit code to your email." });
});

// POST /api/v1/auth/email-login/verify
export const verifyEmailLogin = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginWithEmailCode(req.body);
  res.json({ success: true, data });
});

// POST /api/v1/auth/staff/email-code/send
export const sendStaffEmailCode = asyncHandler(async (req: Request, res: Response) => {
  await authService.sendStaffEmailCode(req.body.email);
  res.json({
    success: true,
    message: "If this email belongs to a staff account, we've sent it a 6-digit sign-in code.",
  });
});

// POST /api/v1/auth/staff/email-code/verify
export const verifyStaffEmailCode = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginStaffWithEmailCode(req.body);
  res.json({ success: true, data });
});

// POST /api/v1/auth/staff/otp/verify
export const verifyStaffOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginStaffWithOtp(req.body.idToken);
  res.json({ success: true, data });
});

// POST /api/v1/auth/pandit/email-code/send
export const sendPanditEmailCode = asyncHandler(async (req: Request, res: Response) => {
  await authService.sendPanditEmailCode(req.body.email);
  res.json({
    success: true,
    message: "If this email belongs to a Pandit partner, we've sent it a 6-digit sign-in code.",
  });
});

// POST /api/v1/auth/pandit/email-code/verify
export const verifyPanditEmailCode = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginPanditWithEmailCode(req.body);
  res.json({ success: true, data });
});

// POST /api/v1/auth/pandit/otp/verify
export const verifyPanditOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginPanditWithOtp(req.body.idToken);
  res.json({ success: true, data });
});

// POST /api/v1/auth/otp/verify
export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.loginWithOtp(req.body.idToken, req.body.referral);
  res.json({ success: true, data });
});

// POST /api/v1/auth/refresh
export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const data = await authService.refresh(req.body.refreshToken);
  res.json({ success: true, data });
});

// POST /api/v1/auth/logout
export const logout = asyncHandler(async (req: Request, res: Response) => {
  await authService.logout(req.user!.userId, req.user!.role);
  res.json({ success: true, message: "Logged out successfully" });
});

// GET /api/v1/auth/me
export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.getProfile(req.user!.userId, req.user!.role);
  res.json({ success: true, data: { user } });
});

// PATCH /api/v1/auth/me
export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.updateProfile(req.user!.userId, req.body, req.user!.role);
  res.json({ success: true, data: { user } });
});

// POST /api/v1/auth/me/email/code
export const sendMyEmailCode = asyncHandler(async (req: Request, res: Response) => {
  await authService.sendEmailChangeCode(req.user!.userId, req.body.email);
  res.json({ success: true, message: "We've sent a 6-digit code to that email." });
});

// POST /api/v1/auth/me/email/verify
export const verifyMyEmail = asyncHandler(async (req: Request, res: Response) => {
  const user = await authService.confirmEmailChange(req.user!.userId, req.body, req.user!.role);
  res.json({ success: true, message: "Your email is confirmed.", data: { user } });
});