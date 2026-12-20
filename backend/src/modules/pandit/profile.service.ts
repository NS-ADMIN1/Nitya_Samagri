// src/modules/pandit/profile.service.ts
//
// The signed-in Pandit: who they are (/pandit/me), their profile and its
// checks, photo, bank account / UPI ID, and signing out other devices.
//
//   • The Pandit ID, commission rate and mobile number are read-only here.
//   • A new email address is used only once it is confirmed: a link goes to
//     the new address, and the old one stays in use until it is opened.
//   • A new photo is checked by the team before it shows anywhere.
//   • A new bank account or UPI ID is checked by the team before money is
//     sent; payouts keep going to the current verified one until then. The
//     full account number is stored encrypted and never sent back.
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { IPanditProfile, PanditProfile } from "../../database/models/PanditProfile";
import { PayoutMethod } from "../../database/models/PayoutMethod";
import { IUser, User } from "../../database/models/User";
import { publicFileUrl, signedUploadUrl } from "../../integrations/s3";
import { sendEmail } from "../../integrations/mail";
import { AppError } from "../../utils/AppError";
import { decryptSecret, encryptSecret } from "../../utils/crypto";
import { logger } from "../../utils/logger";
import { hasRole, roleFilter } from "../../utils/roles";
import { renewSession } from "../auth/auth.service";
import { notifyPandit, unreadCount } from "./notification.service";
import { ACCOUNT_NUMBER_RE, IFSC_RE, maskPan, maskUpi, payoutMethodLabel, UPI_RE } from "./pandit.rules";
import { getProgram } from "./program.service";

const oid = (id: string) => new Types.ObjectId(id);

async function loadPandit(userId: string) {
  const [user, profile] = await Promise.all([User.findById(userId), PanditProfile.findOne({ userId })]);
  if (!user || !hasRole(user, "pandit") || !profile) throw new AppError("Pandit profile not found", 404);
  return { user, profile };
}

// ── /pandit/me ────────────────────────────────────────────────────────

export async function getMe(userId: string) {
  const { user, profile } = await loadPandit(userId);
  const [program, unread] = await Promise.all([getProgram(), unreadCount(userId)]);
  return {
    id: String(user._id),
    name: user.name,
    panditCode: profile.panditCode ?? "",
    commissionRate: profile.commissionRate ?? program.defaultRate,
    rateSince: profile.rateSince ?? profile.partnerSince,
    city: profile.city,
    photoUrl: profile.photoStatus === "none" ? undefined : profile.photoUrl,
    status: profile.partnerStatus,
    joinedAt: profile.partnerSince ?? profile.createdAt,
    unreadNotifications: unread,
  };
}

// ── Profile ───────────────────────────────────────────────────────────

type CheckStatus = "verified" | "pending" | "failed" | "not_added";

interface VerificationCheck {
  key: "mobile" | "email" | "pan" | "bank" | "upi" | "photo";
  label: string;
  detail: string;
  status: CheckStatus;
  reason?: string;
  updatedAt?: Date;
}

