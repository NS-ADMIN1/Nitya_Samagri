// src/modules/team/team.service.ts
//
// "Team & Roles": the super admin adds staff, gives each a base role plus
// permissions, and keeps reusable Role templates. Only the super admin can
// reach this module, so nobody else can hand out access.
import { User } from "../../database/models/User";
import { Role } from "../../database/models/Role";
import { DEFAULT_PERMISSIONS_BY_ROLE, PERMISSIONS } from "../../config/permissions";
import { AppError } from "../../utils/AppError";
import { revokeSessions } from "../auth/auth.service";
import { hasRole, isStaffRole, roleFilter, rolesOf, staffRoleOf, withRoles } from "../../utils/roles";
import { MemberCreateInput, MemberUpdateInput, RoleCreateInput, RoleUpdateInput, STAFF_ROLES } from "./team.schema";

type TeamRole = (typeof STAFF_ROLES)[number];

/**
 * The role this person has on the Team page: their admin-panel role, else
 * "pandit", or undefined when they are not on the team. One account may also
 * be a customer or a Pandit partner; those roles are untouched by the Team page.
 */
function teamRoleOf(user: { role?: string | null; roles?: string[] | null }): TeamRole | undefined {
  const staff = staffRoleOf(user);
  if (staff) return staff as TeamRole;
  return hasRole(user, "pandit") ? "pandit" : undefined;
}

async function findMember(id: string) {
  const member = await User.findById(id);
  if (!member || !teamRoleOf(member)) throw new AppError("Team member not found", 404);
  return member;
}

// ── Permission catalog (for the checkbox UI) ──────────────────────────────────

export function permissionCatalog() {
  return { permissions: PERMISSIONS, defaultsByRole: DEFAULT_PERMISSIONS_BY_ROLE };
}

// ── Roles ─────────────────────────────────────────────────────────────────────

export function listRoles() {
  return Role.find().sort({ isSystem: -1, name: 1 }).lean();
}

export async function createRole(input: RoleCreateInput, createdBy: string) {
  if (await Role.exists({ name: input.name })) throw new AppError("A role with this name already exists", 409);
  return Role.create({ ...input, createdBy });
}

export async function updateRole(id: string, input: RoleUpdateInput) {
  const role = await Role.findById(id);
  if (!role) throw new AppError("Role not found", 404);
  if (role.isSystem) throw new AppError("Built-in roles can't be edited — create a custom role instead", 400);

  Object.assign(role, input);
  await role.save();
  return role;
}

export async function deleteRole(id: string) {
  const role = await Role.findById(id);
  if (!role) throw new AppError("Role not found", 404);
  if (role.isSystem) throw new AppError("Built-in roles can't be deleted", 400);

  const inUse = await User.countDocuments({ roleTemplate: role._id });
  if (inUse > 0) throw new AppError(`${inUse} member(s) are using this role. Reassign them first.`, 409);

  await role.deleteOne();
}

// ── Members ───────────────────────────────────────────────────────────────────

export async function listMembers(): Promise<object[]> { // plain `object`: see the note in auth.service.ts getProfile
  const members = await User.find(roleFilter([...STAFF_ROLES]))
    .select("name email phone role roles permissions roleTemplate status lastLoginAt createdAt invitedBy")
    .populate("roleTemplate", "name")
    .populate("invitedBy", "name")
    .sort({ createdAt: -1 })
    .lean();
  // `role` is the Team-page role, even for someone who is also a customer or a Pandit.
  return members.map((m) => ({ ...m, role: teamRoleOf(m) ?? m.role, roles: rolesOf(m) }));
}

/**
 * Add a staff member. Their permissions are, in order: the Role template's
 * (plus any extra ticked), else the ones ticked, else the defaults for
 * their base role. There is no password: they sign in on the admin panel
 * with a code emailed to their staff email, or an OTP on their mobile.
 *
 * A mobile number that already belongs to a customer (or Pandit) account is
 * allowed: that same person gains the staff role and keeps their one login.
 */
