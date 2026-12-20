// src/modules/pandit/pandit.routes.ts
//
// The Pandit Dashboard's API, mounted at /api/v1/pandit.
//
// Every route except the email confirmation link needs a signed-in Pandit:
// the token must carry the "pandit" role AND the account must still be an
// active Pandit in the database, so blocking a Pandit cuts them off on
// their very next request. Each handler only ever reads the signed-in
// Pandit's own data.
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { User } from "../../database/models/User";
import { authenticate } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import { AppError } from "../../utils/AppError";
import { hasRole } from "../../utils/roles";
import * as pandit from "./pandit.controller";
import {
  BankAccountSchema,
  ChartQuerySchema,
  CommissionExportQuerySchema,
  CommissionListQuerySchema,
  NotificationIdParamSchema,
  NotificationListQuerySchema,
  NotificationPrefsSchema,
  OrderExportQuerySchema,
  OrderListQuerySchema,
  OrderParamSchema,
  PayoutListQuerySchema,
  ProfileUpdateSchema,
  QrPdfQuerySchema,
  QrPngQuerySchema,
  ReferralListQuerySchema,
  UpiSchema,
  WithdrawSchema,
} from "./pandit.schema";
import { MAX_PHOTO_BYTES } from "./profile.service";

const router = Router();

// ── Guards ────────────────────────────────────────────────────────────

/** A signed-in Pandit whose account is still active (checked in the database on every request). */
async function activePandit(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) return next(new AppError("Authentication required", 401));
    if (req.user.role !== "pandit") return next(new AppError("This page is for Nitya Samagri Pandit partners.", 403));
    const user = await User.findById(req.user.userId).select("role roles status").lean();
    if (!user || !hasRole(user, "pandit") || user.status !== "active") {
      return next(new AppError("This Pandit account has been blocked. Please contact Nitya Samagri.", 403));
    }
    next();
  } catch (err) {
    next(err);
  }
}

/** Per-Pandit limit for work that takes real server time (images, PDFs, CSVs) or moves money. */
const perPandit = (max: number, minutes: number, message: string) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => `pandit:${req.user?.userId ?? req.ip}`,
    message: { success: false, message },
  });

const fileLimit = perPandit(60, 15, "Too many downloads. Please wait a few minutes and try again.");
const withdrawLimit = perPandit(5, 60, "Too many withdrawal requests. Please try again in an hour.");
const accountLimit = perPandit(10, 60, "Too many changes. Please try again in an hour.");

/** One photo, kept in memory (it goes straight to S3), up to 5 MB. */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }).single("photo");
function photoUpload(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (!err) return next();
    const code = (err as { code?: string }).code;
    if (code === "LIMIT_FILE_SIZE") return next(new AppError("Please choose a photo smaller than 5 MB.", 400));
    return next(new AppError("The photo could not be read. Please choose a JPG, PNG or WebP photo.", 400));
  });
}

// ── No sign-in: the link in the "confirm your email" message ──────────

router.get("/email/confirm", pandit.confirmEmail);

// ── Everything else: the signed-in Pandit ─────────────────────────────

router.use(authenticate, activePandit);

router.get("/me", pandit.getMe);
router.get("/dashboard", pandit.getDashboard);
router.get("/earnings/chart", validate(ChartQuerySchema, "query"), pandit.getEarningsChart);

router.get("/commissions/summary", pandit.getCommissionSummary);
router.get("/commissions/export", fileLimit, validate(CommissionExportQuerySchema, "query"), pandit.exportCommissions);
router.get("/commissions", validate(CommissionListQuerySchema, "query"), pandit.listCommissions);

router.get("/orders/export", fileLimit, validate(OrderExportQuerySchema, "query"), pandit.exportOrders);
router.get("/orders/:orderId", validate(OrderParamSchema, "params"), pandit.getOrder);
router.get("/orders", validate(OrderListQuerySchema, "query"), pandit.listOrders);

router.get("/referrals/summary", pandit.getReferralSummary);
router.get("/referrals", validate(ReferralListQuerySchema, "query"), pandit.listReferrals);

router.get("/earnings", pandit.getEarnings);
router.get("/payouts/statement", fileLimit, pandit.downloadStatement);
router.post("/payouts/withdraw", withdrawLimit, validate(WithdrawSchema), pandit.withdraw);
router.get("/payouts", validate(PayoutListQuerySchema, "query"), pandit.listPayouts);

router.get("/qr", pandit.getQr);
router.get("/qr/code.svg", pandit.getQrSvg);
router.get("/qr/card.png", fileLimit, validate(QrPngQuerySchema, "query"), pandit.getQrCardPng);
router.get("/qr/card.pdf", fileLimit, validate(QrPdfQuerySchema, "query"), pandit.getQrCardPdf);

router.get("/profile", pandit.getProfile);
router.patch("/profile", validate(ProfileUpdateSchema), pandit.updateProfile);
router.post("/profile/photo", accountLimit, photoUpload, pandit.uploadPhoto);
router.get("/payout-methods", pandit.listPayoutMethods);
router.post("/payout-methods/bank", accountLimit, validate(BankAccountSchema), pandit.addBankAccount);
router.post("/payout-methods/upi", accountLimit, validate(UpiSchema), pandit.addUpi);
router.post("/sessions/logout-others", pandit.logoutOtherDevices);

router.get("/notifications", validate(NotificationListQuerySchema, "query"), pandit.listNotifications);
router.post("/notifications/read-all", pandit.markAllNotificationsRead);
router.patch("/notifications/:id/read", validate(NotificationIdParamSchema, "params"), pandit.markNotificationRead);
router.get("/notification-preferences", pandit.getNotificationPreferences);
router.patch("/notification-preferences", validate(NotificationPrefsSchema), pandit.updateNotificationPreferences);

export default router;