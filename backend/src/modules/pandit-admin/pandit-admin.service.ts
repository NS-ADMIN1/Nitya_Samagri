// src/modules/pandit-admin/pandit-admin.service.ts
//
// What the Nitya Samagri team does for the Pandit partner programme, for the
// Super Admin pages in apps/admin:
//   • Pandits: add one (gives the Pandit ID), edit, activate / pause / block,
//     set the commission rate (new orders only), enter PAN, approve photos,
//     confirm a new email address.
//   • Checks queue: new bank accounts / UPI IDs, photos and emails waiting.
//   • Payouts: list, see where to send the money, mark sent (bank reference)
//     or rejected, run the monthly payouts now.
//   • Programme rules and announcements to every Pandit.
//
// Full bank account numbers are only shown to staff with payouts.manage, one
// account at a time, and every look is written to the log.
import { Types } from "mongoose";
import { Counter } from "../../database/models/Counter";
import { PanditProfile } from "../../database/models/PanditProfile";
import { Payout } from "../../database/models/Payout";
import { PayoutMethod } from "../../database/models/PayoutMethod";
import { User } from "../../database/models/User";
import { AppError } from "../../utils/AppError";
import { decryptSecret, encryptSecret } from "../../utils/crypto";
import { escapeRegex } from "../../utils/escapeRegex";
import { logger } from "../../utils/logger";
import { revokeSessions } from "../auth/auth.service";
import { maskEmail } from "../auth/auth.rules";
import { hasRole, roleFilter, withRoles } from "../../utils/roles";
import { balancesFor } from "../pandit/ledger.service";
import { notifyPandit, notifyPandits } from "../pandit/notification.service";
import { formatPanditCode, maskUpi, PAN_RE, payoutMethodLabel } from "../pandit/pandit.rules";
import { markPayoutProcessed, rejectPayout, runMonthlyPayouts, toPayoutView } from "../pandit/payout.service";
import { getProgram, ProgramRules, updateProgram } from "../pandit/program.service";
import type {
  AnnouncementInput,
  PanditCreateInput,
  PanditListQuery,
  PanditStatusInput,
  PanditUpdateInput,
  PayoutAdminListQuery,
} from "./pandit-admin.schema";

type PartnerStatus = "pending_approval" | "active" | "inactive";

const oid = (id: string) => new Types.ObjectId(id);
const isDuplicateKey = (err: unknown) => (err as { code?: number })?.code === 11000;

async function loadPandit(userId: string) {
  if (!Types.ObjectId.isValid(userId)) throw new AppError("Pandit not found", 404);
  const [user, profile] = await Promise.all([User.findById(userId), PanditProfile.findOne({ userId })]);
  if (!user || !hasRole(user, "pandit") || !profile?.panditCode) throw new AppError("Pandit not found", 404);
  return { user, profile };
}

// ── Pandits ───────────────────────────────────────────────────────────

/** The next Pandit ID: NSP-1001, NSP-1002, … */
async function nextPanditCode(): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const counter = await Counter.findOneAndUpdate({ key: "pandit-code" }, { $inc: { seq: 1 } }, { upsert: true, new: true }).lean();
      if (counter) return formatPanditCode(counter.seq);
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  }
  throw new AppError("Could not create a Pandit ID. Please try again.", 500);
}

