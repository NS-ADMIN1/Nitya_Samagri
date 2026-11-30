import request from "supertest";
import app from "../../src/app";
import { CustomerOtpVerifySchema, RegisterSchema } from "../../src/modules/auth/auth.schema";

// Like auth.validation.test.ts, these only exercise the checks in front of
// each route, so no database or cache needs to be running.

describe("Pandit Dashboard sign-in", () => {
  it("rejects an invalid email with 400", async () => {
    const res = await request(app).post("/api/v1/auth/pandit/email-code/send").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "email" })]));
  });

  it("rejects a code that isn't 6 digits with 400", async () => {
    const res = await request(app)
      .post("/api/v1/auth/pandit/email-code/verify")
      .send({ email: "pandit@example.com", code: "12" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "code" })]));
  });

  it("rejects a phone sign-in without the OTP token with 400", async () => {
    const res = await request(app).post("/api/v1/auth/pandit/otp/verify").send({});
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "idToken" })]));
  });
});

describe("a referral code sent with a customer sign-up", () => {
  const signUp = { name: "Asha Sharma", phone: "+919876543210", idToken: "token" };

  it("is kept when it looks right", () => {
    const parsed = RegisterSchema.parse({ ...signUp, referral: { code: "NSP1042", source: "qr" } });
    expect(parsed.referral).toEqual({ code: "NSP1042", source: "qr" });
  });

  it("counts as a shared link when no source is given", () => {
    const parsed = CustomerOtpVerifySchema.parse({ idToken: "token", referral: { code: "NSP-1042" } });
    expect(parsed.referral).toEqual({ code: "NSP-1042", source: "link" });
  });

  it("is dropped, never failing the sign-up, when it is malformed", () => {
    const parsed = RegisterSchema.safeParse({ ...signUp, referral: { code: 42, source: "poster" } });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.referral).toBeUndefined();
  });
});