export async function createMember(input: MemberCreateInput, invitedBy: string) {
  const email = input.email.toLowerCase();

  const [byEmail, byPhone] = await Promise.all([User.findOne({ email }), User.findOne({ phone: input.phone })]);
  if (byEmail && byPhone && String(byEmail._id) !== String(byPhone._id)) {
    throw new AppError("This email and this mobile number belong to two different accounts", 409);
  }
  const existing = byPhone ?? byEmail;
  if (existing) {
    if (existing.phone !== input.phone) {
      throw new AppError("A user with this email already exists under a different mobile number", 409);
    }
    if (existing.email && existing.email !== email) {
      throw new AppError("This mobile number already has an account with a different email address", 409);
    }
    if (existing.status === "blocked") throw new AppError("The account with this number is blocked", 409);
    if (teamRoleOf(existing) && (input.role === "pandit" ? hasRole(existing, "pandit") : staffRoleOf(existing))) {
      throw new AppError("This person is already on the team", 409);
    }
  }

  let permissions = input.permissions.length ? input.permissions : DEFAULT_PERMISSIONS_BY_ROLE[input.role] || [];
  if (input.roleTemplate) {
    const template = await Role.findById(input.roleTemplate);
    if (!template) throw new AppError("Role template not found", 404);
    permissions = Array.from(new Set([...template.permissions, ...input.permissions]));
  }

  let member;
  if (existing) {
    // The same person gains the role; their name, orders and login stay as they were.
    if (!existing.email) existing.email = email;
    existing.role = input.role;
    existing.roles = withRoles(existing, [input.role]) as typeof existing.roles;
    existing.permissions = permissions;
    if (input.roleTemplate) existing.set("roleTemplate", input.roleTemplate);
    existing.invitedBy = invitedBy as unknown as typeof existing.invitedBy;
    member = await existing.save();
  } else {
    member = await User.create({
      name: input.name,
      email,
      phone: input.phone,
      role: input.role,
      roles: ["customer", input.role],
      permissions,
      roleTemplate: input.roleTemplate || undefined,
      isVerified: true,
      status: "active",
      invitedBy,
    });
  }

  return {
    member: { id: member._id, name: member.name, email: member.email, role: teamRoleOf(member) ?? member.role, permissions: member.permissions },
  };
}

export async function updateMember(id: string, input: MemberUpdateInput, actingUserId: string) {
  const member = await findMember(id);
  const isSelf = String(member._id) === actingUserId;

  const currentRole = teamRoleOf(member)!;

  if (isSelf && input.role && input.role !== currentRole) throw new AppError("You can't demote your own account", 400);
  if (isSelf && input.status === "blocked") throw new AppError("You can't block your own account", 400);

  const roleChanged = input.role !== undefined && input.role !== currentRole;

  if (input.name !== undefined) member.name = input.name;
  if (input.role !== undefined && roleChanged) {
    // Swap the admin-panel role; a Pandit partnership is managed on the Pandit pages and is never dropped here.
    member.roles = withRoles(member, [input.role], isStaffRole(currentRole) ? [currentRole] : []) as typeof member.roles;
    member.role = input.role;
  }
  if (input.status !== undefined) member.status = input.status;
  if (input.roleTemplate !== undefined) {
    member.set("roleTemplate", input.roleTemplate || undefined);
  }

  if (input.permissions !== undefined) {
    member.permissions = input.permissions;
  } else if (input.roleTemplate) {
    const template = await Role.findById(input.roleTemplate);
    if (template) member.permissions = Array.from(new Set([...template.permissions, ...member.permissions]));
  }

  await member.save();

  // A blocked member is signed out; a changed role needs a fresh login to take effect in their token.
  if (member.status === "blocked" || roleChanged) await revokeSessions(String(member._id));

  return member;
}

/**
 * "Remove" keeps the account, so records that point to this person (who
 * invited whom, who adjusted stock) keep working.
 *  • A staff member loses the admin-panel role only: they stay a customer
 *    (and a Pandit, if they are one) with the same login.
 *  • A team member who is only a Pandit has the account blocked, as before.
 */
export async function removeMember(id: string, actingUserId: string) {
  if (id === actingUserId) throw new AppError("You can't remove your own account", 400);

  const member = await findMember(id);
  const staffRole = staffRoleOf(member);
  if (staffRole) {
    member.roles = withRoles(member, [], [staffRole]) as typeof member.roles;
    // The main role falls back to whatever else they still are.
    member.role = hasRole({ roles: member.roles }, "pandit") ? "pandit" : "customer";
    member.permissions = [];
    member.set("roleTemplate", undefined);
    await member.save();
    await revokeSessions(String(member._id), staffRole);
  } else {
    member.status = "blocked";
    await member.save();
    await revokeSessions(String(member._id));
  }
  return member;
}