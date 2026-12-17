// src/config/firebase.ts
//
// Firebase Admin SDK — used for phone OTP verification (Firebase Auth
// sends the OTP SMS client-side from the Next.js apps; this backend only
// verifies the ID token the client gets back) and available for push
// notifications later. Required in all environments — see env.ts.
//
// Multi-tenancy (Identity Platform): customers, Pandits and staff sign in to
// separate tenants of the same project. Every caller of verifyOtpToken names
// the tenant its route expects, and a token from any other tenant is refused.

import admin from "firebase-admin";
import { env } from "./env";
import { logger } from "../utils/logger";
import { AppError } from "../utils/AppError";
import { tenantIdFor, tokenCheckFor, type OtpTenant } from "./firebase.tenants";

export const firebaseAdmin = admin.initializeApp({
  credential: admin.credential.cert({
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    // .env files store the key with literal \n — turn them back into real newlines
    privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
  }),
});

logger.info(`Firebase Admin initialized for project "${env.FIREBASE_PROJECT_ID}"`);

// A service-account email looks like name@<project-id>.iam.gserviceaccount.com.
// If that project differs from FIREBASE_PROJECT_ID, the backend credentials
// were mixed from two Firebase projects — flag it at startup.
const serviceAccountProject = env.FIREBASE_CLIENT_EMAIL.match(/@([^.]+)\.iam\.gserviceaccount\.com$/)?.[1];
if (serviceAccountProject && serviceAccountProject !== env.FIREBASE_PROJECT_ID) {
  logger.error(
    `Firebase config mismatch: FIREBASE_CLIENT_EMAIL belongs to project "${serviceAccountProject}" ` +
      `but FIREBASE_PROJECT_ID is "${env.FIREBASE_PROJECT_ID}". Phone OTP logins will fail.`
  );
}

/**
 * Reads a few non-secret claims from an ID token WITHOUT verifying it, only
 * so a rejected token can be explained in the logs (which Firebase project
 * issued it, and whether the server clock disagrees with its times).
 * Never trust these values for anything else.
 */
function peekTokenClaims(idToken: string): { aud?: string; iss?: string; iat?: number; exp?: number; tenant?: string } {
  try {
    const payload = idToken.split(".")[1];
    if (!payload) return {};
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const tenant = typeof claims.firebase?.tenant === "string" ? claims.firebase.tenant : undefined;
    return { aud: claims.aud, iss: claims.iss, iat: claims.iat, exp: claims.exp, tenant };
  } catch {
    return {};
  }
}

/**
 * Verifies a Firebase phone-auth ID token (sent by the client after the
 * user completes OTP verification) and returns the verified phone number.
 * `tenant` is the sign-in door the token was sent to; the token must come
 * from that door's Identity Platform tenant (see firebase.tenants.ts).
 * Throws AppError(401) on any invalid/expired/wrong-tenant token, and logs
 * the real reason so the cause can be found from the server logs.
 */
export async function verifyOtpToken(
  idToken: string,
  tenant: OtpTenant
): Promise<{ phone: string; firebaseUid: string }> {
  const expectedTenantId = tenantIdFor(tenant, env);
  const tokenTenant = peekTokenClaims(idToken).tenant;
  const check = tokenCheckFor(tokenTenant, expectedTenantId, env.FIREBASE_ACCEPT_PROJECT_TOKENS);

  if (check === "reject") {
    logger.warn("Firebase ID token from the wrong tenant refused", {
      door: tenant,
      expectedTenant: expectedTenantId,
      tokenTenant: tokenTenant ?? "(none: project-level user list)",
    });
    throw new AppError("Invalid or expired OTP token", 401);
  }

  try {
    const decoded =
      check === "tenant"
        ? await admin.auth().tenantManager().authForTenant(expectedTenantId).verifyIdToken(idToken)
        : await admin.auth().verifyIdToken(idToken);
    // A project-level check must really be a token with no tenant.
    if (check === "project" && decoded.firebase?.tenant) {
      throw new AppError("Invalid or expired OTP token", 401);
    }
    if (check === "project") {
      logger.info(`Phone OTP accepted from the project-level user list (changeover) at the ${tenant} door.`);
    }
    if (!decoded.phone_number) {
      throw new AppError("Token has no verified phone number", 401);
    }
    return { phone: decoded.phone_number, firebaseUid: decoded.uid };
  } catch (err) {
    if (err instanceof AppError) throw err;

    const claims = peekTokenClaims(idToken);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const projectMismatch = !!claims.aud && claims.aud !== env.FIREBASE_PROJECT_ID;

    logger.warn("Firebase ID token rejected", {
      door: tenant,
      expectedTenant: expectedTenantId,
      tokenTenant: claims.tenant,
      firebaseCode: (err as { code?: string })?.code,
      firebaseMessage: (err as Error)?.message,
      tokenProject: claims.aud,
      backendProject: env.FIREBASE_PROJECT_ID,
      projectMismatch,
      // Positive = token issued "in the future" by this server's clock
      // (server clock is behind); a large negative exp gap = really expired.
      issuedAtMinusNowSec: claims.iat !== undefined ? claims.iat - nowSeconds : undefined,
      expiresAtMinusNowSec: claims.exp !== undefined ? claims.exp - nowSeconds : undefined,
    });

    if (projectMismatch) {
      logger.error(
        `Phone OTP login blocked by config: the website's Firebase project is "${claims.aud}" but the ` +
          `backend's FIREBASE_PROJECT_ID is "${env.FIREBASE_PROJECT_ID}". Use the same project on both.`
      );
    }

    throw new AppError("Invalid or expired OTP token", 401);
  }
}