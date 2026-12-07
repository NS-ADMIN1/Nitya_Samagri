// src/modules/pandit-admin/pandit-admin.routes.ts
//
// The Super Admin's Pandit partner API, mounted at /api/v1/admin/pandits.
// Staff only, by permission (config/permissions.ts; Super Admin has both):
//   partners.manage — Pandits, registration applications, rates, PAN, photos,
//                     emails, announcements
//   payouts.manage  — bank / UPI checks, full account details, payouts,
//                     programme money rules
import { Router } from "express";
import { authenticate } from "../../middlewares/auth.middleware";
import { requirePermission } from "../../middlewares/rbac.middleware";
import { validate } from "../../middlewares/validate.middleware";
import * as admin from "./pandit-admin.controller";
import {
  AnnouncementSchema,
  ApplicationApproveSchema,
  ApplicationIdParamSchema,
  ApplicationListQuerySchema,
  MethodIdParamSchema,
  PanditCreateSchema,
  PanditIdParamSchema,
  PanditListQuerySchema,
  PanditStatusSchema,
  PanditUpdateSchema,
  PanSchema,
  PayoutAdminListQuerySchema,
  PayoutIdParamSchema,
  PayoutSentSchema,
  ProgramUpdateSchema,
  RateSchema,
  ReasonSchema,
  ReviewSchema,
} from "./pandit-admin.schema";

const router = Router();

const partners = requirePermission("partners.manage");
const payouts = requirePermission("payouts.manage");
const either = requirePermission("partners.manage", "payouts.manage");
const pandit = validate(PanditIdParamSchema, "params");
const payout = validate(PayoutIdParamSchema, "params");
const method = validate(MethodIdParamSchema, "params");
const application = validate(ApplicationIdParamSchema, "params");

router.use(authenticate);

// Fixed paths first, so they are never read as a Pandit id.
router.get("/verifications", either, admin.verifications);
router.get("/payout-methods/:methodId", payouts, method, admin.revealMethod);
router.post("/payout-methods/:methodId/review", payouts, method, validate(ReviewSchema), admin.verifyMethod);

router.get("/payouts", payouts, validate(PayoutAdminListQuerySchema, "query"), admin.listPayouts);
router.post("/payouts/run", payouts, admin.runPayouts);
router.get("/payouts/:payoutId", payouts, payout, admin.getPayout);
router.post("/payouts/:payoutId/sent", payouts, payout, validate(PayoutSentSchema), admin.payoutSent);
router.post("/payouts/:payoutId/reject", payouts, payout, validate(ReasonSchema), admin.payoutRejected);

router.get("/program", either, admin.getProgram);
router.patch("/program", payouts, validate(ProgramUpdateSchema), admin.updateProgram);

router.post("/announcements", partners, validate(AnnouncementSchema), admin.announce);

// Registration applications (sent from panditji.nityasamagri.in/register)
router.get("/applications", partners, validate(ApplicationListQuerySchema, "query"), admin.listApplications);
router.get("/applications/:applicationId", partners, application, admin.getApplication);
router.post("/applications/:applicationId/approve", partners, application, validate(ApplicationApproveSchema), admin.approveApplication);
router.post("/applications/:applicationId/decline", partners, application, validate(ReasonSchema), admin.declineApplication);

// Pandits
router.get("/", either, validate(PanditListQuerySchema, "query"), admin.list);
router.post("/", partners, validate(PanditCreateSchema), admin.create);
router.get("/:id", either, pandit, admin.getOne);
router.patch("/:id", partners, pandit, validate(PanditUpdateSchema), admin.update);
router.patch("/:id/status", partners, pandit, validate(PanditStatusSchema), admin.setStatus);
router.patch("/:id/rate", partners, pandit, validate(RateSchema), admin.setRate);
router.post("/:id/pan", partners, pandit, validate(PanSchema), admin.setPan);
router.post("/:id/pan/reject", partners, pandit, validate(ReasonSchema), admin.rejectPan);
router.post("/:id/photo/review", partners, pandit, validate(ReviewSchema), admin.reviewPhoto);
router.post("/:id/email/confirm", partners, pandit, admin.confirmEmail);

export default router;