import { failureReason, isLocalRequest, overallStatus, remembered, tokenMatches } from "../../src/modules/health/health.rules";

describe("health check: who counts as a local request", () => {
  it.each(["127.0.0.1", "::1", "::ffff:127.0.0.1"])("accepts a direct connection from %s", (address) => {
    expect(isLocalRequest(address, undefined)).toBe(true);
  });

  it("refuses a connection from another machine or container", () => {
    expect(isLocalRequest("172.18.0.5", undefined)).toBe(false);
    expect(isLocalRequest("203.0.113.9", undefined)).toBe(false);
    expect(isLocalRequest(undefined, undefined)).toBe(false);
  });

  it("refuses anything that came through a proxy, even one on the same machine", () => {
    expect(isLocalRequest("127.0.0.1", "203.0.113.9")).toBe(false);
    expect(isLocalRequest("127.0.0.1", "127.0.0.1")).toBe(false);
    expect(isLocalRequest("::1", ["203.0.113.9"])).toBe(false);
  });
});

describe("health check: monitor token", () => {
  const secret = "a-long-random-monitor-token-123456";

  it("accepts only the exact token", () => {
    expect(tokenMatches(secret, secret)).toBe(true);
    expect(tokenMatches(secret + "x", secret)).toBe(false);
    expect(tokenMatches(secret.slice(0, -1), secret)).toBe(false);
  });

  it("is closed when no token is configured", () => {
    expect(tokenMatches("anything", undefined)).toBe(false);
    expect(tokenMatches("", "")).toBe(false);
    expect(tokenMatches(undefined, "")).toBe(false);
  });

  it("is closed when the configured token is too short to be safe", () => {
    expect(tokenMatches("short-token", "short-token")).toBe(false);
    expect(tokenMatches("x".repeat(23), "x".repeat(23))).toBe(false);
    expect(tokenMatches("x".repeat(24), "x".repeat(24))).toBe(true);
  });

  it("ignores a missing or repeated header", () => {
    expect(tokenMatches(undefined, secret)).toBe(false);
    expect(tokenMatches([secret, secret], secret)).toBe(false);
  });
});

describe("health check: failure reasons", () => {
  it("reads a normal Error", () => {
    expect(failureReason(new Error("timed out after 5000ms"))).toBe("timed out after 5000ms");
  });

  it("reads what Razorpay's library rejects with", () => {
    expect(failureReason({ statusCode: 401, error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } })).toBe(
      "Authentication failed (HTTP 401)"
    );
  });

  it("never comes back empty", () => {
    expect(failureReason({ statusCode: 502 })).toBe("HTTP 502");
    expect(failureReason({})).toBe("failed without a reason");
    expect(failureReason(undefined)).toBe("failed without a reason");
    expect(failureReason("plain text")).toBe("plain text");
  });
});

describe("health check: overall status", () => {
  const ok = { name: "a", status: "ok" as const, critical: true };

  it("is healthy when nothing failed", () => {
    expect(overallStatus([ok, { name: "b", status: "skipped", critical: false }])).toBe("healthy");
  });

  it("is degraded when only a non-critical check failed", () => {
    expect(overallStatus([ok, { name: "redis", status: "fail", critical: false }])).toBe("degraded");
  });

  it("is unhealthy when a critical check failed", () => {
    expect(overallStatus([ok, { name: "mongodb", status: "fail", critical: true }])).toBe("unhealthy");
  });
});

describe("health check: slow checks are reused for a short while", () => {
  it("runs once inside the time window and again after it", async () => {
    let clock = 1_000;
    const run = jest.fn(async () => `result at ${clock}`);
    const check = remembered(run, 30_000, () => clock);

    expect(await check()).toBe("result at 1000");
    clock += 29_000;
    expect(await check()).toBe("result at 1000");
    expect(run).toHaveBeenCalledTimes(1);

    clock += 2_000;
    expect(await check()).toBe("result at 32000");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("shares one run between callers that arrive together", async () => {
    let finish: (value: string) => void = () => undefined;
    const run = jest.fn(() => new Promise<string>((resolve) => (finish = resolve)));
    const check = remembered(run, 30_000);

    const first = check();
    const second = check();
    finish("done");

    expect(await first).toBe("done");
    expect(await second).toBe("done");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not remember a run that threw", async () => {
    const run = jest.fn<Promise<string>, []>().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("fine");
    const check = remembered(run, 30_000);

    await expect(check()).rejects.toThrow("boom");
    expect(await check()).toBe("fine");
  });
});