/** +919876543210 → +91 98765 43210 */
function formatPhone(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

function methodStatus(status: string): CheckStatus {
  return status === "verified" ? "verified" : status === "failed" ? "failed" : "pending";
}

function photoCheck(profile: IPanditProfile): CheckStatus {
  if (profile.photoStatus === "pending") return "pending";
  if (profile.photoStatus === "approved" && profile.photoUrl) return "verified";
  return profile.photoReason ? "failed" : "not_added";
}

export async function getProfile(userId: string) {
  const { user, profile } = await loadPandit(userId);
  const methods = await PayoutMethod.find({ panditId: user._id, retiredAt: { $exists: false } }).sort({ createdAt: -1 }).lean();
  const bank = methods.find((m) => m.type === "bank");
  const upi = methods.find((m) => m.type === "upi");
  const hasVerifiedMethod = methods.some((m) => m.status === "verified");

  const email = profile.pendingEmail ?? user.email;
  const emailVerified = !profile.pendingEmail && Boolean(user.email) && user.emailVerified;

  const verification: VerificationCheck[] = [
    {
      key: "mobile",
      label: "Mobile number",
      detail: formatPhone(user.phone),
      status: user.isVerified ? "verified" : "pending",
    },
    {
      key: "email",
      label: "Email address",
      detail: email ?? "Not added",
      status: !email ? "not_added" : emailVerified ? "verified" : "pending",
      reason: profile.pendingEmail ? `Open the link we sent to ${profile.pendingEmail} to confirm it.` : undefined,
      updatedAt: profile.pendingEmailSentAt,
    },
    {
      key: "pan",
      label: "PAN",
      detail: profile.pan?.last4 ? maskPan(profile.pan.last4) : "Not added — Nitya Samagri will ask for it",
      status: (profile.pan?.status ?? "not_added") as CheckStatus,
      reason: profile.pan?.reason,
      updatedAt: profile.pan?.updatedAt,
    },
    bank
      ? { key: "bank", label: "Bank account", detail: payoutMethodLabel(bank), status: methodStatus(bank.status), reason: bank.reason, updatedAt: bank.verifiedAt ?? bank.createdAt }
      : { key: "bank", label: "Bank account", detail: "Not added", status: "not_added" },
    upi
      ? { key: "upi", label: "UPI ID", detail: payoutMethodLabel(upi), status: methodStatus(upi.status), reason: upi.reason, updatedAt: upi.verifiedAt ?? upi.createdAt }
      : { key: "upi", label: "UPI ID", detail: "Not added", status: "not_added" },
    {
      key: "photo",
      label: "Profile photo",
      detail: profile.photoStatus === "pending" ? "New photo under review" : profile.photoUrl ? "Photo added" : "Not added",
      status: photoCheck(profile),
      reason: profile.photoReason,
    },
  ];

  // What a complete profile needs, most important first (the first missing one is the hint).
  const needs: { done: boolean; hint: string }[] = [
    { done: hasVerifiedMethod, hint: "Add a bank account or UPI ID in your own name" },
    { done: profile.pan?.status === "verified", hint: "Share your PAN with Nitya Samagri to receive payouts" },
    { done: photoCheck(profile) === "verified", hint: "Add a profile photo" },
    { done: emailVerified, hint: "Add and confirm your email address" },
    { done: Boolean(profile.address && profile.city && profile.state && profile.pin), hint: "Add your full address with PIN code" },
    { done: profile.experienceYears !== undefined && profile.experienceYears !== null, hint: "Add your years of experience" },
    { done: profile.languages.length > 0, hint: "Add the languages you perform pujas in" },
    { done: profile.specializations.length > 0, hint: "Add the pujas you specialise in" },
    { done: user.isVerified, hint: "Verify your mobile number" },
  ];
  const done = needs.filter((n) => n.done).length;

  return {
    profile: {
      name: user.name,
      phone: user.phone,
      phoneVerified: user.isVerified,
      email,
      emailVerified,
      address: profile.address,
      city: profile.city,
      state: profile.state ?? "",
      pin: profile.pin,
      experienceYears: profile.experienceYears,
      languages: profile.languages,
      specializations: profile.specializations,
      photoUrl: profile.photoStatus === "none" ? undefined : profile.photoUrl,
      photoStatus: profile.photoStatus,
      partnerSince: profile.partnerSince ?? profile.createdAt,
      completeness: Math.round((done / needs.length) * 100),
      completenessHint: needs.find((n) => !n.done)?.hint,
    },
    verification,
  };
}

export interface ProfileUpdateInput {
  name?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pin?: string;
  experienceYears?: number | null;
  languages?: string[];
  specializations?: string[];
}

/** Trimmed, without blanks or repeats. */
const cleanList = (items: string[]) => [...new Set(items.map((s) => s.trim()).filter(Boolean))];

export async function updateProfile(userId: string, input: ProfileUpdateInput) {
  const { user, profile } = await loadPandit(userId);

  if (input.name !== undefined) user.name = input.name.trim();
  if (input.address !== undefined) profile.address = input.address.trim() || undefined;
  if (input.city !== undefined) {
    if (!input.city.trim()) throw new AppError("Enter your city", 400);
    profile.city = input.city.trim();
  }
  if (input.state !== undefined) profile.state = input.state.trim() || undefined;
  if (input.pin !== undefined) profile.pin = input.pin.trim() || undefined;
  if (input.experienceYears !== undefined) profile.experienceYears = input.experienceYears ?? undefined;
  if (input.languages !== undefined) profile.languages = cleanList(input.languages);
  if (input.specializations !== undefined) profile.specializations = cleanList(input.specializations);

  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    if (email && email !== (user.email ?? "")) {
      await requestEmailChange(user, profile, email);
    } else if (email === user.email) {
      // Back to the current address: drop the change that was waiting.
      profile.pendingEmail = undefined;
      profile.pendingEmailSentAt = undefined;
    }
  }

  await user.save();
  await profile.save();
  return getProfile(userId);
}

