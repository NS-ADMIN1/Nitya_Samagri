// src/modules/pandit-registration/pandit-registration.service.ts
//
// The public Pandit registration form (panditjins.in/register).
//
//   1. The Pandit proves their mobile number with a Firebase OTP in the
//      browser; POST /pandit-applications/check says whether that number can
//      apply (new) or is already a partner / already applied / declined.
//   2. POST /pandit-applications sends the form with the same OTP token. The
//      token is checked again here, so the number on the application is
//      always one its owner proved.
//
// An application is not an account: nobody can sign in with it. The team
// approves or declines it in the admin panel (modules/pandit-admin/
// applications.service.ts); approving creates the Pandit account.
import { User } from "../../database/models/User";
import { PanditApplication } from "../../database/models/PanditApplication";
import { verifyOtpToken } from "../../config/firebase";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import { storePanditPhoto } from "../pandit/profile.service";
import { INDIAN_MOBILE_RE, numberStatus, numberStatusError } from "./pandit-registration.rules";
import type { ApplicationSubmitInput } from "./pandit-registration.schema";

/** "+91 98765 43210" → "+91 ••••• •3210", for logs. */
const maskPhone = (phone: string) => `${phone.slice(0, 3)} ••••• •${phone.slice(-4)}`;

/** The mobile number proven by this OTP token; only Indian numbers. */
async function provenPhone(idToken: string) {
  const { phone, firebaseUid } = await verifyOtpToken(idToken);
  if (!INDIAN_MOBILE_RE.test(phone)) {
    throw new AppError("Please use an Indian mobile number (+91).", 400, [{ field: "phone", message: "Please use an Indian mobile number (+91)." }]);
  }
  return { phone, firebaseUid };
}

/**
 * POST /pandit-applications/check — after step 1. Only the owner of the
 * number gets an answer (the OTP token proves it), so this can't be used to
 * find out who is a partner.
 */
export async function checkNumber(idToken: string) {
  const { phone } = await provenPhone(idToken);
  const s = await numberStatus(phone);
  return {
    phone,
    status: s.status,
    ...(s.status === "pending" || s.status === "declined" ? { appliedAt: s.appliedAt } : {}),
    ...(s.status === "declined" && s.reason ? { reason: s.reason } : {}),
  };
}

/** POST /pandit-applications — the whole form, plus an optional photo. */
export async function submitApplication(input: ApplicationSubmitInput, photo?: { buffer: Buffer; size: number }) {
  const { phone, firebaseUid } = await provenPhone(input.idToken);

  const current = await numberStatus(phone);
  if (current.status !== "new") throw numberStatusError(current);

  // An email that already belongs to THIS number's own account is fine; only
  // an email used by someone else's account is refused.
  const emailOwner = input.email ? await User.findOne({ email: input.email }).select("phone").lean() : null;
  if (emailOwner && emailOwner.phone !== phone) {
    const message = "This email address is already used by another Nitya Samagri account. Use a different one, or leave it empty.";
    throw new AppError(message, 409, [{ field: "email", message }]);
  }

  // The photo goes up last among the checks, so a refused form never leaves one behind.
  const photoUrl = photo?.buffer?.length ? await storePanditPhoto(photo) : undefined;

  let application;
  try {
    application = await PanditApplication.create({
      phone,
      firebaseUid,
      name: input.name,
      email: input.email,
      experienceYears: input.experienceYears,
      languages: input.languages,
      specializations: input.specializations,
      bio: input.bio,
      photoUrl,
      city: input.city,
      state: input.state,
      pin: input.pin,
      address: input.address,
      status: "pending",
      termsAcceptedAt: new Date(),
    });
  } catch (err) {
    // Sent twice at the same moment (double tap): the first one won.
    if ((err as { code?: number })?.code === 11000) throw numberStatusError(await numberStatus(phone));
    throw err;
  }

  logger.info(`New Pandit application from ${maskPhone(phone)} (${application.city})`);

  return {
    status: application.status,
    name: application.name,
    phone: application.phone,
    appliedAt: application.createdAt,
  };
}