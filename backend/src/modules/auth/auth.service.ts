// src/modules/auth/auth.service.ts
//
// Sign-up, login (phone OTP or emailed code — there is no password login),
// sessions and the signed-in person's own profile.
//
// One person is one account, which may hold several roles (User.roles): a
// customer, a Pandit partner and/or a staff member. Each portal checks that
// the account holds ITS role, and the session it issues carries that role, so
// the storefront session is always "customer", the Pandit Dashboard session
// "pandit" and the admin panel session the person's staff role.
//
// Staff (admin panel) sign in with an emailed code sent to an
// @nityasamagri.in / @adminns.in address, or with a Firebase phone OTP.
//
// Pandit partners sign in to the Pandit Dashboard the same way — an emailed
// code (to a verified email) or a phone OTP — and only accounts the team
// has set up get in. Nothing is ever created from the dashboard.
//
// A new customer's sign-up may carry a Pandit's referral code; it is linked
// to the new account by attachReferral (modules/pandit/referral.service.ts).
//
// Sessions: a short-lived access token (15 min) plus a refresh token that
// is also kept in Redis, one per role, so being signed in to the storefront
// does not sign the same person out of the admin panel. Deleting the Redis
// copy (revokeSessions) is how a person is signed out — by logging out, or by
// being blocked.
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User, IUser } from "../../database/models/User";
import { PanditProfile } from "../../database/models/PanditProfile";
import { redis } from "../../config/redis";
import { env } from "../../config/env";
import { verifyOtpToken } from "../../config/firebase";
import { effectivePermissions } from "../../config/permissions";
import { sendEmail } from "../../integrations/mail";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import { isStaffEmail } from "../../utils/validators";
import { hasRole, isCustomerOnly, isStaffRole, rolesOf, staffRoleOf } from "../../utils/roles";
import { attachReferral, ReferralInput } from "../pandit/referral.service";
import { applicationSignInError } from "../pandit-registration/pandit-registration.rules";
import { escapeHtml, maskEmail, profileEmailChange } from "./auth.rules";
import {
  EmailOtpVerifyInput,
  PanditEmailCodeVerifyInput,
  RegisterInput,
  StaffEmailCodeVerifyInput,
  UpdateProfileInput,
} from "./auth.schema";

const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const WELCOME_POINTS = 100;

/** Every role a session can be for. */
const SESSION_ROLES = ["customer", "pandit", "admin", "super_admin", "order_manager", "warehouse", "support"];

const rolesList = (user: { role?: string | null; roles?: string[] | null }) => rolesOf(user);

const refreshKey = (userId: string, role: string) => `refresh:${userId}:${role}`;
/** The one key used before sessions were kept per role; still read so nobody is signed out by the upgrade. */
const legacyRefreshKey = (userId: string) => `refresh:${userId}`;

// ── Sessions ──────────────────────────────────────────────────────────────────

