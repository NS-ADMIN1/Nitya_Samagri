import jwt from "jsonwebtoken";
import request from "supertest";

// Razorpay's library is replaced so no test ever calls Razorpay. It rejects
// the way the real one does for a wrong key pair: with a plain object, not
// an Error.
const paymentsAll = jest.fn();
jest.mock("razorpay", () =>
  jest.fn().mockImplementation(() => ({
    payments: { all: paymentsAll },
    orders: {},
    refunds: {},
  }))
);

import app from "../../src/app";
import { env } from "../../src/config/env";
import { firebaseAdmin } from "../../src/config/firebase";
import { User } from "../../src/database/models/User";

// Who may open the deep health check, GET /api/v1/system/health.
//
// Supertest connects straight to the app from this machine, which is how the
// server's own tools ask. A visitor from the internet always arrives through
// Nginx, which adds X-Forwarded-For — the tests add that header to stand in
// for a visitor.

const URL = "/api/v1/system/health";
const VISITOR = { "X-Forwarded-For": "203.0.113.9" };
const MONITOR_TOKEN = "monitor-token-for-tests-0123456789";

const tokenFor = (role: string, secret = process.env.JWT_SECRET as string) =>
  jwt.sign({ userId: "65f1c0a2b3c4d5e6f7a8b9c0", role }, secret, { expiresIn: "5m" });

/** What the database would answer for the signed-in person. */
function accountIs(account: { role: string; status?: string; permissions?: string[] } | null) {
  const found = account ? { status: "active", ...account } : null;
  return jest
    .spyOn(User, "findById")
    .mockReturnValue({ select: () => ({ lean: async () => found }) } as unknown as ReturnType<typeof User.findById>);
}

// The Firebase check asks for each configured Identity Platform tenant.
const getTenant = jest.fn();

beforeEach(() => {
  (env as { HEALTH_CHECK_TOKEN?: string }).HEALTH_CHECK_TOKEN = undefined;
  jest
    .spyOn(firebaseAdmin, "auth")
    .mockReturnValue({ tenantManager: () => ({ getTenant }) } as unknown as ReturnType<typeof firebaseAdmin.auth>);
  getTenant.mockResolvedValue({ tenantId: "test-website" });
  paymentsAll.mockRejectedValue({ statusCode: 401, error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
});

afterEach(() => jest.restoreAllMocks());

describe("GET /api/v1/system/health — visitors are kept out", () => {
  it("refuses a visitor and checks nothing", async () => {
    const res = await request(app).get(URL).set(VISITOR);

    expect(res.status).toBe(401);
    expect(res.body.checks).toBeUndefined();
    expect(getTenant).not.toHaveBeenCalled();
    expect(paymentsAll).not.toHaveBeenCalled();
  });

  it("refuses a visitor who asks for the details", async () => {
    const res = await request(app).get(`${URL}?verbose=1`).set(VISITOR);
    expect(res.status).toBe(401);
    expect(JSON.stringify(res.body)).not.toMatch(/razorpay|firebase|mongodb/i);
  });

  it("refuses a token signed with the wrong key", async () => {
    const res = await request(app)
      .get(URL)
      .set(VISITOR)
      .set("Authorization", `Bearer ${tokenFor("super_admin", "not-the-real-secret-at-least-32-characters")}`);
    expect(res.status).toBe(401);
  });

  it("refuses a signed-in customer", async () => {
    accountIs({ role: "customer" });
    const res = await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor("customer")}`);
    expect(res.status).toBe(403);
    expect(paymentsAll).not.toHaveBeenCalled();
  });

  it.each(["support", "warehouse", "order_manager", "admin"])("refuses %s staff, who do not manage settings", async (role) => {
    accountIs({ role });
    const res = await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor(role)}`);
    expect(res.status).toBe(403);
    expect(paymentsAll).not.toHaveBeenCalled();
  });

  it("refuses a blocked super admin and a deleted account", async () => {
    accountIs({ role: "super_admin", status: "blocked" });
    expect((await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor("super_admin")}`)).status).toBe(403);

    accountIs(null);
    expect((await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor("super_admin")}`)).status).toBe(403);
  });

  it("keeps the monitor door shut until a token is configured", async () => {
    const res = await request(app).get(URL).set(VISITOR).set("X-Health-Token", MONITOR_TOKEN);
    expect(res.status).toBe(401);
  });

  it("refuses a wrong monitor token", async () => {
    (env as { HEALTH_CHECK_TOKEN?: string }).HEALTH_CHECK_TOKEN = MONITOR_TOKEN;
    const res = await request(app).get(URL).set(VISITOR).set("X-Health-Token", "wrong-token-wrong-token-wrong");
    expect(res.status).toBe(401);
  });
});

describe("GET /api/v1/system/health — who gets the report", () => {
  it("answers the server's own tools, with the reason Razorpay gave", async () => {
    const res = await request(app).get(`${URL}?verbose=1`);

    // MongoDB is not connected in tests and Razorpay refuses the fake keys.
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("unhealthy");
    const byName = Object.fromEntries(res.body.checks.map((c: { name: string }) => [c.name, c]));
    expect(Object.keys(byName).sort()).toEqual(["firebase", "jwt_config", "mongodb", "razorpay", "redis"]);
    expect(byName.firebase.status).toBe("ok");
    expect(byName.razorpay).toMatchObject({ status: "fail", message: "Authentication failed (HTTP 401)" });
    expect(byName.mongodb).toMatchObject({ status: "fail", message: "not connected" });
  });

  it("answers the super admin and staff who manage settings", async () => {
    accountIs({ role: "super_admin" });
    const boss = await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor("super_admin")}`);
    expect(boss.body.checks).toHaveLength(5);

    accountIs({ role: "admin", permissions: ["orders.view", "settings.manage"] });
    const member = await request(app).get(URL).set(VISITOR).set("Authorization", `Bearer ${tokenFor("admin")}`);
    expect(member.body.checks).toHaveLength(5);
  });

  it("answers a monitor that sends the configured token", async () => {
    (env as { HEALTH_CHECK_TOKEN?: string }).HEALTH_CHECK_TOKEN = MONITOR_TOKEN;
    const res = await request(app).get(URL).set(VISITOR).set("X-Health-Token", MONITOR_TOKEN);
    expect(res.body.checks).toHaveLength(5);
  });

  it("gives the short report without reasons unless details are asked for", async () => {
    const res = await request(app).get(URL);
    for (const check of res.body.checks) {
      expect(Object.keys(check).sort()).toEqual(["critical", "name", "status"]);
    }
  });

  it("does not ask Firebase and Razorpay again inside the same half minute", async () => {
    // The reports above already asked both services once. Three more
    // reports straight after must reuse those answers.
    await request(app).get(URL);
    await request(app).get(URL);
    await request(app).get(`${URL}?verbose=1`);

    expect(getTenant.mock.calls.length + paymentsAll.mock.calls.length).toBe(0);
  });
});
