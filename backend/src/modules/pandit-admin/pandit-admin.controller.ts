// src/modules/pandit-admin/pandit-admin.controller.ts
import { Request } from "express";
import { asyncHandler } from "../../middlewares/async.middleware";
import type { ProgramRules } from "../pandit/program.service";
import type { ApplicationListQuery, PanditListQuery, PayoutAdminListQuery } from "./pandit-admin.schema";
import * as admin from "./pandit-admin.service";
import * as applications from "./applications.service";

const actor = (req: Request) => req.user!.userId;
/** The query after validate(…, "query") has checked it and filled in defaults. */
const checked = <T>(req: Request) => req.query as unknown as T;

// ── Pandits ───────────────────────────────────────────────────────────

export const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.listPandits(checked<PanditListQuery>(req)) });
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, message: "Pandit partner added.", data: await admin.createPandit(req.body, actor(req)) });
});

export const getOne = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.getPandit(req.params.id) });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.updatePandit(req.params.id, req.body) });
});

export const setStatus = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.setStatus(req.params.id, req.body) });
});

export const setRate = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.setRate(req.params.id, req.body.rate, actor(req)) });
});

export const setPan = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.setPan(req.params.id, req.body.pan) });
});

export const rejectPan = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.rejectPan(req.params.id, req.body.reason) });
});

export const reviewPhoto = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.reviewPhoto(req.params.id, req.body.approve, req.body.reason) });
});

export const confirmEmail = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.confirmPendingEmail(req.params.id) });
});

// ── Checks queue and payout accounts ──────────────────────────────────

export const verifications = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await admin.listVerifications() });
});

export const revealMethod = asyncHandler(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, data: await admin.revealPayoutMethod(req.params.methodId, actor(req)) });
});

export const verifyMethod = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.verifyPayoutMethod(req.params.methodId, req.body.approve, req.body.reason, actor(req)) });
});

// ── Payouts ───────────────────────────────────────────────────────────

export const listPayouts = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.listAllPayouts(checked<PayoutAdminListQuery>(req)) });
});

export const getPayout = asyncHandler(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, data: await admin.getPayoutForSending(req.params.payoutId, actor(req)) });
});

export const payoutSent = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Payout marked as sent.", data: await admin.payoutSent(req.params.payoutId, req.body.utr, actor(req)) });
});

export const payoutRejected = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Payout rejected.", data: await admin.payoutRejected(req.params.payoutId, req.body.reason, actor(req)) });
});

export const runPayouts = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.runPayoutsNow(actor(req)) });
});

// ── Programme rules and announcements ─────────────────────────────────

export const getProgram = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await admin.getProgramRules() });
});

export const updateProgram = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.updateProgramRules(req.body as Partial<ProgramRules>, actor(req)) });
});

export const announce = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await admin.announce(req.body, actor(req)) });
});

// ── Registration applications ─────────────────────────────────────────

export const listApplications = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await applications.listApplications(checked<ApplicationListQuery>(req)) });
});

export const getApplication = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await applications.getApplication(req.params.applicationId) });
});

export const approveApplication = asyncHandler(async (req, res) => {
  const data = await applications.approveApplication(req.params.applicationId, req.body.rate, actor(req));
  res.json({ success: true, message: `Approved. Pandit ID ${data.pandit.panditCode} is ready.`, data });
});

export const declineApplication = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    message: "Application declined.",
    data: await applications.declineApplication(req.params.applicationId, req.body.reason, actor(req)),
  });
});