/** Things waiting for the team, per Pandit. */
async function waitingChecks(panditIds: Types.ObjectId[]) {
  const rows = (await PayoutMethod.aggregate([
    { $match: { panditId: { $in: panditIds }, status: "pending", retiredAt: { $exists: false } } },
    { $group: { _id: "$panditId", n: { $sum: 1 } } },
  ])) as { _id: Types.ObjectId; n: number }[];
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

export async function listPandits(q: PanditListQuery) {
  const filter: Record<string, unknown> = { panditCode: { $exists: true } };
  if (q.status) filter.partnerStatus = q.status;
  if (q.q?.trim()) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    const users = await User.find({ $and: [roleFilter("pandit"), { $or: [{ name: re }, { phone: re }, { email: re }] }] })
      .select("_id")
      .lean();
    filter.$or = [{ userId: { $in: users.map((u) => u._id) } }, { panditCode: re }];
  }

  const [profiles, total, counts] = await Promise.all([
    PanditProfile.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    PanditProfile.countDocuments(filter),
    PanditProfile.aggregate([{ $match: { panditCode: { $exists: true } } }, { $group: { _id: "$partnerStatus", n: { $sum: 1 } } }]),
  ]);

  const ids = profiles.map((p) => p.userId as Types.ObjectId);
  const [users, waiting] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name phone email status lastLoginAt").lean(),
    waitingChecks(ids),
  ]);
  const userById = new Map(users.map((u) => [String(u._id), u]));

  const pandits = await Promise.all(
    profiles.map(async (p) => {
      const u = userById.get(String(p.userId));
      const [money, customers] = await Promise.all([
        balancesFor(p.userId as Types.ObjectId),
        User.countDocuments({ referredBy: p.userId }),
      ]);
      return {
        id: String(p.userId),
        name: u?.name ?? "",
        phone: u?.phone ?? "",
        email: u?.email,
        panditCode: p.panditCode,
        city: p.city,
        status: p.partnerStatus,
        accountStatus: u?.status ?? "active",
        commissionRate: p.commissionRate,
        customers,
        available: money.available,
        pending: money.pending,
        waitingChecks:
          (waiting.get(String(p.userId)) ?? 0) + (p.photoStatus === "pending" ? 1 : 0) + (p.pendingEmail ? 1 : 0),
        lastLoginAt: u?.lastLoginAt,
        createdAt: p.createdAt,
      };
    })
  );

  const byStatus: Record<string, number> = { all: 0, active: 0, pending_approval: 0, inactive: 0 };
  for (const row of counts as { _id: string; n: number }[]) {
    byStatus[row._id] = row.n;
    byStatus.all += row.n;
  }

  return { pandits, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) }, counts: byStatus };
}

/**
 * Add a Pandit partner. A mobile number that already belongs to a customer or
 * staff account is fine: the same person simply gains the Pandit role, and
 * keeps their one login. A Pandit made earlier from the Team page gets their
 * partner profile here. The Pandit signs in at the Pandit Dashboard with an
 * OTP to this mobile number.
 */
export async function createPandit(input: PanditCreateInput, actorId: string) {
  const program = await getProgram();
  const email = input.email?.toLowerCase() || undefined;

  let user = await User.findOne({ phone: input.phone });
  if (user && user.status === "blocked") {
    throw new AppError("The account with this mobile number is blocked, so it can't be made a Pandit partner.", 409);
  }
  if (user && (await PanditProfile.exists({ userId: user._id, panditCode: { $exists: true } }))) {
    throw new AppError("This mobile number is already a Pandit partner.", 409);
  }
  if (email && (await User.exists({ email, ...(user ? { _id: { $ne: user._id } } : {}) }))) {
    throw new AppError("This email address is already used by another account.", 409);
  }
  // An existing account keeps its own email: it is also their login on the
  // other portals, so it is never swapped for the one typed here.
  if (user?.email && email && user.email !== email) {
    throw new AppError(
      `This mobile number already has an account with the email ${maskEmail(user.email)}. Leave the email empty or use that one.`,
      409
    );
  }

  if (!user) {
    user = await User.create({
      name: input.name,
      phone: input.phone,
      email,
      emailVerified: Boolean(email), // entered by the team
      role: "pandit",
      roles: ["customer", "pandit"],
      permissions: [],
      isVerified: false, // proven by the Pandit's first OTP sign-in
      status: "active",
      invitedBy: oid(actorId),
    });
  } else {
    // A customer's or staff member's own name is kept; only a placeholder is replaced.
    if (hasRole(user, "pandit") || !user.name || user.name === "New User") user.name = input.name;
    if (email && !user.email) {
      user.email = email;
      user.emailVerified = true;
    }
    user.roles = withRoles(user, ["pandit"]) as typeof user.roles;
    await user.save();
  }

  const now = new Date();
  const rate = input.commissionRate ?? program.defaultRate;
  const status: PartnerStatus = input.status ?? "active";
  const panditCode = await nextPanditCode();

  await PanditProfile.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        panditCode,
        partnerStatus: status,
        ...(status === "active" ? { partnerSince: now } : {}),
        commissionRate: rate,
        rateSince: now,
        rateHistory: [{ rate, from: now, setBy: oid(actorId) }],
        qrIssuedAt: now,
        city: input.city,
        state: input.state || undefined,
        address: input.address || undefined,
        pin: input.pin || undefined,
        languages: input.languages ?? [],
        specializations: input.specializations ?? [],
        experienceYears: input.experienceYears ?? undefined,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  );

  notifyPandit(user._id as Types.ObjectId, {
    type: "account",
    title: "Welcome to Nitya Samagri",
    body: `Your Pandit ID is ${panditCode} and your commission rate is ${rate}%. Share your QR code or link: every order from customers who join through it earns you commission.`,
    action: { label: "See my QR code", href: "/qr-code" },
  });
  logger.info(`Pandit ${panditCode} added by ${actorId}`);
  return getPandit(String(user._id));
}

