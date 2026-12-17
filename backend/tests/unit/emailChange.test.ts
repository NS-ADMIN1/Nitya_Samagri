gimport { mockRedisInstance } from "../mocks/ioredis.mock";

jest.mock("../../src/integrations/mail", () => ({ sendEmail: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../../src/database/models/User", () => ({ User: { findById: jest.fn(), exists: jest.fn() } }));

import { env } from "../../src/config/env";
import { User } from "../../src/database/models/User";
import { sendEmail } from "../../src/integrations/mail";
import { escapeHtml, maskEmail, profileEmailChange } from "../../src/modules/auth/auth.rules";
import { confirmEmailChange, sendEmailChangeCode, updateProfile } from "../../src/modules/auth/auth.service";

// A customer's email and the "Use Email-ID" login.
//
// A PROVEN email opens the account, so it may only ever be replaced by
// another proven email. These tests run the real service code against a
// stand-in account, an in-memory Redis and a mail box that records what
// would have been sent.

type Account = {
  _id: string;
  name: string;
  role: string;
  email?: string;
  emailVerified: boolean;
  save: jest.Mock;
  select: () => { lean: () => Promise<object> };
};

const findById = User.findById as unknown as jest.Mock;
const exists = User.exists as unknown as jest.Mock;
const mail = sendEmail as jest.Mock;

function account(fields: Partial<Account> = {}): Account {
  const doc: Account = {
    _id: "65f1c0a2b3c4d5e6f7a8b9c0",
    name: "Asha Verma",
    role: "customer",
    email: undefined,
    emailVerified: false,
    save: jest.fn().mockResolvedValue(undefined),
    // getProfile() reads the saved account back.
    select: () => ({ lean: async () => ({ name: doc.name, role: doc.role, email: doc.email, emailVerified: doc.emailVerified }) }),
    ...fields,
  };
  findById.mockReturnValue(doc);
  return doc;
}

/** The 6-digit code in the last email "sent" to this address. */
function codeSentTo(email: string): string {
  const sent = [...mail.mock.calls].reverse().find(([m]) => m.to === email);
  if (!sent) throw new Error(`no email was sent to ${email}`);
  return String(sent[0].subject).slice(0, 6);
}

let redisData: Record<string, string>;

beforeAll(() => {
  Object.assign(env, { GMAIL_USER: "store@example.com", GMAIL_APP_PASSWORD: "app-password" });
});

beforeEach(() => {
  redisData = {};
  mockRedisInstance.get.mockImplementation(async (key: string) => redisData[key] ?? null);
  mockRedisInstance.set.mockImplementation(async (key: string, value: string) => ((redisData[key] = value), "OK"));
  mockRedisInstance.setex.mockImplementation(async (key: string, _ttl: number, value: string) => ((redisData[key] = value), "OK"));
  mockRedisInstance.del.mockImplementation(async (...keys: string[]) => (keys.forEach((k) => delete redisData[k]), 1));
  mockRedisInstance.incr.mockImplementation(async (key: string) => {
    redisData[key] = String(Number(redisData[key] || 0) + 1);
    return Number(redisData[key]);
  });
  exists.mockResolvedValue(null);
  mail.mockResolvedValue(undefined);
});

describe("rules: what saving a profile may do with the email", () => {
  it("does nothing when the address is unchanged", () => {
    expect(profileEmailChange({ email: "asha@example.com", emailVerified: true }, "asha@example.com")).toBe("same");
    expect(profileEmailChange({ email: "asha@example.com", emailVerified: false }, "asha@example.com")).toBe("same");
  });

  it("asks for a code before a proven email is replaced", () => {
    expect(profileEmailChange({ email: "asha@example.com", emailVerified: true }, "other@example.com")).toBe("needs_code");
  });

  it("saves an address as unproven when the account has no proven email", () => {
    expect(profileEmailChange({ emailVerified: false }, "asha@example.com")).toBe("unproven");
    expect(profileEmailChange({ email: "typo@example.com", emailVerified: false }, "asha@example.com")).toBe("unproven");
    expect(profileEmailChange({ email: null, emailVerified: true }, "asha@example.com")).toBe("unproven");
  });

  it("hides most of an address and makes text safe for an email", () => {
    expect(maskEmail("ravi.kumar@gmail.com")).toBe("r•••@gmail.com");
    expect(maskEmail("not-an-email")).toBe("•••");
    expect(escapeHtml(`<b>"A" & 'B'</b>`)).toBe("&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;");
  });
});

describe("PATCH /auth/me — saving a profile", () => {
  it("refuses to replace a proven email, and leaves the account as it was", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });

    await expect(updateProfile(user._id, { email: "attacker@example.com" })).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("confirm the new address"),
    });
    expect(user.email).toBe("asha@example.com");
    expect(user.emailVerified).toBe(true);
    expect(user.save).not.toHaveBeenCalled();
  });

  it("saves a first email as not verified (a new mobile sign-up adding its email)", async () => {
    const user = account();
    const profile = await updateProfile(user._id, { name: "Asha V", email: "Asha@Example.com" });

    expect(user).toMatchObject({ name: "Asha V", email: "asha@example.com", emailVerified: false });
    expect(user.save).toHaveBeenCalledTimes(1);
    expect(profile).toMatchObject({ email: "asha@example.com", emailVerified: false });
  });

  it("lets an unproven email be corrected, still not verified", async () => {
    const user = account({ email: "typo@example.com", emailVerified: false });
    await updateProfile(user._id, { email: "asha@example.com" });
    expect(user).toMatchObject({ email: "asha@example.com", emailVerified: false });
  });

  it("keeps a proven email proven when the same address is sent again", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await updateProfile(user._id, { name: "Asha Verma", email: "ASHA@example.com" });
    expect(user).toMatchObject({ email: "asha@example.com", emailVerified: true });
    expect(user.save).toHaveBeenCalledTimes(1);
  });

  it("still lets a customer with a proven email change only their name", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await updateProfile(user._id, { name: "Asha K Verma" });
    expect(user).toMatchObject({ name: "Asha K Verma", email: "asha@example.com", emailVerified: true });
  });

  it("refuses an address that another account uses", async () => {
    const user = account();
    exists.mockResolvedValue({ _id: "someone-else" });
    await expect(updateProfile(user._id, { email: "taken@example.com" })).rejects.toMatchObject({ statusCode: 409 });
    expect(user.save).not.toHaveBeenCalled();
  });

  it("turns a last-moment clash on the email into the same answer", async () => {
    const user = account();
    user.save.mockRejectedValue(Object.assign(new Error("E11000 duplicate key"), { code: 11000 }));
    await expect(updateProfile(user._id, { email: "taken@example.com" })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("keeps staff emails fixed", async () => {
    const user = account({ role: "support", email: "neha@nityasamagri.in", emailVerified: true });
    await expect(updateProfile(user._id, { email: "neha@gmail.com" })).rejects.toMatchObject({ statusCode: 403 });
    expect(user.save).not.toHaveBeenCalled();
  });
});

describe("POST /auth/me/email/code — asking for a code", () => {
  it("emails a code to the new address, kept apart from login codes", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");

    expect(mail).toHaveBeenCalledTimes(1);
    expect(mail.mock.calls[0][0].to).toBe("new@example.com");
    expect(codeSentTo("new@example.com")).toMatch(/^\d{6}$/);
    expect(redisData["change_email_otp:new@example.com"]).toBeDefined();
    expect(redisData["email_otp:new@example.com"]).toBeUndefined();
    // The code itself is never stored, only a fingerprint of it.
    expect(JSON.stringify(redisData)).not.toContain(codeSentTo("new@example.com"));
    expect(user.email).toBe("asha@example.com");
  });

  it("refuses an address another account uses, without sending anything", async () => {
    const user = account();
    exists.mockResolvedValue({ _id: "someone-else" });
    await expect(sendEmailChangeCode(user._id, "taken@example.com")).rejects.toMatchObject({ statusCode: 409 });
    expect(mail).not.toHaveBeenCalled();
  });

  it("says so when the address is already confirmed on the account", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await expect(sendEmailChangeCode(user._id, "asha@example.com")).rejects.toMatchObject({ statusCode: 400 });
    expect(mail).not.toHaveBeenCalled();
  });

  it("is not for staff or Pandits", async () => {
    account({ role: "admin", email: "amit@nityasamagri.in", emailVerified: true });
    await expect(sendEmailChangeCode("id", "amit@gmail.com")).rejects.toMatchObject({ statusCode: 403 });
    account({ role: "pandit", email: "pandit@example.com", emailVerified: true });
    await expect(sendEmailChangeCode("id", "other@example.com")).rejects.toMatchObject({ statusCode: 403 });
    expect(mail).not.toHaveBeenCalled();
  });
});

