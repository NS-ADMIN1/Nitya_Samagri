// src/modules/health/health.rules.ts
//
// Plain rules for the deep health check (health.routes.ts): who may see it,
// how a failure is worded and how the overall result is worked out. No
// database or network here, so every rule can be tested on its own.
import crypto from "crypto";

export type CheckResult = {
  name: string;
  status: "ok" | "fail" | "skipped";
  critical: boolean; // a failed critical check makes the whole result "unhealthy" (503)
  latencyMs?: number;
  message?: string;
  /** When this result was measured (the slow outside checks are reused for a short while). */
  checkedAt?: string;
};

export type OverallStatus = "healthy" | "degraded" | "unhealthy";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * True for a request made on the API's own machine or container, e.g.
 * `docker exec <api> node -e 'fetch("http://localhost:4000/...")'`, which is
 * how the manual GitHub tools ask.
 *
 * `remoteAddress` must be the address of the TCP connection itself
 * (req.socket.remoteAddress), never req.ip: a visitor can type any
 * X-Forwarded-For they like, but cannot fake where the connection comes
 * from. A request that carries X-Forwarded-For came through a proxy, so it
 * is never counted as local even if that proxy runs on the same machine.
 */
export function isLocalRequest(remoteAddress: string | undefined, forwardedFor: unknown): boolean {
  if (forwardedFor !== undefined && forwardedFor !== "") return false;
  return !!remoteAddress && LOOPBACK.has(remoteAddress);
}

/** A monitor token shorter than this is too easy to guess, so it is treated as not set. */
export const MIN_TOKEN_LENGTH = 24;

/** True when a monitor token is configured and long enough to be used. */
export function tokenUsable(expected: string | undefined): expected is string {
  return !!expected && expected.length >= MIN_TOKEN_LENGTH;
}

/** Compares a given token with the expected one without leaking how much of it matched. */
export function tokenMatches(given: unknown, expected: string | undefined): boolean {
  if (!tokenUsable(expected) || typeof given !== "string" || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * The reason inside whatever a failed check threw. Razorpay's library does
 * not throw an Error: it rejects with { statusCode, error: { description } },
 * which used to show up as a failure with no reason at all.
 */
export function failureReason(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const e = err as { message?: unknown; description?: unknown; statusCode?: unknown; error?: { description?: unknown } };
    const text = [e.error?.description, e.description, e.message].find((v) => typeof v === "string" && v) as
      | string
      | undefined;
    const code = typeof e.statusCode === "number" ? `HTTP ${e.statusCode}` : "";
    if (text) return code ? `${text} (${code})` : text;
    if (code) return code;
  }
  return "failed without a reason";
}

export function overallStatus(results: CheckResult[]): OverallStatus {
  if (results.some((r) => r.critical && r.status === "fail")) return "unhealthy";
  if (results.some((r) => r.status === "fail")) return "degraded";
  return "healthy";
}

/**
 * Runs a slow check at most once per `ttlMs`: callers inside that time get
 * the last result, and callers that arrive while it is running share the
 * same run. So however often the page is opened, Firebase and Razorpay are
 * asked at most once per `ttlMs`.
 */
export function remembered<T>(run: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let last: { at: number; value: T } | null = null;
  let running: Promise<T> | null = null;

  return () => {
    if (last && now() - last.at < ttlMs) return Promise.resolve(last.value);
    if (running) return running;

    running = run()
      .then((value) => {
        last = { at: now(), value };
        return value;
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
}
