// src/modules/health/health.routes.ts
//
// Deep health check — unlike GET /health (which only confirms the Express
// process itself is alive), this actually exercises every external
// dependency: MongoDB, Redis, Firebase Admin, Razorpay, and JWT secret
// config. Each check is independent and time-boxed, so one dead service
// can't hang or crash the whole response.
//
// GET /api/v1/system/health          → summary, 200 if all healthy, 503 if any critical check fails
// GET /api/v1/system/health?verbose=1 → adds latency + the reason of each failure
//
// This page is NOT public. It logs in to Firebase and Razorpay with the
// store's own keys and says which service is down, so only these may see it:
//   1. a request made on the API's own machine/container (how the manual
//      GitHub tools ask: `docker exec <api> node -e 'fetch("http://localhost:4000/…")'`)
//   2. staff signed in to the admin panel who hold "settings.manage"
//      (the super admin always does)
//   3. a monitor that sends the secret from HEALTH_CHECK_TOKEN in the
//      X-Health-Token header (off until that variable is set)
// Everyone else gets 401 and nothing is checked. Uptime monitors that only
// need "is the API up?" should use the public GET /health instead.
//
// The two outside calls (Firebase, Razorpay) are made at most once every
// 30 seconds however often the page is opened; MongoDB and Redis are asked
// every time. It never returns secret values.

import { Router, Request, Response } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Razorpay from "razorpay";
import { redis } from "../../config/redis";
import { NOT_A_REPLICA_SET, supportsTransactions } from "../../config/database";
import { env } from "../../config/env";
import { hasRole, isStaffRole } from "../../utils/roles";
import { firebaseAdmin } from "../../config/firebase";
import { effectivePermissions } from "../../config/permissions";
import { User } from "../../database/models/User";
import { asyncHandler } from "../../middlewares/async.middleware";
import { AppError } from "../../utils/AppError";
import { logger } from "../../utils/logger";
import {
  CheckResult,
  MIN_TOKEN_LENGTH,
  failureReason,
  isLocalRequest,
  overallStatus,
  remembered,
  tokenMatches,
  tokenUsable,
} from "./health.rules";

const router = Router();

const HEALTH_PERMISSION = "settings.manage";
const OUTSIDE_CHECK_TTL_MS = 30_000;

if (env.HEALTH_CHECK_TOKEN && !tokenUsable(env.HEALTH_CHECK_TOKEN)) {
  logger.warn(
    `HEALTH_CHECK_TOKEN is shorter than ${MIN_TOKEN_LENGTH} characters, so it is ignored: monitors cannot read /api/v1/system/health with it.`
  );
}

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const start = Date.now();
  const value = await fn();
  return { ms: Date.now() - start, value };
}

// Every check gets a hard timeout so one hanging dependency can't hang the
// whole endpoint — a monitor waiting 30s+ for a health check is worse than
// a fast, honest "fail".
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms)),
  ]);
}

const failed = (name: string, critical: boolean, err: unknown): CheckResult => ({
  name,
  status: "fail",
  critical,
  message: failureReason(err),
});

async function checkMongo(): Promise<CheckResult> {
  try {
    const { ms } = await timed(async () => {
      if (mongoose.connection.readyState !== 1) throw new Error("not connected");
      // ping is cheap and doesn't touch real data
      await withTimeout(mongoose.connection.db!.admin().ping(), 3000);
      // Orders and payments use transactions, which need a replica set —
      // a plain single server answers the ping but cannot take an order.
      if (!(await withTimeout(supportsTransactions(), 3000))) throw new Error(NOT_A_REPLICA_SET);
    });
    return { name: "mongodb", status: "ok", critical: true, latencyMs: ms };
  } catch (err) {
    return failed("mongodb", true, err);
  }
}

async function checkRedis(): Promise<CheckResult> {
  try {
    const { ms } = await timed(() => withTimeout(redis.ping(), 3000));
    return { name: "redis", status: "ok", critical: false, latencyMs: ms };
  } catch (err) {
    return failed("redis", false, err);
  }
}

