// src/utils/roles.ts
//
// One person, one account, several account types. A User holds a list of
// roles (User.roles): everybody is a "customer", and the same person may also
// be a "pandit" partner and/or a staff member (admin, order_manager, ...).
//
// Which portal a person is signed in to decides the role their session
// carries (the `role` inside the login token): the storefront signs in as
// "customer", the Pandit Dashboard as "pandit", the admin panel as the
// person's staff role. Every route keeps checking that session role.
//
// The older single `role` field is still kept, so accounts created before the
// roles list existed keep working: rolesOf() reads both.

/** Roles that sign in to the admin panel. */
export const STAFF_LOGIN_ROLES = ["admin", "super_admin", "order_manager", "warehouse", "support"] as const;

export type RoleHolder = { role?: string | null; roles?: string[] | null };

/** Every role this account holds. "customer" is always included. */
export function rolesOf(user: RoleHolder): string[] {
  const all = new Set<string>(["customer", ...(user.roles ?? [])]);
  if (user.role) all.add(user.role);
  return Array.from(all);
}

export function hasRole(user: RoleHolder, role: string): boolean {
  return rolesOf(user).includes(role);
}

export const isStaffRole = (role: string): boolean => (STAFF_LOGIN_ROLES as readonly string[]).includes(role);

/** The admin-panel role of this account, or undefined when it has none. */
export function staffRoleOf(user: RoleHolder): string | undefined {
  // The legacy `role` wins when it is a staff role, so an account keeps the role it was set up with.
  if (user.role && isStaffRole(user.role)) return user.role;
  return rolesOf(user).find(isStaffRole);
}

/** True when the account is only a customer (no Pandit or staff role). */
export function isCustomerOnly(user: RoleHolder): boolean {
  return rolesOf(user).every((r) => r === "customer");
}

/**
 * The roles list for an account after it gains `add` and loses `remove`.
 * "customer" is never removed.
 */
export function withRoles(user: RoleHolder, add: string[] = [], remove: string[] = []): string[] {
  const next = new Set(rolesOf(user));
  add.forEach((r) => next.add(r));
  remove.filter((r) => r !== "customer").forEach((r) => next.delete(r));
  return Array.from(next);
}

/**
 * A MongoDB filter for "accounts that hold this role". Also matches accounts
 * saved before the roles list existed, by their single `role`. Combine it with
 * other conditions using `$and`, since it uses `$or`.
 */
export function roleFilter(role: string | readonly string[]): Record<string, unknown> {
  const list = Array.isArray(role) ? [...role] : [role as string];
  return { $or: [{ roles: { $in: list } }, { role: { $in: list } }] };
}
