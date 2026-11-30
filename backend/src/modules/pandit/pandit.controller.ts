// src/modules/pandit/pandit.controller.ts
//
// The Pandit Dashboard's API (/api/v1/pandit/*). Every handler works on the
// signed-in Pandit only — req.user.userId — never on an id from the request.
import { Request, Response } from "express";
import { env } from "../../config/env";
import { asyncHandler } from "../../middlewares/async.middleware";
import * as commissions from "./commission.service";
import * as customers from "./customers.service";
import * as dashboard from "./dashboard.service";
import * as notifications from "./notification.service";
import * as orders from "./orders.service";
import { ChartPeriod } from "./pandit.rules";
import { CardStyle } from "./pandit.templates";
import * as payouts from "./payout.service";
import * as profile from "./profile.service";
import * as qr from "./qr.service";

const me = (req: Request) => req.user!.userId;

/** The query after validate(…, "query") has checked it and filled in defaults. */
const checked = <T>(req: Request) => req.query as unknown as T;

/** Send a generated file as a download that is never cached. */
function sendFile(res: Response, body: Buffer | string, type: string, filename: string) {
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(body);
}

// ── Email confirmation link (no sign-in) ──────────────────────────────

// GET /api/v1/pandit/email/confirm?token= — opened from the email; lands back on the dashboard
export const confirmEmail = asyncHandler(async (req: Request, res: Response) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const result = token ? await profile.confirmEmailChange(token) : "expired";
  res.redirect(302, `${env.PANDIT_APP_URL.replace(/\/+$/, "")}/profile?email=${result}`);
});

// ── Signed-in Pandit and dashboard ────────────────────────────────────

export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await profile.getMe(me(req)) });
});

export const getDashboard = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await dashboard.getDashboard(me(req)) });
});

export const getEarningsChart = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await dashboard.getEarningsChart(me(req), checked<{ period: ChartPeriod }>(req).period) });
});

// ── Commissions ───────────────────────────────────────────────────────

export const getCommissionSummary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await commissions.getCommissionSummary(me(req)) });
});

export const listCommissions = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await commissions.listCommissions(me(req), checked<commissions.CommissionListQuery>(req)) });
});

export const exportCommissions = asyncHandler(async (req, res) => {
  sendFile(res, await commissions.exportCommissionsCsv(me(req), checked<Omit<commissions.CommissionListQuery, "page" | "limit">>(req)), "text/csv; charset=utf-8", "commissions.csv");
});

// ── Orders ────────────────────────────────────────────────────────────

export const listOrders = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await orders.listOrders(me(req), checked<orders.OrderListQuery>(req)) });
});

export const exportOrders = asyncHandler(async (req, res) => {
  sendFile(res, await orders.exportOrdersCsv(me(req), checked<Omit<orders.OrderListQuery, "page" | "limit">>(req)), "text/csv; charset=utf-8", "orders.csv");
});

export const getOrder = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await orders.getOrder(me(req), req.params.orderId) });
});

// ── Referrals ─────────────────────────────────────────────────────────

export const getReferralSummary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await customers.getReferralSummary(me(req)) });
});

export const listReferrals = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await customers.listReferrals(me(req), checked<customers.ReferralListQuery>(req)) });
});

// ── Earnings and payouts ──────────────────────────────────────────────

export const getEarnings = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await payouts.getEarnings(me(req)) });
});

export const listPayouts = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await payouts.listPayouts(me(req), checked<payouts.PayoutListQuery>(req)) });
});

export const withdraw = asyncHandler(async (req, res) => {
  const data = await payouts.requestWithdrawal(me(req), req.body);
  res.status(201).json({ success: true, message: "Withdrawal requested.", data });
});

export const downloadStatement = asyncHandler(async (req, res) => {
  sendFile(res, await qr.statementPdf(me(req)), "application/pdf", "payout-statement.pdf");
});

// ── QR code ───────────────────────────────────────────────────────────

export const getQr = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await qr.getQrInfo(me(req)) });
});

export const getQrSvg = asyncHandler(async (req, res) => {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(await qr.qrCodeSvg(me(req)));
});

export const getQrCardPng = asyncHandler(async (req, res) => {
  sendFile(res, await qr.cardPng(me(req), checked<{ style: CardStyle; showId: boolean }>(req)), "image/png", "qr-card.png");
});

export const getQrCardPdf = asyncHandler(async (req, res) => {
  sendFile(res, await qr.cardPdf(me(req), checked<{ style: CardStyle; size: qr.PrintSize; showId: boolean }>(req)), "application/pdf", "qr-card.pdf");
});

// ── Profile, payout accounts, sessions ────────────────────────────────

export const getProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await profile.getProfile(me(req)) });
});

export const updateProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await profile.updateProfile(me(req), req.body) });
});

export const uploadPhoto = asyncHandler(async (req, res) => {
  const data = await profile.uploadPhoto(me(req), req.file);
  res.json({ success: true, message: "Photo received. It shows once Nitya Samagri has checked it.", data });
});

export const listPayoutMethods = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await profile.listPayoutMethods(me(req)) });
});

export const addBankAccount = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await profile.addBankAccount(me(req), req.body) });
});

export const addUpi = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await profile.addUpi(me(req), req.body.upiId) });
});

// Returns fresh tokens for this device; the dashboard must save them.
export const logoutOtherDevices = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Signed out of every other device.", data: await profile.signOutOtherDevices(me(req)) });
});

// ── Notifications ─────────────────────────────────────────────────────

export const listNotifications = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await notifications.listNotifications(me(req), checked<notifications.NotificationQuery>(req)) });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  await notifications.markRead(me(req), req.params.id);
  res.json({ success: true });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await notifications.markAllRead(me(req));
  res.json({ success: true });
});

export const getNotificationPreferences = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await notifications.getPreferences(me(req)) });
});

export const updateNotificationPreferences = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await notifications.updatePreferences(me(req), req.body.preferences) });
});
