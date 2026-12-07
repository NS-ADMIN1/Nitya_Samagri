// src/modules/pandit-registration/pandit-registration.routes.ts
//
// The public Pandit registration form, mounted at /api/v1/pandit-applications.
// No sign-in: the Firebase OTP token sent with each call proves the mobile
// number. Both routes have their own per-connection limits on top of the
// API-wide one.
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import { rateLimit } from "express-rate-limit";
import { validate } from "../../middlewares/validate.middleware";
import { AppError } from "../../utils/AppError";
import { MAX_PHOTO_BYTES } from "../pandit/profile.service";
import * as registration from "./pandit-registration.controller";
import { ApplicationCheckSchema, ApplicationSubmitSchema } from "./pandit-registration.schema";

const router = Router();

const perConnection = (max: number, minutes: number, message: string) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message },
  });

const checkLimit = perConnection(30, 15, "Too many tries. Please wait a few minutes and try again.");
const submitLimit = perConnection(5, 60, "Too many applications from this connection. Please try again in an hour.");

/**
 * The form arrives as multipart/form-data: an optional "photo" file (kept in
 * memory, it goes straight to S3) and a "data" field holding the answers as
 * JSON. A plain JSON body (no photo) is accepted too.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 2, fieldSize: 32 * 1024 },
}).single("photo");

function formWithPhoto(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (err) {
      const code = (err as { code?: string }).code;
      if (code === "LIMIT_FILE_SIZE") return next(new AppError("Please choose a photo smaller than 5 MB.", 400));
      if (code === "LIMIT_UNEXPECTED_FILE") return next(new AppError("Only one photo can be sent.", 400));
      return next(new AppError("The form could not be read. Please try again.", 400));
    }
    if (typeof req.body?.data === "string") {
      try {
        req.body = JSON.parse(req.body.data);
      } catch {
        return next(new AppError("The form could not be read. Please try again.", 400));
      }
    }
    next();
  });
}

router.post("/check", checkLimit, validate(ApplicationCheckSchema), registration.check);
router.post("/", submitLimit, formWithPhoto, validate(ApplicationSubmitSchema), registration.submit);

export default router;
