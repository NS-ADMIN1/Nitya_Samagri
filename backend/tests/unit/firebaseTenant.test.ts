import { tenantIdFor, tokenCheckFor } from "../../src/config/firebase.tenants";

// Which Identity Platform tenant each phone-OTP sign-in must come from.

const settings = {
  FIREBASE_TENANT_WEBSITE: "Website-5c19j",
  FIREBASE_TENANT_PANDIT: "Pandit-ye501",
  FIREBASE_TENANT_ADMIN: "Admin-4gpl1",
};

describe("tenantIdFor", () => {
  it("maps each sign-in door to its own tenant", () => {
    expect(tenantIdFor("website", settings)).toBe("Website-5c19j");
    expect(tenantIdFor("pandit", settings)).toBe("Pandit-ye501");
    expect(tenantIdFor("admin", settings)).toBe("Admin-4gpl1");
  });
});

describe("tokenCheckFor", () => {
  it("checks a token from the expected tenant with that tenant", () => {
    expect(tokenCheckFor("Admin-4gpl1", "Admin-4gpl1", false)).toBe("tenant");
    expect(tokenCheckFor("Admin-4gpl1", "Admin-4gpl1", true)).toBe("tenant");
  });

  it("refuses a token from another tenant, even during the changeover", () => {
    // A customer's token must never open the admin panel.
    expect(tokenCheckFor("Website-5c19j", "Admin-4gpl1", false)).toBe("reject");
    expect(tokenCheckFor("Website-5c19j", "Admin-4gpl1", true)).toBe("reject");
    expect(tokenCheckFor("Pandit-ye501", "Website-5c19j", true)).toBe("reject");
  });

  it("accepts an old token with no tenant only while the changeover switch is on", () => {
    expect(tokenCheckFor(undefined, "Website-5c19j", true)).toBe("project");
    expect(tokenCheckFor(undefined, "Website-5c19j", false)).toBe("reject");
  });
});