// ── Changing the email address ────────────────────────────────────────

const EMAIL_LINK_EXPIRES_IN = "24h";
// Saving the profile again with the same new address doesn't resend the link
// unless the last one is this old.
const EMAIL_RESEND_SECONDS = 10 * 60;

// Its own signing key (derived from JWT_SECRET), so this link can never be used as a sign-in token.
const emailChangeSecret = () => crypto.createHmac("sha256", env.JWT_SECRET).update("pandit-email-change").digest("hex");

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Email a confirmation link to the new address. Nothing changes until it is opened. */
async function requestEmailChange(user: IUser, profile: IPanditProfile, email: string): Promise<void> {
  if (await User.exists({ email, _id: { $ne: user._id } })) {
    throw new AppError("This email address is already used by another account.", 409);
  }
  const sentAt = profile.pendingEmailSentAt?.getTime() ?? 0;
  if (profile.pendingEmail === email && Date.now() - sentAt < EMAIL_RESEND_SECONDS * 1000) return;

  const token = jwt.sign({ userId: String(user._id), email, type: "pandit_email" }, emailChangeSecret(), {
    expiresIn: EMAIL_LINK_EXPIRES_IN,
  });
  const link = `${env.API_PUBLIC_URL.replace(/\/+$/, "")}/api/v1/pandit/email/confirm?token=${encodeURIComponent(token)}`;

  try {
    await sendEmail({
      to: email,
      subject: "Confirm your email for the Nitya Samagri Pandit Dashboard",
      text: `Namaste ${user.name} ji,\n\nOpen this link to use ${email} on your Pandit Dashboard:\n${link}\n\nThe link works for 24 hours. If you did not ask for this, you can ignore this email.\n\n— Nitya Samagri`,
      html:
        `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#222;font-size:15px;line-height:1.5;">` +
        `<p>Namaste ${escapeHtml(user.name)} ji,</p>` +
        `<p>Confirm that you want to use <strong>${escapeHtml(email)}</strong> on your Pandit Dashboard.</p>` +
        `<p style="margin:24px 0;"><a href="${escapeHtml(link)}" style="background:#071C42;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;">Confirm email address</a></p>` +
        `<p style="color:#5D6580;font-size:13px;">The link works for 24 hours. If you did not ask for this, you can ignore this email.</p>` +
        `<p>— Nitya Samagri</p></div>`,
    });
  } catch (err) {
    logger.error(`Pandit email confirmation to ${email} failed: ${err instanceof Error ? err.message : err}`);
    throw new AppError("We couldn't send the confirmation email. Please check the address and try again.", 502);
  }
  if (env.NODE_ENV === "development") logger.info(`[PANDIT EMAIL LINK] ${email}: ${link}`);

  profile.pendingEmail = email;
  profile.pendingEmailSentAt = new Date();
}

/**
 * Sends the "confirm your email" link to a Pandit's address and saves it as
 * waiting. Used when the team approves a registration: the email was typed by
 * the applicant, so it only becomes the sign-in email once its owner opens the link.
 */
export async function startEmailConfirmation(userId: string, email: string): Promise<void> {
  const { user, profile } = await loadPandit(userId);
  await requestEmailChange(user, profile, email.trim().toLowerCase());
  await profile.save();
}

export type EmailConfirmResult = "verified" | "expired" | "taken";

