// // src/database/seed.ts
// //
// // Minimal dev-only seed data — one super admin user, one category, one product —
// // enough to log in and see something in the storefront locally.
// // Run with: npm run seed  (see package.json)

// import { connectDatabase, disconnectDatabase } from "../config/database";
// import { User } from "./models/User";
// import { Category } from "./models/Category";
// import { Product } from "./models/Product";
// import { logger } from "../utils/logger";

// async function seed() {
//   await connectDatabase();

//   const adminPhone = "+919936336675";
//   const existingAdmin = await User.findOne({ phone: adminPhone });
//   if (!existingAdmin) {
//     await User.create({
//       name: "Super_Admin",
//       phone: adminPhone,
//       email: "superadmin@adminns.in",
//       role: "super_admin",
//       isVerified: true,
//     });
//     // No password: the super admin signs in on the admin panel with a mobile OTP or an emailed code.
//     logger.info(`Seeded admin user (phone: ${adminPhone})`);
//   }

//   let category = await Category.findOne({ slug: "puja-samagri" });
//   if (!category) {
//     category = await Category.create({ name: "Puja Samagri", slug: "puja-samagri" });
//     logger.info("Seeded category: puja-samagri");
//   }

//   const existingProduct = await Product.findOne({ sku: "PS-DEMO-001" });
//   if (!existingProduct) {
//     await Product.create({
//       name: "Demo Puja Thali Set",
//       slug: "demo-puja-thali-set",
//       shortDesc: "Complete puja thali with all essentials",
//       categoryId: category._id,
//       mrp: 999,
//       price: 799,
//       sku: "PS-DEMO-001",
//       stock: 50,
//       status: "active",
//     });
//     logger.info("Seeded product: demo-puja-thali-set");
//   }

//   logger.info("✅ Seed complete");
//   await disconnectDatabase();
// }

// seed().catch((err) => {
//   logger.error("Seed failed", { err });
//   process.exit(1);
// });


// src/database/seed.ts
//
// Minimal dev-only seed data — one super admin user, one Pandit approver,
// one category, one product — enough to log in and see something in the
// storefront locally.
// Run with: npm run seed  (see package.json)

import { connectDatabase, disconnectDatabase } from "../config/database";
import { User } from "./models/User";
import { Category } from "./models/Category";
import { Product } from "./models/Product";
import { logger } from "../utils/logger";
import { staffRoleOf, withRoles } from "../utils/roles";

// The staff member who checks and approves Pandit partner applications and
// handles Pandit payouts on the admin panel (Pandit partners → Applications).
// A Support account whose only permissions are partners.manage and
// payouts.manage (config/permissions.ts), so the admin panel shows them
// nothing else. No password: they sign in with a mobile OTP or an emailed code.
const PANDIT_APPROVER = {
  name: "Vaibhav",
  phone: "+919651208979",
  email: "vaibhav@nityasamagri.in",
  role: "support" as const,
  permissions: ["partners.manage", "payouts.manage"],
};

/**
 * Add the Pandit approver, following the same rules as "Add member" on the
 * Team page (createMember in modules/team/team.service.ts): one person, one
 * account, so a customer or Pandit account with this mobile number gains the
 * staff role instead of a second account being made. Safe to run again: once
 * the number is on the team, the Team page decides their role and permissions.
 */
async function seedPanditApprover() {
  const { name, phone, email, role, permissions } = PANDIT_APPROVER;
  const [byPhone, byEmail] = await Promise.all([User.findOne({ phone }), User.findOne({ email })]);

  if (byEmail && String(byEmail._id) !== String(byPhone?._id)) {
    logger.warn(`Pandit approver not seeded: ${email} already belongs to another account.`);
    return;
  }
  if (byPhone?.email && byPhone.email !== email) {
    logger.warn(`Pandit approver not seeded: ${phone} already has an account with a different email.`);
    return;
  }
  if (byPhone?.status === "blocked") {
    logger.warn(`Pandit approver not seeded: the account with ${phone} is blocked.`);
    return;
  }

  if (!byPhone) {
    await User.create({ name, phone, email, role, roles: ["customer", role], permissions, isVerified: true, status: "active" });
    logger.info(`Seeded Pandit approver ${name} (phone: ${phone})`);
    return;
  }

  if (staffRoleOf(byPhone)) {
    logger.info(`Pandit approver ${phone} is already on the team — left unchanged.`);
    return;
  }

  // The same person gains the staff role; their name, orders and login stay as they were.
  if (!byPhone.email) byPhone.email = email;
  byPhone.role = role;
  byPhone.roles = withRoles(byPhone, [role]) as typeof byPhone.roles;
  byPhone.permissions = permissions;
  await byPhone.save();
  logger.info(`Gave the existing account ${phone} the Pandit approver role.`);
}

async function seed() {
  await connectDatabase();

  const adminPhone = "+919936336675";
  const existingAdmin = await User.findOne({ phone: adminPhone });
  if (!existingAdmin) {
    await User.create({
      name: "Super_Admin",
      phone: adminPhone,
      email: "superadmin@adminns.in",
      role: "super_admin",
      isVerified: true,
    });
    // No password: the super admin signs in on the admin panel with a mobile OTP or an emailed code.
    logger.info(`Seeded admin user (phone: ${adminPhone})`);
  }

  await seedPanditApprover();

  let category = await Category.findOne({ slug: "puja-samagri" });
  if (!category) {
    category = await Category.create({ name: "Puja Samagri", slug: "puja-samagri" });
    logger.info("Seeded category: puja-samagri");
  }

  const existingProduct = await Product.findOne({ sku: "PS-DEMO-001" });
  if (!existingProduct) {
    await Product.create({
      name: "Demo Puja Thali Set",
      slug: "demo-puja-thali-set",
      shortDesc: "Complete puja thali with all essentials",
      categoryId: category._id,
      mrp: 999,
      price: 799,
      sku: "PS-DEMO-001",
      stock: 50,
      status: "active",
    });
    logger.info("Seeded product: demo-puja-thali-set");
  }

  logger.info("✅ Seed complete");
  await disconnectDatabase();
}

seed().catch((err) => {
  logger.error("Seed failed", { err });
  process.exit(1);
});