describe("POST /auth/me/email/verify — the code makes the change", () => {
  it("replaces a proven email only with the right code, and tells the old address", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");
    const code = codeSentTo("new@example.com");
    const wrong = code === "000000" ? "000001" : "000000";

    await expect(confirmEmailChange(user._id, { email: "new@example.com", code: wrong })).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(user).toMatchObject({ email: "asha@example.com", emailVerified: true });
    expect(user.save).not.toHaveBeenCalled();

    const profile = await confirmEmailChange(user._id, { email: "new@example.com", code });
    expect(user).toMatchObject({ email: "new@example.com", emailVerified: true });
    expect(profile).toMatchObject({ email: "new@example.com", emailVerified: true });

    const notice = mail.mock.calls.map(([m]) => m).find((m) => m.to === "asha@example.com");
    expect(notice.subject).toMatch(/was changed/);
    expect(notice.text).toContain("n•••@example.com");
    expect(notice.text + notice.html).not.toContain("new@example.com");
  });

  it("uses a code once only", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");
    const code = codeSentTo("new@example.com");
    await confirmEmailChange(user._id, { email: "new@example.com", code });

    account({ _id: "another-account", email: "old@example.com", emailVerified: true });
    await expect(confirmEmailChange("another-account", { email: "new@example.com", code })).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("does not accept a code that was sent for a different address", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "mine@example.com");
    const code = codeSentTo("mine@example.com");

    await expect(confirmEmailChange(user._id, { email: "victim@example.com", code })).rejects.toMatchObject({ statusCode: 400 });
    expect(user.email).toBe("asha@example.com");
  });

  it("does not accept a login code in place of a change code", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");
    // Pretend the fingerprint was stored by the login page instead.
    redisData["email_otp:new@example.com"] = redisData["change_email_otp:new@example.com"];
    delete redisData["change_email_otp:new@example.com"];

    await expect(
      confirmEmailChange(user._id, { email: "new@example.com", code: codeSentTo("new@example.com") })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(user.email).toBe("asha@example.com");
  });

  it("confirms an email that was typed at sign-up, with no notice to send", async () => {
    const user = account({ email: "asha@example.com", emailVerified: false });
    await sendEmailChangeCode(user._id, "asha@example.com");
    await confirmEmailChange(user._id, { email: "asha@example.com", code: codeSentTo("asha@example.com") });

    expect(user).toMatchObject({ email: "asha@example.com", emailVerified: true });
    expect(mail).toHaveBeenCalledTimes(1); // only the code itself
  });

  it("refuses when another account took the address in the meantime", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");
    exists.mockResolvedValue({ _id: "someone-else" });

    await expect(
      confirmEmailChange(user._id, { email: "new@example.com", code: codeSentTo("new@example.com") })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(user).toMatchObject({ email: "asha@example.com", emailVerified: true });
  });

  it("stops after too many wrong codes", async () => {
    const user = account({ email: "asha@example.com", emailVerified: true });
    await sendEmailChangeCode(user._id, "new@example.com");
    const code = codeSentTo("new@example.com");
    const wrong = code === "000000" ? "000001" : "000000";

    for (let i = 0; i < 5; i++) {
      await expect(confirmEmailChange(user._id, { email: "new@example.com", code: wrong })).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(confirmEmailChange(user._id, { email: "new@example.com", code: wrong })).rejects.toMatchObject({ statusCode: 429 });
    // Even the right code is no use now; a new one has to be asked for.
    await expect(confirmEmailChange(user._id, { email: "new@example.com", code })).rejects.toMatchObject({ statusCode: 400 });
    expect(user.email).toBe("asha@example.com");
  });
});
