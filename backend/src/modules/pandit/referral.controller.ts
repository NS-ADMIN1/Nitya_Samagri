// src/modules/pandit/referral.controller.ts
import { Request, Response } from "express";
import { asyncHandler } from "../../middlewares/async.middleware";
import * as referralService from "./referral.service";

// POST /api/v1/referrals/visit — public; called by the storefront's /r/<code> page
export const visit = asyncHandler(async (req: Request, res: Response) => {
  const data = await referralService.recordVisit(req.body, { ip: req.ip, userAgent: req.get("user-agent") });
  res.json({ success: true, data });
});