export async function getPandit(userId: string) {
  const { user, profile } = await loadPandit(userId);
  const panditId = user._id as Types.ObjectId;
  const [money, customers, methods] = await Promise.all([
    balancesFor(panditId),
    User.countDocuments({ referredBy: panditId }),
    PayoutMethod.find({ panditId }).sort({ createdAt: -1 }).lean(),
  ]);

  return {
    pandit: {
      id: String(user._id),
      name: user.name,
      phone: user.phone,
      phoneVerified: user.isVerified,
      email: user.email,
      emailVerified: user.emailVerified,
      pendingEmail: profile.pendingEmail,
      accountStatus: user.status,
      lastLoginAt: user.lastLoginAt,
      panditCode: profile.panditCode,
      status: profile.partnerStatus,
      partnerSince: profile.partnerSince,
      commissionRate: profile.commissionRate,
      rateSince: profile.rateSince,
      rateHistory: profile.rateHistory,
      city: profile.city,
      state: profile.state,
      address: profile.address,
      pin: profile.pin,
      experienceYears: profile.experienceYears,
      languages: profile.languages,
      specializations: profile.specializations,
      photoUrl: profile.photoUrl,
      pendingPhotoUrl: profile.pendingPhotoUrl,
      photoStatus: profile.photoStatus,
      pan: { last4: profile.pan?.last4, status: profile.pan?.status ?? "not_added", reason: profile.pan?.reason },
      qrIssuedAt: profile.qrIssuedAt,
      createdAt: profile.createdAt,
    },
    balances: money,
    customers,
    payoutMethods: methods.map((m) => ({
      id: String(m._id),
      type: m.type,
      label: payoutMethodLabel(m),
      holderName: m.holderName,
      bankName: m.bankName,
      ifsc: m.ifsc,
      upiId: m.upiId ? maskUpi(m.upiId) : undefined,
      status: m.status,
      reason: m.reason,
      isDefault: m.isDefault,
      verifiedAt: m.verifiedAt,
      retiredAt: m.retiredAt,
      createdAt: m.createdAt,
    })),
  };
}

/** The team edits a Pandit's details. An email entered here counts as verified. */
export async function updatePandit(userId: string, input: PanditUpdateInput) {
  const { user, profile } = await loadPandit(userId);

  if (input.name !== undefined) user.name = input.name;
  if (input.email !== undefined) {
    const email = input.email.toLowerCase();
    if (email && email !== user.email) {
      if (await User.exists({ email, _id: { $ne: user._id } })) throw new AppError("This email address is already used by another account.", 409);
      user.email = email;
      user.emailVerified = true;
      profile.pendingEmail = undefined;
      profile.pendingEmailSentAt = undefined;
    }
  }
  if (input.city !== undefined) profile.city = input.city;
  if (input.state !== undefined) profile.state = input.state || undefined;
  if (input.address !== undefined) profile.address = input.address || undefined;
  if (input.pin !== undefined) profile.pin = input.pin || undefined;
  if (input.experienceYears !== undefined) profile.experienceYears = input.experienceYears ?? undefined;
  if (input.languages !== undefined) profile.languages = input.languages;
  if (input.specializations !== undefined) profile.specializations = input.specializations;

  await user.save();
  await profile.save();
  return getPandit(userId);
}

/**
 * Partner status (pending approval / active / paused) and account status
 * (active / blocked). Paused: new referrals and new commissions stop; money
 * already earned is still paid. Blocked: signed out at once and can't sign in.
 */
export async function setStatus(userId: string, input: PanditStatusInput) {
  const { user, profile } = await loadPandit(userId);

  if (input.status && input.status !== profile.partnerStatus) {
    profile.partnerStatus = input.status;
    if (input.status === "active" && !profile.partnerSince) profile.partnerSince = new Date();
    await profile.save();

    notifyPandit(user._id as Types.ObjectId, {
      type: "account",
      title: input.status === "active" ? "Your partnership is active" : "Your partnership is paused",
      body:
        input.status === "active"
          ? "Customers can now join through your QR code and link, and their orders earn you commission."
          : "New customers and new orders won't earn commission for now. Money you have already earned will still be paid. Please contact Nitya Samagri for details.",
      action: { label: "Open dashboard", href: "/dashboard" },
    });
  }

  if (input.accountStatus && input.accountStatus !== user.status) {
    user.status = input.accountStatus;
    await user.save();
    if (input.accountStatus === "blocked") await revokeSessions(String(user._id));
  }
  return getPandit(userId);
}