async function checkFirebase(): Promise<CheckResult> {
  const checkedAt = new Date().toISOString();
  try {
    const { ms } = await timed(async () => {
      // listUsers(1) is a real authenticated, read-only call to the Firebase
      // Admin API — it proves the service-account credentials and project ID work.
      await withTimeout(firebaseAdmin.auth().listUsers(1), 5000);
    });
    return { name: "firebase", status: "ok", critical: true, latencyMs: ms, checkedAt };
  } catch (err) {
    return { ...failed("firebase", true, err), checkedAt };
  }
}

async function checkRazorpay(): Promise<CheckResult> {
  const checkedAt = new Date().toISOString();
  try {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      return { ...failed("razorpay", true, "RAZORPAY_KEY_ID/SECRET not set"), checkedAt };
    }
    const client = new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
    const { ms } = await timed(() =>
      // Cheapest authenticated, read-only call: list 1 payment. Proves the
      // key pair is valid and not just non-empty.
      withTimeout(client.payments.all({ count: 1 }), 5000)
    );
    return { name: "razorpay", status: "ok", critical: true, latencyMs: ms, checkedAt };
  } catch (err) {
    return { ...failed("razorpay", true, err), checkedAt };
  }
}

// Asked at most once per 30 seconds, whoever opens the page and however often.
const firebaseCheck = remembered(checkFirebase, OUTSIDE_CHECK_TTL_MS);
const razorpayCheck = remembered(checkRazorpay, OUTSIDE_CHECK_TTL_MS);

async function checkJwtConfig(): Promise<CheckResult> {
  // No network call possible/needed here — env.ts already zod-validates
  // JWT_SECRET/JWT_REFRESH_SECRET are present and >=32 chars at boot, so if
  // the process is running at all, this is structurally guaranteed true.
  // Kept as an explicit check anyway so it shows up in the same report
  // instead of being an invisible assumption.
  const ok = env.JWT_SECRET?.length >= 32 && env.JWT_REFRESH_SECRET?.length >= 32;
  return { name: "jwt_config", status: ok ? "ok" : "fail", critical: true };
}

/** Stops everyone except the three callers listed at the top of this file. */
async function assertMaySeeHealth(req: Request): Promise<void> {
  if (isLocalRequest(req.socket.remoteAddress, req.headers["x-forwarded-for"])) return;
  if (tokenMatches(req.headers["x-health-token"], env.HEALTH_CHECK_TOKEN)) return;

  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Sign in to the admin panel to see the system health check.", 401);
  }
  let userId: string;
  let sessionRole: string;
  try {
    const decoded = jwt.verify(header.split(" ")[1], env.JWT_SECRET, { algorithms: ["HS256"] }) as { userId: string; role?: string };
    userId = decoded.userId;
    sessionRole = decoded.role ?? "";
  } catch {
    throw new AppError("Invalid or expired token", 401);
  }

  // Same rule as requirePermission(): read from the database on each request,
  // so a removed permission or a blocked member is stopped straight away.
  const user = await User.findById(userId).select("role roles permissions status").lean();
  // The token must be an admin-panel (staff) session the account still holds.
  if (!user || user.status !== "active" || !isStaffRole(sessionRole) || !hasRole(user, sessionRole)) {
    throw new AppError("Access denied", 403);
  }
  if (!effectivePermissions({ role: sessionRole, permissions: user.permissions }).includes(HEALTH_PERMISSION)) {
    throw new AppError(`Access denied. Missing permission: ${HEALTH_PERMISSION}`, 403);
  }
}

router.get(
  "/health",
  asyncHandler(async (req: Request, res: Response) => {
    await assertMaySeeHealth(req);
    const verbose = req.query.verbose === "1";

    const results = await Promise.all([
      checkMongo(),
      checkRedis(),
      firebaseCheck(),
      razorpayCheck(),
      checkJwtConfig(),
    ]);

    const status = overallStatus(results);
    const failures = results.filter((r) => r.status === "fail").map((f) => f.name);
    if (status === "unhealthy") {
      logger.error("Deep health check: unhealthy", { failures });
    } else if (status === "degraded") {
      logger.warn("Deep health check: degraded", { failures });
    }

    res.status(status === "unhealthy" ? 503 : 200).json({
      status,
      timestamp: new Date().toISOString(),
      checks: results.map((r) => (verbose ? r : { name: r.name, status: r.status, critical: r.critical })),
    });
  })
);

export default router;