// src/modules/pandit-admin/applications.service.ts
//
// The team's side of Pandit registration: applications sent from
// panditji.nityasamagri.in/register (modules/pandit-registration).
//
//   • List and open applications (pending / approved / declined).
//   • Approve: creates the Pandit account with createPandit() — the same code
//     as "Add Pandit" — so the Pandit ID, commission rate, QR code and the
//     welcome notification work exactly as for a Pandit the team adds.
//     Then, because the applicant typed these themselves:
//       – the photo waits for the usual photo check (it is not shown yet);
//       – the email gets a "confirm your email" link and is only used once
//         it is opened (createPandit would otherwise mark it verified).
//   • Decline: needs a reason, which the applicant sees when they try to sign in.
//
// Approving claims the application first, so two people (or a double click)
// can't create two accounts; if creating the account fails, it goes back to pending.
import { Types } from "mongoose";
import { IPanditApplication, PanditApplication } from "../../database/models/PanditApplication";
import { PanditProfile } from "../../database/models/PanditProfile";
import { User } from "../../database/models/User";
import { AppError } from "../../utils/AppError";
import { escapeRegex } from "../../utils/escapeRegex";
import { logger } from "../../utils/logger";
import { startEmailConfirmation } from "../pandit/profile.service";
import { createPandit } from "./pandit-admin.service";
import type { ApplicationListQuery } from "./pandit-admin.schema";

const oid = (id: string) => new Types.ObjectId(id);

type ApplicationDoc = Pick<
  IPanditApplication,
  | "phone" | "name" | "email" | "experienceYears" | "languages" | "specializations" | "bio" | "photoUrl"
  | "city" | "state" | "pin" | "address" | "status" | "reason" | "reviewedAt" | "panditUserId" | "createdAt"
> & { _id: unknown; reviewedBy?: unknown };

function toView(a: ApplicationDoc, extra: { reviewedBy?: string; panditCode?: string } = {}) {
  return {
    id: String(a._id),
    status: a.status,
    name: a.name,
    phone: a.phone,
    email: a.email,
    experienceYears: a.experienceYears,
    languages: a.languages ?? [],
    specializations: a.specializations ?? [],
    bio: a.bio,
    photoUrl: a.photoUrl,
    city: a.city,
    state: a.state,
    pin: a.pin,
    address: a.address,
    reason: a.reason,
    reviewedAt: a.reviewedAt,
    reviewedBy: extra.reviewedBy,
    /** The Pandit account made on approval (admin Pandit page id) and its Pandit ID, e.g. "NSP-1043". */
    panditId: a.panditUserId ? String(a.panditUserId) : undefined,
    panditCode: extra.panditCode,
    appliedAt: a.createdAt,
  };
}

/** Pandit IDs ("NSP-1043") of the accounts made from approved applications. */
async function panditCodes(userIds: unknown[]): Promise<Map<string, string>> {
  const ids = userIds.filter(Boolean).map((id) => String(id));
  if (!ids.length) return new Map();
  const profiles = await PanditProfile.find({ userId: { $in: ids.map(oid) } }).select("userId panditCode").lean();
  return new Map(profiles.filter((p) => p.panditCode).map((p) => [String(p.userId), p.panditCode as string]));
}

async function load(applicationId: string) {
  if (!Types.ObjectId.isValid(applicationId)) throw new AppError("Application not found", 404);
  const application = await PanditApplication.findById(applicationId);
  if (!application) throw new AppError("Application not found", 404);
  return application;
}

/** GET /admin/pandits/applications */
export async function listApplications(q: ApplicationListQuery) {
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.q?.trim()) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    filter.$or = [{ name: re }, { phone: re }, { city: re }, { email: re }];
  }

  const [items, total, counts] = await Promise.all([
    PanditApplication.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    PanditApplication.countDocuments(filter),
    PanditApplication.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);

  const byStatus: Record<string, number> = { all: 0, pending: 0, approved: 0, declined: 0 };
  for (const row of counts as { _id: string; n: number }[]) {
    byStatus[row._id] = row.n;
    byStatus.all += row.n;
  }

  const codes = await panditCodes(items.map((a) => a.panditUserId));
  return {
    applications: items.map((a) => toView(a, { panditCode: a.panditUserId ? codes.get(String(a.panditUserId)) : undefined })),
    pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
    counts: byStatus,
  };
}

