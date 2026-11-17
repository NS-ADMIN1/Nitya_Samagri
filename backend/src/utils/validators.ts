// src/utils/validators.ts
//
// Zod building blocks shared by the module *.schema.ts files.
import { z } from "zod";

/** A MongoDB ObjectId as a 24-character hex string. */
export const objectId = () => z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid ID");

/** Route params for "/:id" routes. */
export const IdParamSchema = z.object({ id: objectId() });

/** Indian mobile number in +91XXXXXXXXXX form. */
export const indianPhone = (message = "Invalid Indian mobile number") =>
  z.string().regex(/^\+91[6-9]\d{9}$/, message);

/** Email domains a staff (admin panel) account may use. */
export const STAFF_EMAIL_DOMAINS = ["nityasamagri.in", "adminns.in"] as const;

/** True when the email ends in one of the STAFF_EMAIL_DOMAINS (exact domain, not a lookalike). */
export function isStaffEmail(email: string): boolean {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0]) return false;
  return (STAFF_EMAIL_DOMAINS as readonly string[]).includes(parts[1]);
}

/** A staff email: @nityasamagri.in or @adminns.in, trimmed and lower-cased. */
export const staffEmail = () =>
  z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .refine(isStaffEmail, { message: "Staff email must end in @nityasamagri.in or @adminns.in" });

/** ?page=&limit= for list endpoints. */
export const pageQuery = (maxLimit = 100, defaultLimit = 20) => ({
  page:  z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
});