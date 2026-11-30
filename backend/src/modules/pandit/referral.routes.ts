// src/modules/pandit/referral.routes.ts
//
// Public referral routes for the storefront (no sign-in). Mounted at /referrals.
// Repeat QR scans are not counted twice (see referral.service.ts), and the
// API-wide rate limit applies.
import { Router } from "express";
import { validate } from "../../middlewares/validate.middleware";
import * as referralController from "./referral.controller";
import { ReferralVisitSchema } from "./referral.schema";

const router = Router();

router.post("/visit", validate(ReferralVisitSchema), referralController.visit);

export default router;
