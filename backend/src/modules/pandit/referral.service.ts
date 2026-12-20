// src/modules/pandit/referral.service.ts
//
// How a customer becomes a Pandit's referral:
//   1. The QR code opens <store>/r/NSP1042?s=qr; a shared link opens <store>/r/NSP1042.
//   2. That storefront page calls POST /referrals/visit FROM THE VISITOR'S
//      BROWSER (so the visitor's own IP is seen): a QR scan is counted, and
//      the storefront keeps the code for referralWindowDays.
//   3. When the visitor creates an account (sign-up, or a first phone OTP
//      login), the storefront sends the code along and attachReferral() links
//      the new customer to the Pandit — once, and never an existing account.
//
// Only active Pandit partners can be referred to. Nothing here ever stops a
// sign-up: a wrong, inactive or expired code is simply ignored.
import crypto from "crypto";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { PanditProfile } from "../../database/models/PanditProfile";
import { ReferralScan } from "../../database/models/ReferralScan";
import { User } from "../../database/models/User";
import { logger } from "../../utils/logger";
import { roleFilter } from "../../utils/roles";
import { notifyPandit } from "./notification.service";
import { istParts, normalizePanditCode } from "./pandit.rules";
import { getProgram } from "./program.service";

export type ReferralSource = "qr" | "link";

export interface ReferralInput {
  code: string;
  source?: ReferralSource;
}

/** A repeat scan from the same device within this time is not counted again. */
const SCAN_REPEAT_MINUTES = 30;
/** A referral can only be added to an account this new — a second guard against linking an existing customer. */
const NEW_ACCOUNT_MINUTES = 10;

/** The active Pandit partner with this code, or null. */
export async function findActivePandit(code: string) {
  const panditCode = normalizePanditCode(code);
  if (!panditCode) return null;

  const profile = await PanditProfile.findOne({ panditCode, partnerStatus: "active" }).select("userId panditCode").lean();
  if (!profile) return null;

  const user = await User.findOne({ _id: profile.userId, status: "active", ...roleFilter("pandit") }).select("name").lean();
  if (!user) return null;

  return { userId: profile.userId as Types.ObjectId, panditCode: profile.panditCode as string, name: user.name };
}

/**
 * POST /referrals/visit — the storefront's /r/<code> page. Counts a QR scan
 * and tells the storefront whether the code is good and how long to keep it.
 */
export async function recordVisit(input: ReferralInput, visitor: { ip?: string; userAgent?: string }) {
  const pandit = await findActivePandit(input.code);
  if (!pandit) return { valid: false as const };

  if (input.source === "qr") {
    try {
      await countScan(pandit.userId, visitor);
    } catch (err) {
      logger.error("QR scan could not be counted", { err });
    }
  }

  const { referralWindowDays } = await getProgram();
  return { valid: true as const, code: pandit.panditCode, panditName: pandit.name, keepDays: referralWindowDays };
}

// Its own key (derived from JWT_SECRET), changed every day by mixing in the date,
// so a stored visitorKey can't be traced back to an IP address.
const scanSecret = () => crypto.createHmac("sha256", env.JWT_SECRET).update("referral-scan").digest();

async function countScan(panditId: Types.ObjectId, visitor: { ip?: string; userAgent?: string }) {
  const d = istParts(new Date());
  const visitorKey = crypto
    .createHmac("sha256", scanSecret())
    .update(`${d.year}-${d.month}-${d.day}|${visitor.ip ?? ""}|${(visitor.userAgent ?? "").slice(0, 300)}`)
    .digest("hex")
    .slice(0, 32);

  const since = new Date(Date.now() - SCAN_REPEAT_MINUTES * 60 * 1000);
  if (await ReferralScan.exists({ panditId, visitorKey, createdAt: { $gte: since } })) return;
  await ReferralScan.create({ panditId, visitorKey });
}

/**
 * Link a customer account that was JUST created to the Pandit whose code
 * they came with. Never throws.
 */
export async function attachReferral(customerId: string | Types.ObjectId, referral?: ReferralInput | null): Promise<void> {
  if (!referral?.code) return;
  try {
    const pandit = await findActivePandit(referral.code);
    if (!pandit) return;

    const source: ReferralSource = referral.source === "qr" ? "qr" : "link";
    const result = await User.updateOne(
      {
        _id: customerId,
        role: "customer",
        referredBy: { $exists: false },
        createdAt: { $gte: new Date(Date.now() - NEW_ACCOUNT_MINUTES * 60 * 1000) },
      },
      { $set: { referredBy: pandit.userId, referralSource: source, referredAt: new Date() } }
    );
    if (!result.modifiedCount) return;

    notifyPandit(pandit.userId, {
      type: "referral",
      title: "New customer joined",
      body: `A new customer signed up using your ${source === "qr" ? "QR code" : "link"}. You'll earn commission on their orders.`,
      action: { label: "View referrals", href: "/referrals" },
    });
  } catch (err) {
    logger.error("Referral could not be saved", { err, customerId: String(customerId) });
  }
}