/** Issue a fresh access + refresh token pair and remember the refresh token. */
async function startSession(userId: string, role: string) {
  const accessToken = jwt.sign({ userId, role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  const refreshToken = jwt.sign({ userId, role, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  await redis.setex(refreshKey(userId, role), REFRESH_TTL_SECONDS, refreshToken);
  return { accessToken, refreshToken };
}

/**
 * Sign a person out: their refresh token stops working at once, and their
 * current access token runs out within 15 minutes. With a `role`, only that
 * portal's session ends (logging out of the storefront); without one, every
 * session of the account ends (blocked, or "sign out other devices").
 */
export async function revokeSessions(userId: string, role?: string): Promise<void> {
  const keys = role ? [refreshKey(userId, role)] : SESSION_ROLES.map((r) => refreshKey(userId, r));
  await redis.del(...keys, legacyRefreshKey(userId));
}

/** The person as the signed-in portal sees them: `role` is the session's role. */
function publicUser(user: IUser, role: string) {
  return { id: user._id, name: user.name, phone: user.phone, email: user.email, role, roles: user.roles };
}

// ── Email code (sign-up) ──────────────────────────────────────────────────────
//
// A customer who verifies by email gets a 6-digit code by email. Only a hash
// of the code is kept in Redis. A correct code returns a short-lived
// "emailToken" that /auth/register accepts as proof of the email address.

const EMAIL_CODE_TTL_SECONDS    = 10 * 60;
const EMAIL_CODE_RESEND_SECONDS = 30;
const EMAIL_CODE_MAX_TRIES      = 5;
const EMAIL_CODE_MAX_SENDS      = 5;       // per email address…
const EMAIL_CODE_SENDS_WINDOW   = 60 * 60; // …per hour
const EMAIL_PROOF_EXPIRES_IN    = "30m";

// Customer, staff and Pandit codes live under separate Redis keys, so a code
// sent for one sign-in page can never be used on another. "change" is the
// code a signed-in customer gets to prove a new email for their account.
type CodeScope = "customer" | "staff" | "pandit" | "change";
const scopePrefix = (scope: CodeScope) => (scope === "customer" ? "" : `${scope}_`);

const emailCodeKey  = (email: string, scope: CodeScope = "customer") => `${scopePrefix(scope)}email_otp:${email}`;
const emailTriesKey = (email: string, scope: CodeScope = "customer") => `${scopePrefix(scope)}email_otp_tries:${email}`;
const emailWaitKey  = (email: string, scope: CodeScope = "customer") => `${scopePrefix(scope)}email_otp_wait:${email}`;
const emailSendsKey = (email: string, scope: CodeScope = "customer") => `${scopePrefix(scope)}email_otp_sends:${email}`;

const hashEmailCode = (email: string, code: string) =>
  crypto.createHash("sha256").update(`${email}:${code}`).digest("hex");

// Its own signing key (derived from JWT_SECRET), so an email proof can never
// be mistaken for a login token and vice versa.
const emailProofSecret = () =>
  crypto.createHmac("sha256", env.JWT_SECRET).update("email-verification").digest("hex");

/**
 * Email a 6-digit code.
 * • "signup" (POST /auth/email-otp/send) refuses an email that already has an account.
 * • "login"  (POST /auth/email-login/send) sends to any address, since the
 *   same code then logs in or starts a sign-up.
 * • "staff"  (POST /auth/staff/email-code/send) is the admin panel's sign-in
 *   code; see sendStaffEmailCode.
 * • "pandit" (POST /auth/pandit/email-code/send) is the Pandit Dashboard's
 *   sign-in code; see sendPanditEmailCode.
 * • "change" (POST /auth/me/email/code) proves a new email for a signed-in
 *   customer; see sendEmailChangeCode.
 */
export async function sendEmailCode(
  email: string,
  purpose: "signup" | "login" | "staff" | "pandit" | "change" = "signup"
): Promise<void> {
  const scope: CodeScope = purpose === "signup" || purpose === "login" ? "customer" : purpose;
  const isSignIn = scope === "staff" || scope === "pandit";

  if (env.NODE_ENV !== "development" && (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD)) {
    throw new AppError(
      isSignIn
        ? "Email sign-in is not available right now. Please sign in with your mobile number."
        : "Email verification is not available right now. Please verify with your mobile number.",
      503
    );
  }
  if (purpose === "signup" && (await User.exists({ email }))) throw new AppError("Email already registered", 409);

  // One code per 30 seconds…
  const waitSet = await redis.set(emailWaitKey(email, scope), "1", "EX", EMAIL_CODE_RESEND_SECONDS, "NX");
  if (!waitSet) {
    const ttl = await redis.ttl(emailWaitKey(email, scope));
    throw new AppError(`Please wait ${Math.max(1, ttl)} seconds before asking for a new code.`, 429);
  }
  // …and a few per hour, so nobody can flood an inbox.
  const sends = await redis.incr(emailSendsKey(email, scope));
  if (sends === 1) await redis.expire(emailSendsKey(email, scope), EMAIL_CODE_SENDS_WINDOW);
  if (sends > EMAIL_CODE_MAX_SENDS) {
    throw new AppError("Too many codes sent to this email. Please try again in an hour.", 429);
  }

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  await redis.setex(emailCodeKey(email, scope), EMAIL_CODE_TTL_SECONDS, hashEmailCode(email, code));
  await redis.del(emailTriesKey(email, scope));

  const what =
    scope === "staff"
      ? "admin panel sign-in code"
      : scope === "pandit"
        ? "Pandit Dashboard sign-in code"
        : scope === "change"
          ? "code to confirm this email address"
          : "verification code";
  try {
    await sendEmail({
      to: email,
      subject: `${code} is your Nitya Samagri ${what}`,
      text: `Your Nitya Samagri ${what} is ${code}. It expires in 10 minutes. If you did not ask for it, you can ignore this email.`,
      html:
        `<p>Your Nitya Samagri ${what} is:</p>` +
        `<p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#071C42">${code}</p>` +
        `<p>It expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>`,
    });
  } catch (err) {
    await redis.del(emailCodeKey(email, scope), emailWaitKey(email, scope));
    const label =
      scope === "staff" ? "Staff sign-in" : scope === "pandit" ? "Pandit sign-in" : scope === "change" ? "Email change" : "Sign-up";
    logger.error(`${label} code email to ${email} failed: ${err instanceof Error ? err.message : err}`);
    throw new AppError(
      isSignIn
        ? "We couldn't send the email. Please try again or sign in with your mobile number."
        : "We couldn't send the email. Please try again or verify with your mobile number.",
      502
    );
  }

  // In development sendEmail() only logs, so show the code in the log.
  if (env.NODE_ENV === "development") logger.info(`[EMAIL CODE] ${email}: ${code}`);
}

/** Check an emailed code; a correct code is used up. Throws on a wrong, expired or over-tried code. */
async function checkEmailCode(email: string, code: string, scope: CodeScope = "customer"): Promise<void> {
  const stored = await redis.get(emailCodeKey(email, scope));
  if (!stored) throw new AppError("That code has expired. Please ask for a new one.", 400);

  const tries = await redis.incr(emailTriesKey(email, scope));
  if (tries === 1) await redis.expire(emailTriesKey(email, scope), EMAIL_CODE_TTL_SECONDS);
  if (tries > EMAIL_CODE_MAX_TRIES) {
    await redis.del(emailCodeKey(email, scope), emailTriesKey(email, scope));
    throw new AppError("Too many wrong codes. Please ask for a new one.", 429);
  }

  const given = Buffer.from(hashEmailCode(email, code));
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, Buffer.from(stored))) {
    throw new AppError("That code is incorrect.", 400);
  }

  await redis.del(emailCodeKey(email, scope), emailTriesKey(email, scope));
}

/** A short-lived proof that this email address was verified (for /auth/register). */
function issueEmailProof(email: string): string {
  return jwt.sign({ email, type: "email_verified" }, emailProofSecret(), {
    expiresIn: EMAIL_PROOF_EXPIRES_IN,
  });
}

export async function verifyEmailCode({ email, code }: EmailOtpVerifyInput) {
  await checkEmailCode(email, code);
  return { emailToken: issueEmailProof(email) };
}

// ── Email code login ──────────────────────────────────────────────────────────

/**
 * Log a customer in with an emailed code (POST /auth/email-login/verify).
 *
 * • The email belongs to a customer whose email was proven before → signed in.
 * • No account has this email → { isNewUser: true, emailToken }; the
 *   storefront then asks for a name and mobile number and calls
 *   /auth/register with that emailToken.
 *
 * Only a PROVEN email can log in. An email typed into a profile but never
 * verified could belong to someone else, and must not open that account.
 * A staff member or Pandit who is also a customer logs in here as a customer.
 */
export async function loginWithEmailCode({ email, code }: EmailOtpVerifyInput) {
  await checkEmailCode(email, code);

  const user = await User.findOne({ email });
  if (!user) {
    return { isNewUser: true as const, emailToken: issueEmailProof(email) };
  }

  if (user.status === "blocked") throw new AppError("Account has been blocked. Contact support.", 403);
  if (!user.emailVerified) {
    throw new AppError(
      "This email isn't verified on its account yet. Please log in with your mobile number.",
      409
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  // The storefront session is always a customer session, whatever else this person is.
  const tokens = await startSession(String(user._id), "customer");
  return { user: publicUser(user, "customer"), ...tokens, isNewUser: false as const };
}

/** The email address an emailToken proves, or an error if it is not valid. */
function readEmailProof(emailToken: string): string {
  try {
    const decoded = jwt.verify(emailToken, emailProofSecret(), { algorithms: ["HS256"] }) as {
      email?: string;
      type?: string;
    };
    if (decoded.type === "email_verified" && decoded.email) return decoded.email;
  } catch {
    // fall through
  }
  throw new AppError("Your email verification has expired. Please verify your email again.", 400);
}

// ── Sign-up ───────────────────────────────────────────────────────────────────

/**
 * Create a customer account. The mobile number (Firebase OTP) or the email
 * (emailed code) must have been proven first; the new account is signed in.
 */
export async function register(input: RegisterInput) {
  const { name, phone, password, idToken, emailToken } = input;
  const email = input.email?.toLowerCase();

  let phoneProof: { firebaseUid: string } | null = null;
  if (idToken) {
    const otp = await verifyOtpToken(idToken);
    if (otp.phone !== phone) throw new AppError("The verified phone number does not match", 400);
    phoneProof = { firebaseUid: otp.firebaseUid };
  }

  let emailVerified = false;
  if (emailToken) {
    if (!email || readEmailProof(emailToken) !== email) {
      throw new AppError("The verified email does not match", 400);
    }
    emailVerified = true;
  }

  if (!phoneProof && !emailVerified) {
    throw new AppError("Please verify your mobile number or email before creating an account.", 400);
  }

  if (await User.exists({ phone })) throw new AppError("Phone number already registered", 409);
  if (email && (await User.exists({ email }))) throw new AppError("Email already registered", 409);

  const user = await User.create({
    name,
    phone,
    email,
    // No password = an OTP-only account (the storefront no longer asks for one).
    password: password ? await bcrypt.hash(password, 12) : undefined,
    role: "customer",
    roles: ["customer"],
    // isVerified stays about the phone: an email-verified account whose
    // number was never proven still has its password cleared by the real
    // owner's first OTP login (see loginWithOtp).
    isVerified: !!phoneProof,
    emailVerified,
    firebaseUid: phoneProof?.firebaseUid,
    loyaltyPoints: WELCOME_POINTS,
  });
  await attachReferral(user._id, input.referral);

  const tokens = await startSession(String(user._id), "customer");
  return { user: publicUser(user, "customer"), ...tokens };
}

// ── Staff login (admin panel) ─────────────────────────────────────────────────
//
// OTP only — staff have no passwords. Only an existing, active staff account
// can sign in; nothing is ever created from the admin panel.

/** The staff account (any status) with this email or phone, or null. */
async function findStaff(query: { email: string } | { phone: string }) {
  const user = await User.findOne(query);
  if (!user || !staffRoleOf(user)) return null;
  return user;
}

async function startStaffSession(user: IUser) {
  if (user.status !== "active") throw new AppError("This staff account has been blocked. Contact your Super Admin.", 403);
  user.lastLoginAt = new Date();
  await user.save();
  // The admin-panel session carries the person's staff role.
  const staffRole = staffRoleOf(user)!;
  const tokens = await startSession(String(user._id), staffRole);
  return { user: publicUser(user, staffRole), ...tokens };
}

/**
 * POST /auth/staff/email-code/send — email a sign-in code to a staff address.
 *
 * The reply is the same whether or not a staff account has this email, so
 * the form can't be used to find out who works here. A code is only really
 * sent to an active staff account.
 */
export async function sendStaffEmailCode(email: string): Promise<void> {
  if (!isStaffEmail(email)) {
    throw new AppError("Staff email must end in @nityasamagri.in or @adminns.in", 400);
  }
  const staff = await findStaff({ email });
  if (!staff || staff.status !== "active") {
    logger.warn(`Staff sign-in code asked for ${email}, which is not an active staff account, so no email was sent.`);
    return;
  }
  await sendEmailCode(email, "staff");
}

/** POST /auth/staff/email-code/verify — sign a staff member in with the emailed code. */
export async function loginStaffWithEmailCode({ email, code }: StaffEmailCodeVerifyInput) {
  await checkEmailCode(email, code, "staff");

  const staff = await findStaff({ email });
  if (!staff) throw new AppError("This email is not registered for admin panel access.", 403);
  return startStaffSession(staff);
}

/**
 * POST /auth/staff/otp/verify — sign a staff member in with a Firebase
 * phone-OTP token. The number must belong to an existing staff account.
 */
export async function loginStaffWithOtp(idToken: string) {
  const { phone, firebaseUid } = await verifyOtpToken(idToken);

  const staff = await findStaff({ phone });
  if (!staff) throw new AppError("This mobile number is not registered for admin panel access.", 403);

  staff.firebaseUid = firebaseUid;
  staff.isVerified = true;
  return startStaffSession(staff);
}

// ── Pandit login (Pandit Dashboard) ───────────────────────────────────────────
//
// OTP only, like staff. Only a Pandit account the team has set up for the
// partner programme (it has a Pandit ID) can sign in; a Pandit whose
// partnership is pending or paused can still sign in to see their earnings.

/** The Pandit account (any status) with this email or phone, or null. */
async function findPandit(query: { email: string } | { phone: string }) {
  const user = await User.findOne(query);
  if (!user || !hasRole(user, "pandit")) return null;
  return user;
}

async function startPanditSession(user: IUser) {
  if (user.status !== "active") {
    throw new AppError("This Pandit account has been blocked. Please contact Nitya Samagri.", 403);
  }
  const profile = await PanditProfile.findOne({ userId: user._id }).select("panditCode").lean();
  if (!profile?.panditCode) {
    throw new AppError("Your Pandit Dashboard isn't set up yet. Please contact Nitya Samagri.", 403);
  }

  user.lastLoginAt = new Date();
  await user.save();
  const tokens = await startSession(String(user._id), "pandit");
  return { user: { ...publicUser(user, "pandit"), panditCode: profile.panditCode }, ...tokens };
}

/**
 * POST /auth/pandit/email-code/send — email a sign-in code to a Pandit.
 *
 * Only a VERIFIED email works: one the team entered, or one the team checked
 * after the Pandit changed it. The reply is the same whether or not the
 * email belongs to a Pandit, so the form can't be used to find out who does.
 */
export async function sendPanditEmailCode(email: string): Promise<void> {
  const pandit = await findPandit({ email });
  if (!pandit || pandit.status !== "active" || !pandit.emailVerified) {
    logger.warn(`Pandit sign-in code asked for ${email}, which is not an active Pandit with that verified email, so no email was sent.`);
    return;
  }
  await sendEmailCode(email, "pandit");
}

/** POST /auth/pandit/email-code/verify — sign a Pandit in with the emailed code. */
export async function loginPanditWithEmailCode({ email, code }: PanditEmailCodeVerifyInput) {
  await checkEmailCode(email, code, "pandit");

  const pandit = await findPandit({ email });
  if (!pandit || !pandit.emailVerified) {
    throw new AppError("This email is not registered for the Pandit Dashboard.", 403);
  }
  return startPanditSession(pandit);
}

/**
 * POST /auth/pandit/otp/verify — sign a Pandit in with a Firebase phone-OTP
 * token. The number must belong to an existing Pandit account.
 */
export async function loginPanditWithOtp(idToken: string) {
  const { phone, firebaseUid } = await verifyOtpToken(idToken);

  const pandit = await findPandit({ phone });
  if (!pandit) {
    // Sent the registration form but not approved yet (or declined): say so.
    const applicationError = await applicationSignInError(phone);
    if (applicationError) throw applicationError;
    throw new AppError("This mobile number is not registered as a Nitya Samagri Pandit partner.", 403, undefined, "not_registered");
  }

  pandit.firebaseUid = firebaseUid;
  pandit.isVerified = true;
  return startPanditSession(pandit);
}

// ── Phone OTP login ───────────────────────────────────────────────────────────

/**
 * Sign in with a Firebase phone-OTP token. A new phone number gets a new
 * customer account, linked to the Pandit whose referral code came with it.
 *
 * Proving the phone number also settles who owns an account whose phone was
 * never proven (older password sign-ups, or sign-ups verified by email
 * only): that password may have been set by someone else. The first OTP sign-in
 * therefore removes it, and the account continues with OTP login.
 */
export async function loginWithOtp(idToken: string, referral?: ReferralInput) {
  const { phone, firebaseUid } = await verifyOtpToken(idToken);

  let user = await User.findOne({ phone }).select("+password");
  const isNewUser = !user;

  if (!user) {
    user = await User.create({
      phone,
      firebaseUid,
      role: "customer",
      roles: ["customer"],
      isVerified: true,
      loyaltyPoints: WELCOME_POINTS,
      name: "New User",
    });
    await attachReferral(user._id, referral);
  } else {
    // A staff member or Pandit signs in here as a customer: the session below
    // always carries the "customer" role, never a staff role.
    if (user.status === "blocked") throw new AppError("Account has been blocked. Contact support.", 403);

    if (!user.isVerified && user.password) user.password = undefined;
    user.isVerified  = true;
    user.firebaseUid = firebaseUid;
    user.lastLoginAt = new Date();
    await user.save();
  }

  const tokens = await startSession(String(user._id), "customer");
  return {
    user: { id: user._id, name: user.name, phone: user.phone, role: "customer", roles: user.roles },
    ...tokens,
    isNewUser,
  };
}

// ── Refresh / logout ──────────────────────────────────────────────────────────

/**
 * The role a person's session should carry now, for the portal they are
 * signed in to (`wanted` is the role in their old token), or null when the
 * account no longer holds it. A staff member's current staff role is used,
 * so a role changed by the Super Admin is picked up.
 */
function currentSessionRole(
  user: { role?: string | null; roles?: string[] | null },
  wanted: string
): string | null {
  if (wanted === "customer") return "customer";
  if (isStaffRole(wanted)) return staffRoleOf(user) ?? null;
  return hasRole(user, wanted) ? wanted : null;
}

/**
 * Swap a refresh token for a new pair. The person is looked up again each
 * time, so a blocked account cannot renew, and a changed or removed role is
 * picked up. The new pair is for the same portal (role) as the old one.
 */
export async function refresh(refreshToken: string) {
  let decoded: { userId: string; role?: string; type?: string };
  try {
    decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET, { algorithms: ["HS256"] }) as typeof decoded;
  } catch {
    throw new AppError("Invalid or expired refresh token", 401);
  }
  if (decoded.type !== "refresh" || !decoded.role) throw new AppError("Invalid or expired refresh token", 401);

  // Tokens issued before sessions were kept per role are still in the old place.
  const stored =
    (await redis.get(refreshKey(decoded.userId, decoded.role))) ?? (await redis.get(legacyRefreshKey(decoded.userId)));
  if (!stored || stored !== refreshToken) throw new AppError("Refresh token revoked", 401);

  const user = await User.findById(decoded.userId).select("role roles status").lean();
  if (!user || user.status !== "active") {
    await revokeSessions(decoded.userId);
    throw new AppError("Account is not active", 401);
  }

  const role = currentSessionRole(user, decoded.role);
  if (!role) {
    await revokeSessions(decoded.userId, decoded.role);
    throw new AppError("This account no longer has access here.", 401);
  }
  if (role !== decoded.role) await revokeSessions(decoded.userId, decoded.role);

  return startSession(decoded.userId, role);
}

/** Sign out of one portal (the role in the person's token). */
export function logout(userId: string, role?: string) {
  return revokeSessions(userId, role);
}

/**
 * "Sign out other devices": every existing session of this portal ends and
 * the device that asked gets a fresh one, which it must save in place of its
 * old tokens.
 */
export async function renewSession(userId: string, role: string) {
  const user = await User.findById(userId).select("role roles status").lean();
  if (!user || user.status !== "active") throw new AppError("Account is not active", 401);
  const sessionRole = currentSessionRole(user, role);
  if (!sessionRole) throw new AppError("This account no longer has access here.", 401);
  await revokeSessions(userId, role);
  return startSession(userId, sessionRole);
}

// ── Own profile ───────────────────────────────────────────────────────────────

const PROFILE_FIELDS =
  "name phone email emailVerified role roles isVerified loyaltyPoints loyaltyTier createdAt lastLoginAt permissions";

// The return type is written out (as plain `object`) because the build also
// writes type files, and TypeScript cannot write out the very long type it
// would otherwise work out for a database record.
export async function getProfile(userId: string, sessionRole?: string): Promise<object> {
  const user = await User.findById(userId).select(PROFILE_FIELDS).lean();
  if (!user) throw new AppError("User not found", 404);

  // `role` is the portal's session role (a person who is staff and a customer
  // is "customer" on the storefront). Staff get the permissions they actually
  // hold, so the admin panel can show the right menu; everyone else has none.
  const role = sessionRole ?? staffRoleOf(user) ?? user.role;
  const permissions = isStaffRole(role) ? effectivePermissions({ role, permissions: user.permissions }) : [];
  return { ...user, role, roles: rolesList(user), permissions };
}

const STAFF_EMAIL_FIXED = "A staff email can only be changed by the super admin";

/** MongoDB's "this value is already used" error (the unique index on email). */
const isDuplicateKey = (err: unknown) => (err as { code?: number } | null)?.code === 11000;

/**
 * A person edits their own name or email. Staff emails are their login, so
 * those stay fixed. A customer's PROVEN email cannot be replaced here — see
 * profileEmailChange() in auth.rules.ts — and an address saved here is always
 * marked as not verified.
 */
export async function updateProfile(userId: string, input: UpdateProfileInput, sessionRole?: string): Promise<object> {
  const user = await User.findById(userId);
  if (!user) throw new AppError("User not found", 404);

  if (input.name !== undefined) user.name = input.name;

  if (input.email !== undefined) {
    const email = input.email.toLowerCase();
    const change = profileEmailChange(user, email);

    if (change !== "same") {
      if (!isCustomerOnly(user)) throw new AppError(STAFF_EMAIL_FIXED, 403);
      if (change === "needs_code") {
        const message = "To change your email, confirm the new address with the code we send to it.";
        throw new AppError(message, 400, [{ field: "email", message }]);
      }
      if (await User.exists({ email, _id: { $ne: user._id } })) {
        throw new AppError("Email already registered", 409);
      }
      user.email = email;
      user.emailVerified = false;
    }
  }

  try {
    await user.save();
  } catch (err) {
    if (isDuplicateKey(err)) throw new AppError("Email already registered", 409);
    throw err;
  }
  return getProfile(userId, sessionRole);
}

// ── Changing or confirming a customer's email ────────────────────────────────
//
// 1. POST /auth/me/email/code   { email }        → a 6-digit code goes to that address
// 2. POST /auth/me/email/verify { email, code }  → the address becomes the account's
//                                                  email, marked as verified
// The same two calls confirm an email that was typed at sign-up but never proven.

/** The signed-in customer, or an error for a staff member or Pandit (their email is their login). */
async function loadCustomer(userId: string) {
  const user = await User.findById(userId);
  if (!user) throw new AppError("User not found", 404);
  if (!isCustomerOnly(user)) throw new AppError(STAFF_EMAIL_FIXED, 403);
  return user;
}

/** POST /auth/me/email/code — email a code to the address this customer wants on their account. */
export async function sendEmailChangeCode(userId: string, email: string): Promise<void> {
  const user = await loadCustomer(userId);
  if (user.email === email && user.emailVerified) {
    throw new AppError("This email is already confirmed on your account.", 400);
  }
  if (await User.exists({ email, _id: { $ne: user._id } })) throw new AppError("Email already registered", 409);
  await sendEmailCode(email, "change");
}

/** POST /auth/me/email/verify — the code proves the address; it becomes the account's verified email. */
export async function confirmEmailChange(userId: string, { email, code }: EmailOtpVerifyInput, sessionRole?: string): Promise<object> {
  const user = await loadCustomer(userId);
  await checkEmailCode(email, code, "change");

  if (await User.exists({ email, _id: { $ne: user._id } })) throw new AppError("Email already registered", 409);

  const replaced = user.emailVerified && user.email && user.email !== email ? user.email : null;
  user.email = email;
  user.emailVerified = true;
  try {
    await user.save();
  } catch (err) {
    if (isDuplicateKey(err)) throw new AppError("Email already registered", 409);
    throw err;
  }

  // The old address is told, so a change its owner did not make is noticed.
  if (replaced) {
    sendEmail({
      to: replaced,
      subject: "The email on your Nitya Samagri account was changed",
      text:
        `Namaste ${user.name},\n\nThe email address on your Nitya Samagri account was changed to ${maskEmail(email)}. ` +
        `This address will no longer be used for your account.\n\n` +
        `If you did not make this change, please contact Nitya Samagri support right away.\n\n— Nitya Samagri`,
      html:
        `<p>Namaste ${escapeHtml(user.name)},</p>` +
        `<p>The email address on your Nitya Samagri account was changed to <strong>${escapeHtml(maskEmail(email))}</strong>. ` +
        `This address will no longer be used for your account.</p>` +
        `<p>If you did not make this change, please contact Nitya Samagri support right away.</p>` +
        `<p>— Nitya Samagri</p>`,
    }).catch((err) =>
      logger.error(`Email-change notice to ${replaced} failed: ${err instanceof Error ? err.message : err}`)
    );
  }

  return getProfile(userId, sessionRole);
}