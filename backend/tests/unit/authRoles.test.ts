import jwt from "jsonwebtoken";

jest.mock("../../src/config/firebase", () => ({ verifyOtpToken: jest.fn(), firebaseAdmin: {} }));

import { verifyOtpToken } from "../../src/config/firebase";
import { mockRedisInstance } from "../mocks/ioredis.mock";
import { User } from "../../src/database/models/User";
import { PanditProfile } from "../../src/database/models/PanditProfile";
import * as auth from "../../src/modules/auth/auth.service";

const PHONE = "+919876543210";
const decode = (token: string) => jwt.decode(token) as { userId: string; role: string };

/** One person who is a customer, a Pandit partner and an order manager. */
function threeRolePerson(overrides: Record<string, unknown> = {}) {
  return {
    _id: "65f1c0a2b3c4d5e6f7a8b9c0",
    name: "Asha",
    phone: PHONE,
    email: "asha@nityasamagri.in",
    role: "order_manager",
    roles: ["customer", "pandit", "order_manager"],
    status: "active",
    isVerified: true,
    emailVerified: true,
    permissions: [],
    save: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

beforeEach(() => {
  (verifyOtpToken as jest.Mock).mockResolvedValue({ phone: PHONE, firebaseUid: "uid-1" });
  jest.spyOn(PanditProfile, "findOne").mockReturnValue({
    select: () => ({ lean: async () => ({ panditCode: "NSP1042" }) }),
  } as unknown as ReturnType<typeof PanditProfile.findOne>);
});

afterEach(() => jest.restoreAllMocks());

describe("one person, three portals", () => {
  it("signs the same person in to each portal with that portal's role", async () => {
    const person = threeRolePerson();
    jest.spyOn(User, "findOne").mockImplementation(((..._a: unknown[]) => {
      const q = Promise.resolve(person) as Promise<unknown> & { select: () => Promise<unknown> };
      q.select = () => Promise.resolve(person);
      return q;
    }) as never);

    const storefront = await auth.loginWithOtp("token");
    expect(decode(storefront.accessToken).role).toBe("customer");
    expect(storefront.user.role).toBe("customer");

    const admin = await auth.loginStaffWithOtp("token");
    expect(decode(admin.accessToken).role).toBe("order_manager");

    const pandit = await auth.loginPanditWithOtp("token");
    expect(decode(pandit.accessToken).role).toBe("pandit");
  });

  it("keeps a separate refresh session for each portal", async () => {
    jest.spyOn(User, "findOne").mockImplementation(((..._a: unknown[]) => {
      const person = threeRolePerson();
      const q = Promise.resolve(person) as Promise<unknown> & { select: () => Promise<unknown> };
      q.select = () => Promise.resolve(person);
      return q;
    }) as never);

    await auth.loginWithOtp("token");
    await auth.loginStaffWithOtp("token");

    const keys = mockRedisInstance.setex.mock.calls.map((c) => c[0]);
    expect(keys).toEqual(
      expect.arrayContaining(["refresh:65f1c0a2b3c4d5e6f7a8b9c0:customer", "refresh:65f1c0a2b3c4d5e6f7a8b9c0:order_manager"])
    );
  });

  it("refuses the admin panel to a person who is not staff", async () => {
    const customerOnly = threeRolePerson({ role: "customer", roles: ["customer"] });
    jest.spyOn(User, "findOne").mockResolvedValue(customerOnly as never);
    await expect(auth.loginStaffWithOtp("token")).rejects.toMatchObject({ statusCode: 403 });
  });

  it("keeps the portal's role when a session is refreshed", async () => {
    const person = threeRolePerson();
    const refreshToken = jwt.sign({ userId: person._id, role: "customer", type: "refresh" }, process.env.JWT_REFRESH_SECRET as string);
    mockRedisInstance.get.mockResolvedValueOnce(refreshToken);
    jest.spyOn(User, "findById").mockReturnValue({
      select: () => ({ lean: async () => person }),
    } as unknown as ReturnType<typeof User.findById>);

    const renewed = await auth.refresh(refreshToken);
    expect(decode(renewed.accessToken).role).toBe("customer");
  });

  it("stops refreshing an admin session once the staff role is removed", async () => {
    const person = threeRolePerson({ role: "customer", roles: ["customer"] });
    const refreshToken = jwt.sign({ userId: person._id, role: "order_manager", type: "refresh" }, process.env.JWT_REFRESH_SECRET as string);
    mockRedisInstance.get.mockResolvedValueOnce(refreshToken);
    jest.spyOn(User, "findById").mockReturnValue({
      select: () => ({ lean: async () => person }),
    } as unknown as ReturnType<typeof User.findById>);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
    expect(mockRedisInstance.del).toHaveBeenCalled();
  });
});
