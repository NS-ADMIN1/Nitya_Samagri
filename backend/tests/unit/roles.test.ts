import { hasRole, isCustomerOnly, isStaffRole, roleFilter, rolesOf, staffRoleOf, withRoles } from "../../src/utils/roles";

describe("roles: one person, several account types", () => {
  it("makes everybody a customer", () => {
    expect(rolesOf({ role: "customer" })).toEqual(["customer"]);
    expect(rolesOf({})).toEqual(["customer"]);
  });

  it("reads an older account that only has the single role", () => {
    expect(rolesOf({ role: "pandit" }).sort()).toEqual(["customer", "pandit"]);
    expect(hasRole({ role: "pandit" }, "pandit")).toBe(true);
    expect(staffRoleOf({ role: "super_admin" })).toBe("super_admin");
  });

  it("holds a customer, a Pandit and a staff role together", () => {
    const person = { role: "customer", roles: ["customer", "pandit", "order_manager"] };
    expect(hasRole(person, "customer")).toBe(true);
    expect(hasRole(person, "pandit")).toBe(true);
    expect(staffRoleOf(person)).toBe("order_manager");
    expect(isCustomerOnly(person)).toBe(false);
  });

  it("says an account with no staff role has no admin-panel role", () => {
    expect(staffRoleOf({ roles: ["customer", "pandit"] })).toBeUndefined();
    expect(isCustomerOnly({ roles: ["customer"] })).toBe(true);
  });

  it("knows which roles are staff roles (a Pandit is not)", () => {
    expect(isStaffRole("admin")).toBe(true);
    expect(isStaffRole("support")).toBe(true);
    expect(isStaffRole("pandit")).toBe(false);
    expect(isStaffRole("customer")).toBe(false);
  });

  it("adds and removes roles but never removes customer", () => {
    const base = { role: "customer", roles: ["customer", "admin"] };
    expect(withRoles(base, ["pandit"]).sort()).toEqual(["admin", "customer", "pandit"]);
    expect(withRoles(base, [], ["admin"])).toEqual(["customer"]);
    expect(withRoles(base, [], ["customer"])).toContain("customer");
  });

  it("builds a filter that also finds accounts saved with the single role", () => {
    expect(roleFilter("pandit")).toEqual({ $or: [{ roles: { $in: ["pandit"] } }, { role: { $in: ["pandit"] } }] });
  });
});
