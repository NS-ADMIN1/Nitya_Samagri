// src/modules/pandit-registration/pandit-registration.rules.ts
//
// Where a mobile number stands for Pandit registration, and the error each
// state gives. Kept apart from the service so the sign-in code
// (modules/auth/auth.service.ts) can use it without importing the whole
// registration module.
//
// The `code` on each error tells the Pandit Dashboard which screen to show:
//   already_partner       → "This number is already a partner — sign in"
//   application_pending   → "Your application is under review"
//   application_declined  → "We could not approve your application" + the team's reason
//   number_in_use         → the number belongs to a customer or staff account
import { PanditApplication } from "../../database/models/PanditApplication";
import { PanditProfile } from "../../database/models/PanditProfile";
import { User } from "../../database/models/User";
import { AppError } from "../../utils/AppError";

export type NumberStatus =
  | { status: "new" }
  | { status: "partner" }
  | { status: "other_account" }
  | { status: "pending"; appliedAt: Date }
  | { status: "declined"; appliedAt: Date; reason?: string };

/** Only Indian mobile numbers can register, the same as everywhere else in the store. */
export const INDIAN_MOBILE_RE = /^\+91[6-9]\d{9}$/;

/** Where this mobile number stands. `phone` is +91XXXXXXXXXX. */
export async function numberStatus(phone: string): Promise<NumberStatus> {
  const user = await User.findOne({ phone }).select("role").lean();
  if (user) {
    if (user.role !== "pandit") return { status: "other_account" };
    if (await PanditProfile.exists({ userId: user._id, panditCode: { $exists: true } })) return { status: "partner" };
    // A Pandit made earlier from the Team page, without a partner profile yet:
    // the team's "Add Pandit" accepts this number, so registration does too.
  }

  const application = await PanditApplication.findOne({ phone }).select("status reason createdAt").lean();
  if (!application) return { status: "new" };
  if (application.status === "pending") return { status: "pending", appliedAt: application.createdAt };
  if (application.status === "declined") {
    return { status: "declined", appliedAt: application.createdAt, reason: application.reason };
  }
  // Approved, but the partner account is gone (removed by the team): treat as a partner.
  return { status: "partner" };
}

/** The error for a number that can't send a (new) application. */
export function numberStatusError(s: NumberStatus): AppError {
  switch (s.status) {
    case "partner":
      return new AppError("This mobile number is already a Nitya Samagri Pandit partner. Please sign in.", 409, undefined, "already_partner");
    case "pending":
      return new AppError(
        "You have already applied with this mobile number. Your application is under review.",
        409,
        undefined,
        "application_pending",
        { appliedAt: s.appliedAt.toISOString() }
      );
    case "declined":
      return new AppError(
        "We could not approve your application. Please contact Nitya Samagri.",
        409,
        undefined,
        "application_declined",
        { appliedAt: s.appliedAt.toISOString(), ...(s.reason ? { reason: s.reason } : {}) }
      );
    case "other_account":
      return new AppError(
        "This mobile number already has a Nitya Samagri customer or staff account, so it can't be used for a Pandit partner account. Please use another number or contact Nitya Samagri.",
        409,
        undefined,
        "number_in_use"
      );
    default:
      return new AppError("This mobile number can't be used to apply.", 409);
  }
}

/**
 * For Pandit sign-in: a number with no Pandit account may still have an
 * application. Returns the error to show (403, so the sign-in screen can say
 * "under review" or "not approved"), or null when there is no application.
 */
export async function applicationSignInError(phone: string): Promise<AppError | null> {
  const application = await PanditApplication.findOne({ phone }).select("status reason createdAt").lean();
  if (!application || application.status === "approved") return null;
  const error = numberStatusError(
    application.status === "pending"
      ? { status: "pending", appliedAt: application.createdAt }
      : { status: "declined", appliedAt: application.createdAt, reason: application.reason }
  );
  error.statusCode = 403;
  return error;
}