/** A new commission rate, for orders placed from now on. Orders already placed keep their rate. */
export async function setRate(userId: string, rate: number, actorId: string) {
  const { user, profile } = await loadPandit(userId);
  if (profile.commissionRate === rate) return getPandit(userId);

  const now = new Date();
  profile.commissionRate = rate;
  profile.rateSince = now;
  profile.rateHistory.push({ rate, from: now, setBy: oid(actorId) });
  await profile.save();

  notifyPandit(user._id as Types.ObjectId, {
    type: "commission",
    title: "Your commission rate has changed",
    body: `Your commission rate is now ${rate}% for orders placed from today. Orders already placed keep the rate they were placed at.`,
    action: { label: "View commissions", href: "/commissions" },
  });
  return getPandit(userId);
}

/** The team enters the PAN after checking it. Stored encrypted; only the last 4 characters are ever shown. */
export async function setPan(userId: string, pan: string) {
  const { user } = await loadPandit(userId);
  const value = pan.trim().toUpperCase();
  if (!PAN_RE.test(value)) throw new AppError("Enter a valid PAN, e.g. ABCDE1234F.", 400);

  const numberEnc = encryptSecret(value, "pan"); // refuses (503) when PAYOUT_DATA_KEY is not set
  await PanditProfile.updateOne(
    { userId: user._id },
    { $set: { pan: { numberEnc, last4: value.slice(-4), status: "verified", updatedAt: new Date() } } }
  );
  notifyPandit(user._id as Types.ObjectId, {
    type: "account",
    title: "PAN verified",
    body: "Your PAN has been checked and saved.",
    action: { label: "View profile", href: "/profile?tab=verify" },
  });
  return getPandit(userId);
}

export async function rejectPan(userId: string, reason: string) {
  const { user } = await loadPandit(userId);
  await PanditProfile.updateOne(
    { userId: user._id },
    { $set: { "pan.status": "failed", "pan.reason": reason, "pan.updatedAt": new Date() } }
  );
  notifyPandit(user._id as Types.ObjectId, {
    type: "account",
    title: "PAN couldn't be verified",
    body: `${reason}. Please contact Nitya Samagri with the correct PAN.`,
    action: { label: "View profile", href: "/profile?tab=verify" },
  });
  return getPandit(userId);
}

/** Approve or refuse the photo a Pandit uploaded. */
export async function reviewPhoto(userId: string, approve: boolean, reason?: string) {
  const { user, profile } = await loadPandit(userId);
  if (profile.photoStatus !== "pending" || !profile.pendingPhotoUrl) throw new AppError("There is no new photo to review.", 409);

  if (approve) {
    profile.photoUrl = profile.pendingPhotoUrl;
    profile.photoStatus = "approved";
    profile.photoReason = undefined;
  } else {
    profile.photoStatus = profile.photoUrl ? "approved" : "none";
    profile.photoReason = reason || "The photo doesn't meet our guidelines";
  }
  profile.pendingPhotoUrl = undefined;
  await profile.save();

  notifyPandit(user._id as Types.ObjectId, {
    type: "account",
    title: approve ? "Profile photo approved" : "Profile photo not approved",
    body: approve ? "Your new photo now shows on your profile." : `${profile.photoReason}. Please upload a clear photo of yourself.`,
    action: { label: "View profile", href: "/profile" },
  });
  return getPandit(userId);
}

/** Confirm a new email address the Pandit entered but couldn't confirm from the link. */
export async function confirmPendingEmail(userId: string) {
  const { user, profile } = await loadPandit(userId);
  const email = profile.pendingEmail;
  if (!email) throw new AppError("There is no new email address waiting.", 409);
  if (await User.exists({ email, _id: { $ne: user._id } })) throw new AppError("This email address is already used by another account.", 409);

  user.email = email;
  user.emailVerified = true;
  await user.save();
  profile.pendingEmail = undefined;
  profile.pendingEmailSentAt = undefined;
  await profile.save();

  notifyPandit(user._id as Types.ObjectId, {
    type: "account",
    title: "Email address confirmed",
    body: `Your Pandit Dashboard email is now ${email}. You can sign in with it.`,
    action: { label: "View profile", href: "/profile" },
  });
  return getPandit(userId);
}