/** GET /admin/pandits/applications/:applicationId */
export async function getApplication(applicationId: string) {
  const application = await load(applicationId);
  const [reviewer, codes] = await Promise.all([
    application.reviewedBy ? User.findById(application.reviewedBy).select("name").lean() : null,
    panditCodes([application.panditUserId]),
  ]);
  return toView(application, {
    reviewedBy: reviewer?.name,
    panditCode: application.panditUserId ? codes.get(String(application.panditUserId)) : undefined,
  });
}

/** POST /admin/pandits/applications/:applicationId/approve */
export async function approveApplication(applicationId: string, rate: number | undefined, actorId: string) {
  const application = await load(applicationId);
  if (application.status !== "pending") {
    throw new AppError(
      application.status === "approved" ? "This application is already approved." : "This application was declined.",
      409
    );
  }

  // Claim it, so a second approval at the same moment stops here.
  const claimed = await PanditApplication.findOneAndUpdate(
    { _id: application._id, status: "pending" },
    { $set: { status: "approved", reviewedBy: oid(actorId), reviewedAt: new Date() } },
    { new: true }
  );
  if (!claimed) throw new AppError("Someone has just reviewed this application. Please reload it.", 409);

  let created: Awaited<ReturnType<typeof createPandit>>;
  try {
    created = await createPandit(
      {
        name: claimed.name,
        phone: claimed.phone,
        city: claimed.city,
        state: claimed.state,
        address: claimed.address,
        pin: claimed.pin,
        experienceYears: claimed.experienceYears,
        languages: claimed.languages,
        specializations: claimed.specializations,
        commissionRate: rate,
        status: "active",
        // email left out on purpose: it is confirmed by link below.
      },
      actorId
    );
  } catch (err) {
    // Put it back, so the team can fix the cause (e.g. the number now has
    // another account) and try again.
    await PanditApplication.updateOne(
      { _id: claimed._id },
      { $set: { status: "pending" }, $unset: { reviewedBy: 1, reviewedAt: 1 } }
    );
    throw err;
  }

  const userId = created.pandit.id;

  // The applicant proved this number with an OTP when they applied.
  await User.updateOne(
    { _id: oid(userId) },
    { $set: { isVerified: true, ...(claimed.firebaseUid ? { firebaseUid: claimed.firebaseUid } : {}) } }
  );

  // About-you text, and the photo — which waits for the usual photo check.
  const profileUpdate: Record<string, unknown> = {};
  if (claimed.bio) profileUpdate.bio = claimed.bio;
  if (claimed.photoUrl) {
    profileUpdate.pendingPhotoUrl = claimed.photoUrl;
    profileUpdate.photoStatus = "pending";
  }
  if (Object.keys(profileUpdate).length) await PanditProfile.updateOne({ userId: oid(userId) }, { $set: profileUpdate });

  claimed.panditUserId = oid(userId);
  await claimed.save();

  // Anything that went wrong after the account was made is reported, not thrown:
  // the Pandit exists now, and the team can finish it from the Pandit's page.
  const warnings: string[] = [];
  if (claimed.email) {
    try {
      await startEmailConfirmation(userId, claimed.email);
    } catch (err) {
      const why = err instanceof Error ? err.message : "it could not be sent";
      warnings.push(`The email ${claimed.email} was not added: ${why}`);
      logger.warn(`Approved Pandit application ${applicationId}: email confirmation not sent — ${why}`);
    }
  }

  logger.info(`Pandit application ${applicationId} approved by ${actorId} as ${created.pandit.panditCode}`);
  return { application: toView(claimed, { panditCode: created.pandit.panditCode }), pandit: created.pandit, warnings };
}

/** POST /admin/pandits/applications/:applicationId/decline — the reason is shown to the applicant. */
export async function declineApplication(applicationId: string, reason: string, actorId: string) {
  const application = await load(applicationId);
  if (application.status !== "pending") {
    throw new AppError(
      application.status === "approved" ? "This application is already approved." : "This application is already declined.",
      409
    );
  }

  const declined = await PanditApplication.findOneAndUpdate(
    { _id: application._id, status: "pending" },
    { $set: { status: "declined", reason: reason.trim(), reviewedBy: oid(actorId), reviewedAt: new Date() } },
    { new: true }
  );
  if (!declined) throw new AppError("Someone has just reviewed this application. Please reload it.", 409);

  logger.info(`Pandit application ${applicationId} declined by ${actorId}`);
  return toView(declined);
}
