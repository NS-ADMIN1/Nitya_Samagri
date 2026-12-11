import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../../src/app";

// These only exercise the validate() middleware in front of each route —
// invalid input is rejected before the handler ever touches Mongo or Redis,
// so no database/cache needs to be running for these to pass.

describe("POST /api/v1/auth/register", () => {
  it("rejects a non-Indian phone number with 400", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Test User",
      phone: "1234567890",
      password: "password123",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "phone" })])
    );
  });

  it("rejects a password shorter than 8 characters with 400", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Test User",
      phone: "+919876543210",
      password: "short",
    });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "password" })])
    );
  });

  it("rejects a missing name with 400", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      phone: "+919876543210",
      password: "password123",
    });

    expect(res.status).toBe(400);
  });

  it("rejects a sign-up with neither the mobile nor the email verified", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Test User",
      phone: "+919876543210",
      email: "test@example.com",
      password: "password123",
    });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "verification" })])
    );
  });

  it("rejects an email proof without the email address", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Test User",
      phone: "+919876543210",
      password: "password123",
      emailToken: "some-token",
    });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "email" })])
    );
  });
});

describe("POST /api/v1/auth/email-otp", () => {
  it("rejects sending a code to an invalid email with 400", async () => {
    const res = await request(app).post("/api/v1/auth/email-otp/send").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
  });

  it("rejects a code that is not 6 digits with 400", async () => {
    const res = await request(app)
      .post("/api/v1/auth/email-otp/verify")
      .send({ email: "test@example.com", code: "12ab" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "code" })])
    );
  });
});

describe("POST /api/v1/auth/register without a password (OTP-only accounts)", () => {
  it("does not ask for a password", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Test User",
      phone: "+919876543210",
    });

    // Still refused — nothing was verified — but not because of the password.
    expect(res.status).toBe(400);
    expect(res.body.errors).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "password" })])
    );
  });
});

describe("POST /api/v1/auth/email-login", () => {
  it("rejects sending a login code to an invalid email with 400", async () => {
    const res = await request(app).post("/api/v1/auth/email-login/send").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
  });

  it("rejects a login code that is not 6 digits with 400", async () => {
    const res = await request(app)
      .post("/api/v1/auth/email-login/verify")
      .send({ email: "test@example.com", code: "12ab" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "code" })])
    );
  });
});

describe("POST /api/v1/auth/login (removed — no password login)", () => {
  it("no longer exists", async () => {
    const res = await request(app).post("/api/v1/auth/login").send({
      email: "admin@adminns.in",
      password: "whatever",
    });

    expect(res.status).toBe(404);
  });
});

describe("POST /api/v1/auth/staff/email-code (admin panel sign-in)", () => {
  it("refuses an email outside @nityasamagri.in / @adminns.in", async () => {
    const res = await request(app).post("/api/v1/auth/staff/email-code/send").send({ email: "someone@gmail.com" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "email" })])
    );
  });

  it("refuses a lookalike domain", async () => {
    const res = await request(app).post("/api/v1/auth/staff/email-code/send").send({ email: "x@evil-adminns.in" });
    expect(res.status).toBe(400);
  });

  it("refuses a code that is not 6 digits", async () => {
    const res = await request(app)
      .post("/api/v1/auth/staff/email-code/verify")
      .send({ email: "staff@nityasamagri.in", code: "12ab" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "code" })])
    );
  });

  it("refuses a verify for a non-staff email", async () => {
    const res = await request(app)
      .post("/api/v1/auth/staff/email-code/verify")
      .send({ email: "someone@gmail.com", code: "123456" });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/auth/staff/otp/verify (admin panel mobile OTP)", () => {
  it("refuses a request without an idToken", async () => {
    const res = await request(app).post("/api/v1/auth/staff/otp/verify").send({});
    expect(res.status).toBe(400);
  });
});
describe("POST /api/v1/auth/me/email/code and /verify (changing an email)", () => {
  const token = jwt.sign({ userId: "65f1c0a2b3c4d5e6f7a8b9c0", role: "customer" }, process.env.JWT_SECRET as string, {
    expiresIn: "5m",
  });

  it.each(["/api/v1/auth/me/email/code", "/api/v1/auth/me/email/verify"])("refuses %s without a sign-in", async (path) => {
    const res = await request(app).post(path).send({ email: "new@example.com", code: "123456" });
    expect(res.status).toBe(401);
  });

  it("rejects an address that is not an email", async () => {
    const res = await request(app)
      .post("/api/v1/auth/me/email/code")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "email" })]));
  });

  it("rejects a code that is not 6 digits", async () => {
    const res = await request(app)
      .post("/api/v1/auth/me/email/verify")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: "new@example.com", code: "12ab" });

    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "code" })]));
  });
});
