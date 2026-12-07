// src/modules/pandit-registration/pandit-registration.schema.ts
//
// Checks for the public Pandit registration form. The limits match the
// Super Admin's "Add Pandit" form (modules/pandit-admin/pandit-admin.schema.ts),
// so every application the team approves fits a real Pandit account.
import { z } from "zod";

/** Removes repeats ("Hindi", "hindi") and keeps the first spelling. */
function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((v) => {
    const key = v.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const choices = (max: number, each: number, message: string) =>
  z
    .array(z.string().trim().min(1).max(each, `Each choice can be up to ${each} letters.`), { required_error: message })
    .min(1, message)
    .max(max, `Choose up to ${max}.`)
    .transform(unique);

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Must be ticked: a checkbox sent as true. */
const ticked = (message: string) => z.literal(true, { errorMap: () => ({ message }) });

/** Step 1: the Firebase ID token from the mobile OTP. */
const otpToken = () =>
  z.string({ required_error: "Verify your mobile number first." }).min(1, "Verify your mobile number first.");

export const ApplicationCheckSchema = z.object({
  idToken: otpToken(),
});

/** Steps 2–4, sent together with the step 1 token. */
export const ApplicationSubmitSchema = z.object({
  idToken: otpToken(),

  name: z.string({ required_error: "Enter your name, at least 2 letters." }).trim().min(2, "Enter your name, at least 2 letters.").max(60, "Name can be up to 60 letters."),
  email: z
    .union([z.string().trim().toLowerCase().email("Enter a valid email address, or leave it empty."), z.literal("")])
    .optional()
    .transform((v) => (v ? v : undefined)),
  // "" stays empty (not 0), so a blank box is caught as missing.
  experienceYears: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? Number(v) : v),
    z
      .number({ required_error: "Enter your years of experience.", invalid_type_error: "Enter your years of experience." })
      .int("Enter whole years.")
      .min(0, "Enter your years of experience.")
      .max(80, "Check the number of years.")
  ),
  languages: choices(20, 40, "Choose at least one language."),
  specializations: choices(30, 60, "Choose at least one pooja."),
  bio: optionalText(300, "Keep this to 300 letters."),

  city: z.string({ required_error: "Enter your city." }).trim().min(2, "Enter your city.").max(60, "City can be up to 60 letters."),
  state: z.string({ required_error: "Choose your state." }).trim().min(2, "Choose your state.").max(60),
  pin: z.string({ required_error: "PIN code is 6 digits." }).trim().regex(/^[1-9]\d{5}$/, "PIN code is 6 digits."),
  address: optionalText(300, "Keep the address to 300 letters."),

  confirmDetails: ticked("Please confirm your details are true."),
  acceptTerms: ticked("Please agree to the Pandit Partner terms."),
});

export type ApplicationSubmitInput = z.infer<typeof ApplicationSubmitSchema>;
