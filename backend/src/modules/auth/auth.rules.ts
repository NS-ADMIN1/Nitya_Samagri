// src/modules/auth/auth.rules.ts
//
// Plain rules for the auth module — no database, no network, so each one
// can be tested on its own.

export type ProfileEmailChange =
  | "same"        // nothing to do
  | "unproven"    // save it, marked as NOT verified
  | "needs_code"; // refuse: the new address must be proven with an emailed code first

/**
 * What saving a profile (PATCH /auth/me) may do with a customer's email.
 *
 * A proven email is a way into the account (the storefront's "Use Email-ID"
 * login), so it can only be replaced by another proven email — through
 * POST /auth/me/email/code and /auth/me/email/verify. Typing a new address
 * into the profile is never enough.
 *
 * An account with no proven email (a new mobile sign-up adding its optional
 * email, or one correcting a typo in an unproven one) may save an address,
 * but it stays unproven: it cannot be used to log in until its owner
 * confirms it with a code.
 */
export function profileEmailChange(
  current: { email?: string | null; emailVerified?: boolean | null },
  wanted: string
): ProfileEmailChange {
  if ((current.email || "") === wanted) return "same";
  if (current.email && current.emailVerified) return "needs_code";
  return "unproven";
}

/** "ravi.kumar@gmail.com" → "r•••@gmail.com": enough to recognise, not enough to copy. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}

/** Makes text safe to put inside an HTML email. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
