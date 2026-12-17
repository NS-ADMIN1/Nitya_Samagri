// src/config/firebase.tenants.ts
//
// Which Identity Platform tenant each phone-OTP sign-in must come from, and
// whether a given token's tenant is allowed. Plain rules with no Firebase
// calls, so they can be tested on their own (tests/unit/firebaseTenant.test.ts).

/** The sign-in doors that use a Firebase phone OTP. */
export type OtpTenant = "website" | "pandit" | "admin";

export interface TenantSettings {
  FIREBASE_TENANT_WEBSITE: string;
  FIREBASE_TENANT_PANDIT: string;
  FIREBASE_TENANT_ADMIN: string;
}

/** The tenant id a sign-in door expects, e.g. "website" → "Website-5c19j". */
export function tenantIdFor(tenant: OtpTenant, settings: TenantSettings): string {
  switch (tenant) {
    case "website":
      return settings.FIREBASE_TENANT_WEBSITE;
    case "pandit":
      return settings.FIREBASE_TENANT_PANDIT;
    case "admin":
      return settings.FIREBASE_TENANT_ADMIN;
  }
}

/**
 * How a token should be checked, from the tenant it says it came from:
 *   "tenant"  — it names the expected tenant: check it with that tenant
 *   "project" — it names no tenant and the changeover switch is on: check it
 *               against the old project-level user list
 *   "reject"  — anything else (another tenant, or no tenant after the
 *               changeover)
 * The tenant here is read from the token before it is verified; it only picks
 * which check runs. The check itself verifies the signature and the tenant.
 */
export function tokenCheckFor(
  tokenTenant: string | undefined,
  expectedTenantId: string,
  acceptProjectTokens: boolean
): "tenant" | "project" | "reject" {
  if (tokenTenant) return tokenTenant === expectedTenantId ? "tenant" : "reject";
  return acceptProjectTokens ? "project" : "reject";
}