/** GET /pandit/email/confirm?token= — the link in the email. No sign-in needed: the link is the proof. */
export async function confirmEmailChange(token: string): Promise<EmailConfirmResult> {
  let decoded: { userId?: string; email?: string; type?: string };
  try {
    decoded = jwt.verify(token, emailChangeSecret(), { algorithms: ["HS256"] }) as typeof decoded;
  } catch {
    return "expired";
  }
  const { userId, email } = decoded;
  if (decoded.type !== "pandit_email" || !userId || !email || !Types.ObjectId.isValid(userId)) return "expired";

  const profile = await PanditProfile.findOne({ userId });
  // A newer change replaced this one, or it was already confirmed.
  if (!profile || profile.pendingEmail !== email) return "expired";
  if (await User.exists({ email, _id: { $ne: userId } })) return "taken";

  try {
    const updated = await User.updateOne({ _id: userId, ...roleFilter("pandit") }, { $set: { email, emailVerified: true } });
    if (!updated.matchedCount) return "expired";
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return "taken";
    throw err;
  }

  profile.pendingEmail = undefined;
  profile.pendingEmailSentAt = undefined;
  await profile.save();

  notifyPandit(userId, {
    type: "account",
    title: "Email address confirmed",
    body: `Your Pandit Dashboard email is now ${email}. You can sign in with it.`,
    action: { label: "View profile", href: "/profile" },
  });
  return "verified";
}

// ── Photo ─────────────────────────────────────────────────────────────

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const PHOTO_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** What the file really is, from its first bytes — the name and stated type are not trusted. */
function photoType(buf: Buffer): keyof typeof PHOTO_TYPES | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/**
 * Checks a Pandit photo and puts it on S3; returns its public address.
 * Used by the profile photo below and by the registration form
 * (modules/pandit-registration), so both accept exactly the same files.
 */
export async function storePanditPhoto(file?: { buffer: Buffer; size: number }): Promise<string> {
  if (!file?.buffer?.length) throw new AppError("Please choose a photo.", 400);
  if (file.size > MAX_PHOTO_BYTES) throw new AppError("Please choose a photo smaller than 5 MB.", 400);
  const ext = photoType(file.buffer);
  if (!ext) throw new AppError("Please choose a JPG, PNG or WebP photo.", 400);

  const now = new Date();
  const key = `pandits/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${crypto.randomBytes(16).toString("hex")}.${ext}`;
  const contentType = PHOTO_TYPES[ext];

  // The same signed upload the admin panel uses, sent from here instead of the browser.
  const res = await fetch(signedUploadUrl(key, contentType, 60), {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file.buffer,
  }).catch((err: unknown) => {
    logger.error("Pandit photo upload to S3 failed", { err });
    return null;
  });
  if (!res?.ok) {
    if (res) logger.error(`Pandit photo upload to S3 failed: HTTP ${res.status}`);
    throw new AppError("The photo could not be uploaded. Please try again.", 502);
  }
  return publicFileUrl(key);
}

/** POST /pandit/profile/photo — the new photo waits for the team's check. */
export async function uploadPhoto(userId: string, file?: { buffer: Buffer; size: number }) {
  const { profile } = await loadPandit(userId);
  const url = await storePanditPhoto(file);

  profile.pendingPhotoUrl = url;
  profile.photoStatus = "pending";
  profile.photoReason = undefined;
  await profile.save();
  return getProfile(userId);
}

// ── Bank account and UPI ID ───────────────────────────────────────────

/** Bank names for the most common IFSC prefixes; anything else shows as "Bank". */
const BANKS: Record<string, string> = {
  SBIN: "SBI", HDFC: "HDFC Bank", ICIC: "ICICI Bank", UTIB: "Axis Bank", PUNB: "PNB", BARB: "Bank of Baroda",
  CNRB: "Canara Bank", UBIN: "Union Bank", KKBK: "Kotak Bank", IDIB: "Indian Bank", BKID: "Bank of India",
  YESB: "Yes Bank", IDFB: "IDFC FIRST Bank", INDB: "IndusInd Bank", CBIN: "Central Bank", MAHB: "Bank of Maharashtra",
  IOBA: "Indian Overseas Bank", UCBA: "UCO Bank", PSIB: "Punjab & Sind Bank", FDRL: "Federal Bank",
  KARB: "Karnataka Bank", AIRP: "Airtel Payments Bank", PYTM: "Paytm Payments Bank", IPOS: "India Post Payments Bank",
};

type MethodRow = {
  _id: Types.ObjectId;
  type: "bank" | "upi";
  holderName?: string;
  bankName?: string;
  accountLast4?: string;
  ifsc?: string;
  upiId?: string;
  status: "pending" | "verified" | "failed";
  reason?: string;
  verifiedAt?: Date;
  isDefault: boolean;
};