// ── Checks waiting for the team ───────────────────────────────────────

async function panditNames(ids: Types.ObjectId[]) {
  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: ids } }).select("name").lean(),
    PanditProfile.find({ userId: { $in: ids } }).select("userId panditCode").lean(),
  ]);
  const code = new Map(profiles.map((p) => [String(p.userId), p.panditCode]));
  return new Map(users.map((u) => [String(u._id), { name: u.name, panditCode: code.get(String(u._id)) }]));
}

export async function listVerifications() {
  const [methods, photos, emails] = await Promise.all([
    PayoutMethod.find({ status: "pending", retiredAt: { $exists: false } }).sort({ createdAt: 1 }).lean(),
    PanditProfile.find({ photoStatus: "pending" }).select("userId panditCode pendingPhotoUrl photoUrl updatedAt").sort({ updatedAt: 1 }).lean(),
    PanditProfile.find({ pendingEmail: { $exists: true } }).select("userId panditCode pendingEmail pendingEmailSentAt").lean(),
  ]);
  const names = await panditNames([
    ...methods.map((m) => m.panditId),
    ...photos.map((p) => p.userId as Types.ObjectId),
    ...emails.map((e) => e.userId as Types.ObjectId),
  ]);
  const who = (id: unknown) => ({ panditId: String(id), ...(names.get(String(id)) ?? { name: "", panditCode: undefined }) });

  return {
    payoutMethods: methods.map((m) => ({
      id: String(m._id),
      ...who(m.panditId),
      type: m.type,
      label: payoutMethodLabel(m),
      holderName: m.holderName,
      bankName: m.bankName,
      ifsc: m.ifsc,
      submittedAt: m.createdAt,
    })),
    photos: photos.map((p) => ({ ...who(p.userId), newPhotoUrl: p.pendingPhotoUrl, currentPhotoUrl: p.photoUrl, submittedAt: p.updatedAt })),
    emails: emails.map((e) => ({ ...who(e.userId), email: e.pendingEmail, sentAt: e.pendingEmailSentAt })),
  };
}

/**
 * The full details of one bank account / UPI ID, to check it or to send
 * money to it. Every look is logged with who looked.
 */
export async function revealPayoutMethod(methodId: string, actorId: string) {
  if (!Types.ObjectId.isValid(methodId)) throw new AppError("Payout account not found", 404);
  const m = await PayoutMethod.findById(methodId).select("+accountNumberEnc").lean();
  if (!m) throw new AppError("Payout account not found", 404);

  logger.info(`Pandit payout account ${methodId} (${m.type}) viewed by ${actorId}`);
  return {
    id: String(m._id),
    panditId: String(m.panditId),
    type: m.type,
    holderName: m.holderName,
    bankName: m.bankName,
    accountNumber: m.accountNumberEnc ? decryptSecret(m.accountNumberEnc, "bank") : undefined,
    ifsc: m.ifsc,
    upiId: m.upiId,
    status: m.status,
  };
}

/** Approve (it becomes where payouts go) or refuse a new bank account / UPI ID. */
export async function verifyPayoutMethod(methodId: string, approve: boolean, reason: string | undefined, actorId: string) {
  if (!Types.ObjectId.isValid(methodId)) throw new AppError("Payout account not found", 404);
  const m = await PayoutMethod.findOne({ _id: methodId, retiredAt: { $exists: false } });
  if (!m) throw new AppError("Payout account not found", 404);
  if (m.status !== "pending") throw new AppError(`This account is already ${m.status}.`, 409);
  const label = payoutMethodLabel(m);

  if (approve) {
    const now = new Date();
    // The older verified account of the same kind is replaced; nothing else is the default any more.
    await PayoutMethod.updateMany(
      { panditId: m.panditId, type: m.type, status: "verified", _id: { $ne: m._id }, retiredAt: { $exists: false } },
      { $set: { retiredAt: now, isDefault: false } }
    );
    await PayoutMethod.updateMany({ panditId: m.panditId, _id: { $ne: m._id } }, { $set: { isDefault: false } });
    m.status = "verified";
    m.verifiedAt = now;
    m.verifiedBy = oid(actorId);
    m.reason = undefined;
    m.isDefault = true;
    await m.save();

    notifyPandit(m.panditId, {
      type: "account",
      title: "Payout account verified",
      body: `Your payouts will now go to ${label}.`,
      action: { label: "View payout accounts", href: "/profile?tab=bank" },
    });
  } else {
    m.status = "failed";
    m.reason = reason || "The details didn't match the bank's records";
    await m.save();

    notifyPandit(m.panditId, {
      type: "account",
      title: "Payout account not verified",
      body: `We couldn't verify ${label}: ${m.reason}. Please check the details and add it again.`,
      action: { label: "View payout accounts", href: "/profile?tab=bank" },
    });
  }
  logger.info(`Pandit payout account ${methodId} ${approve ? "verified" : "refused"} by ${actorId}`);
  return revealPayoutMethodSummary(m._id as Types.ObjectId);
}

