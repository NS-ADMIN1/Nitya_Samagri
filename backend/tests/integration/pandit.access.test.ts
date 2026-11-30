import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../../src/app";

// Who may use the Pandit Dashboard API. Like the other integration tests,
// these stop before the database: the token and role checks run first.
//
// "A Pandit sees only their own data" holds by design and needs no test
// here: no /pandit route takes a Pandit or customer id from the request —
// every handler reads req.user.userId (see pandit.controller.ts).

const tokenFor = (role: string, secret = process.env.JWT_SECRET as string) =>
  jwt.sign({ userId: "65f1c0a2b3c4d5e6f7a8b9c0", role }, secret, { expiresIn: "5m" });

const DASHBOARD_ROUTES = [
  "/api/v1/pandit/me",
  "/api/v1/pandit/dashboard",
  "/api/v1/pandit/commissions",
  "/api/v1/pandit/orders",
  "/api/v1/pandit/referrals",
  "/api/v1/pandit/earnings",
  "/api/v1/pandit/payouts",
  "/api/v1/pandit/qr/code.svg",
  "/api/v1/pandit/profile",
  "/api/v1/pandit/payout-methods",
  "/api/v1/pandit/notifications",
];

describe("Pandit Dashboard API access", () => {
  it.each(DASHBOARD_ROUTES)("refuses %s without a sign-in", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(401);
  });

  it("refuses a token signed with the wrong key", async () => {
    const res = await request(app)
      .get("/api/v1/pandit/me")
      .set("Authorization", `Bearer ${tokenFor("pandit", "not-the-real-secret-at-least-32-characters")}`);
    expect(res.status).toBe(401);
  });

  it.each(["customer", "admin", "super_admin", "order_manager", "support"])("refuses a signed-in %s", async (role) => {
    const res = await request(app).get("/api/v1/pandit/me").set("Authorization", `Bearer ${tokenFor(role)}`);
    expect(res.status).toBe(403);
  });

  it("refuses a withdrawal from a customer before looking at the amount", async () => {
    const res = await request(app)
      .post("/api/v1/pandit/payouts/withdraw")
      .set("Authorization", `Bearer ${tokenFor("customer")}`)
      .send({ amount: 1000, methodId: "65f1c0a2b3c4d5e6f7a8b9c0" });
    expect(res.status).toBe(403);
  });
});

describe("Super Admin Pandit API access", () => {
  // Staff permissions are read from the database, so only the sign-in check runs here.
  it.each([
    ["get", "/api/v1/admin/pandits"],
    ["post", "/api/v1/admin/pandits"],
    ["get", "/api/v1/admin/pandits/verifications"],
    ["get", "/api/v1/admin/pandits/payouts"],
    ["post", "/api/v1/admin/pandits/payouts/run"],
    ["get", "/api/v1/admin/pandits/payout-methods/65f1c0a2b3c4d5e6f7a8b9c0"],
    ["patch", "/api/v1/admin/pandits/program"],
  ] as const)("refuses %s %s without a sign-in", async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
  });
});

describe("public referral routes", () => {
  it("checks the code the storefront sends", async () => {
    const res = await request(app).post("/api/v1/referrals/visit").send({ code: "x", source: "poster" });
    expect(res.status).toBe(400);
  });

  it("sends an email link without a token back to the dashboard", async () => {
    const res = await request(app).get("/api/v1/pandit/email/confirm");
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/\/profile\?email=expired$/);
  });
});