function toMethodView(m: MethodRow) {
  return {
    id: String(m._id),
    type: m.type,
    label: payoutMethodLabel(m),
    holderName: m.holderName,
    bankName: m.bankName,
    accountLast4: m.accountLast4,
    ifsc: m.ifsc,
    upiId: m.upiId ? maskUpi(m.upiId) : undefined,
    status: m.status,
    reason: m.reason,
    verifiedAt: m.verifiedAt,
    isDefault: m.isDefault,
  };
}

export async function listPayoutMethods(userId: string) {
  const methods = await PayoutMethod.find({ panditId: oid(userId), retiredAt: { $exists: false } })
    .sort({ isDefault: -1, createdAt: -1 })
    .lean();
  return { methods: methods.map((m) => toMethodView(m as MethodRow)) };
}

/** Only one new account of each kind waits at a time: a newer one replaces one still waiting or refused. */
async function retireWaiting(panditId: Types.ObjectId, type: "bank" | "upi") {
  await PayoutMethod.updateMany(
    { panditId, type, status: { $in: ["pending", "failed"] }, retiredAt: { $exists: false } },
    { $set: { retiredAt: new Date() } }
  );
}

async function confirmReceived(userId: string, label: string) {
  const { processingDays } = await getProgram();
  notifyPandit(userId, {
    type: "account",
    title: "Payout account received",
    body: `We'll check ${label} within ${processingDays} working days. Payouts keep going to your current verified account until then.`,
    action: { label: "View payout accounts", href: "/profile?tab=bank" },
  });
}

export async function addBankAccount(userId: string, input: { accountHolder: string; accountNumber: string; ifsc: string }) {
  const panditId = oid(userId);
  const accountNumber = input.accountNumber.replace(/\s+/g, "");
  const ifsc = input.ifsc.trim().toUpperCase();
  const holderName = input.accountHolder.trim().replace(/\s+/g, " ");
  if (!ACCOUNT_NUMBER_RE.test(accountNumber)) throw new AppError("Enter the account number (9 to 18 digits).", 400);
  if (!IFSC_RE.test(ifsc)) throw new AppError("Enter a valid IFSC code, e.g. SBIN0001234.", 400);
  if (holderName.length < 2) throw new AppError("Enter the account holder's name as the bank has it.", 400);

  // The same account, already checked, needs no second check.
  const verified = await PayoutMethod.find({ panditId, type: "bank", status: "verified", retiredAt: { $exists: false } })
    .select("+accountNumberEnc ifsc")
    .lean();
  for (const v of verified) {
    if (v.ifsc === ifsc && v.accountNumberEnc && decryptSecret(v.accountNumberEnc, "bank") === accountNumber) {
      throw new AppError("This bank account is already verified.", 409);
    }
  }

  const accountNumberEnc = encryptSecret(accountNumber, "bank"); // refuses (503) when PAYOUT_DATA_KEY is not set
  await retireWaiting(panditId, "bank");
  const created = await PayoutMethod.create({
    panditId,
    type: "bank",
    holderName,
    bankName: BANKS[ifsc.slice(0, 4)] ?? "Bank",
    accountNumberEnc,
    accountLast4: accountNumber.slice(-4),
    ifsc,
    status: "pending",
  });

  await confirmReceived(userId, payoutMethodLabel(created));
  return listPayoutMethods(userId);
}

export async function addUpi(userId: string, upiIdInput: string) {
  const panditId = oid(userId);
  const upiId = upiIdInput.trim().toLowerCase();
  if (!UPI_RE.test(upiId)) throw new AppError("Enter a valid UPI ID, e.g. name@okaxis.", 400);

  if (await PayoutMethod.exists({ panditId, type: "upi", upiId, status: "verified", retiredAt: { $exists: false } })) {
    throw new AppError("This UPI ID is already verified.", 409);
  }

  await retireWaiting(panditId, "upi");
  const created = await PayoutMethod.create({ panditId, type: "upi", upiId, status: "pending" });

  await confirmReceived(userId, payoutMethodLabel(created));
  return listPayoutMethods(userId);
}

// ── Sessions ──────────────────────────────────────────────────────────

/** POST /pandit/sessions/logout-others — returns fresh tokens for this device. */
export function signOutOtherDevices(userId: string) {
  return renewSession(userId, "pandit");
}