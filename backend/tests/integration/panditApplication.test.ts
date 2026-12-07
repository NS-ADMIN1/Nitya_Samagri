import { ApplicationSubmitSchema } from "../../src/modules/pandit-registration/pandit-registration.schema";
import { numberStatusError } from "../../src/modules/pandit-registration/pandit-registration.rules";

const form = {
  idToken: "token",
  name: "  Pt. Rakesh Mishra ",
  experienceYears: "12",
  languages: ["Hindi", "hindi", " Sanskrit "],
  specializations: ["Griha Pravesh"],
  city: "Noida",
  state: "Uttar Pradesh",
  pin: "201301",
  confirmDetails: true,
  acceptTerms: true,
};

describe("Pandit registration form checks", () => {
  it("tidies the answers: trims, reads numbers, drops repeated choices", () => {
    const parsed = ApplicationSubmitSchema.parse(form);
    expect(parsed.name).toBe("Pt. Rakesh Mishra");
    expect(parsed.experienceYears).toBe(12);
    expect(parsed.languages).toEqual(["Hindi", "Sanskrit"]);
  });

  it("treats an empty email, about-you and address as not given", () => {
    const parsed = ApplicationSubmitSchema.parse({ ...form, email: "", bio: "", address: "" });
    expect(parsed.email).toBeUndefined();
    expect(parsed.bio).toBeUndefined();
    expect(parsed.address).toBeUndefined();
  });

  it("refuses a PIN code starting with 0 and more than 80 years", () => {
    const result = ApplicationSubmitSchema.safeParse({ ...form, pin: "012345", experienceYears: 81 });
    expect(result.success).toBe(false);
    const fields = result.success ? [] : result.error.errors.map((e) => e.path.join("."));
    expect(fields).toEqual(expect.arrayContaining(["pin", "experienceYears"]));
  });

  it("refuses an about-you longer than 300 letters", () => {
    expect(ApplicationSubmitSchema.safeParse({ ...form, bio: "a".repeat(301) }).success).toBe(false);
  });
});

describe("why a number can't apply", () => {
  const appliedAt = new Date("2026-12-07T09:00:00Z");

  it("gives each state its own code for the Pandit Dashboard", () => {
    expect(numberStatusError({ status: "partner" }).code).toBe("already_partner");
    expect(numberStatusError({ status: "other_account" }).code).toBe("number_in_use");
    expect(numberStatusError({ status: "pending", appliedAt }).code).toBe("application_pending");
    expect(numberStatusError({ status: "declined", appliedAt }).code).toBe("application_declined");
  });

  it("sends the date, and the team's reason when there is one", () => {
    expect(numberStatusError({ status: "pending", appliedAt }).details).toEqual({ appliedAt: "2026-12-07T09:00:00.000Z" });
    expect(numberStatusError({ status: "declined", appliedAt, reason: "We could not reach you." }).details).toEqual({
      appliedAt: "2026-12-07T09:00:00.000Z",
      reason: "We could not reach you.",
    });
  });

  it("is a 409 for the registration form", () => {
    expect(numberStatusError({ status: "pending", appliedAt }).statusCode).toBe(409);
  });
});
