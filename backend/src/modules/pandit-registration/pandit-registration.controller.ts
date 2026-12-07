// src/modules/pandit-registration/pandit-registration.controller.ts
import { asyncHandler } from "../../middlewares/async.middleware";
import * as registration from "./pandit-registration.service";

// POST /api/v1/pandit-applications/check — public; step 1 of the registration form
export const check = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await registration.checkNumber(req.body.idToken) });
});

// POST /api/v1/pandit-applications — public; the whole form (+ optional photo)
export const submit = asyncHandler(async (req, res) => {
  const data = await registration.submitApplication(req.body, req.file);
  res.status(201).json({ success: true, message: "Application received. Our team will call you.", data });
});