async function revealPayoutMethodSummary(id: Types.ObjectId) {
  const m = await PayoutMethod.findById(id).lean();
  if (!m) throw new AppError("Payout account not found", 404);
  return { id: String(m._id), label: payoutMethodLabel(m), status: m.status, reason: m.reason, isDefault: m.isDefault };
}

// ── Payouts ───────────────────────────────────────────────────────────

export async function listAllPayouts(q: PayoutAdminListQuery) {
  const base: Record<string, unknown> = {};
  if (q.kind) base.kind = q.kind;
  if (q.q?.trim()) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    const profiles = await PanditProfile.find({ panditCode: re }).select("userId").lean();
    base.$or = [{ code: re }, { utr: re }, { panditId: { $in: profiles.map((p) => p.userId) } }];
  }
  const filter = q.status ? { ...base, status: q.status } : base;

  const [rows, total, byStatus] = await Promise.all([
    Payout.find(filter)
      .sort({ status: 1, createdAt: q.status === "processing" ? 1 : -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
    Payout.countDocuments(filter),
    Payout.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 }, amount: { $sum: "$amount" } } }]),
  ]);
  const names = await panditNames(rows.map((r) => r.panditId));

  const counts: Record<string, { count: number; amount: number }> = {};
  for (const row of byStatus as { _id: string; n: number; amount: number }[]) counts[row._id] = { count: row.n, amount: row.amount };

  return {
    payouts: rows.map((p) => ({ ...toPayoutView(p), panditId: String(p.panditId), ...(names.get(String(p.panditId)) ?? {}) })),
    pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) },
    counts,
  };
}

/** One payout with everything needed to send it, including the full account details (logged). */
export async function getPayoutForSending(payoutId: string, actorId: string) {
  if (!Types.ObjectId.isValid(payoutId)) throw new AppError("Payout not found", 404);
  const payout = await Payout.findById(payoutId).lean();
  if (!payout) throw new AppError("Payout not found", 404);

  const [names, sendTo] = await Promise.all([
    panditNames([payout.panditId]),
    revealPayoutMethod(String(payout.methodId), actorId),
  ]);
  return {
    payout: { ...toPayoutView(payout), panditId: String(payout.panditId), ...(names.get(String(payout.panditId)) ?? {}) },
    sendTo,
  };
}

export function payoutSent(payoutId: string, utr: string, actorId: string) {
  return markPayoutProcessed(payoutId, { utr, processedBy: actorId });
}

export function payoutRejected(payoutId: string, reason: string, actorId: string) {
  return rejectPayout(payoutId, { reason, processedBy: actorId });
}

/** Run this month's scheduled payouts now (safe to repeat: one per Pandit per month). */
export async function runPayoutsNow(actorId: string) {
  logger.info(`Pandit payout run started by ${actorId}`);
  return runMonthlyPayouts(new Date(), { force: true });
}

// ── Programme rules and announcements ─────────────────────────────────

export function getProgramRules(): Promise<ProgramRules> {
  return getProgram();
}

export async function updateProgramRules(changes: Partial<ProgramRules>, actorId: string): Promise<ProgramRules> {
  logger.info(`Pandit programme rules changed by ${actorId}: ${JSON.stringify(changes)}`);
  return updateProgram(changes);
}

/** A message on every Pandit's dashboard (and by email to those who want announcements). */
export async function announce(input: AnnouncementInput, actorId: string) {
  const statuses: PartnerStatus[] = input.audience === "active" ? ["active"] : ["active", "pending_approval", "inactive"];
  const profiles = await PanditProfile.find({ panditCode: { $exists: true }, partnerStatus: { $in: statuses } }).select("userId").lean();
  const sent = await notifyPandits(
    profiles.map((p) => p.userId as Types.ObjectId),
    { type: "announcement", title: input.title, body: input.body, action: input.action }
  );
  logger.info(`Pandit announcement "${input.title}" sent to ${sent} Pandit(s) by ${actorId}`);
  return { sent };
}