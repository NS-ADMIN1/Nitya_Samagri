import request from "supertest";
import app from "../../src/app";

// Like panditAuth.validation.test.ts, these only exercise the checks in front
// of each route, so no database, cache or Firebase needs to be running.
// The submit route allows 5 tries per hour per connection: keep this file
// at 5 or fewer submit calls.

describe("Pandit registration — step 1 check", () => {
  it("asks for the OTP token with 400", async () => {
    const res = await request(app).post("/api/v1/pandit-applications/check").send({});
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "idToken" })]));
  });
});

describe("Pandit registration — submit", () => {
  const valid = {
    idToken: "token",
    name: "Pt. Rakesh Mishra",
    experienceYears: 12,
    languages: ["Hindi", "Sanskrit"],
    specializations: ["Griha Pravesh"],
    city: "Noida",
    state: "Uttar Pradesh",
    pin: "201301",
    confirmDetails: true,
    acceptTerms: true,
  };

  it("names every missing required answer", async () => {
    const res = await request(app).post("/api/v1/pandit-applications").send({ idToken: "token" });
    expect(res.status).toBe(400);
    const fields = (res.body.errors as { field: string }[]).map((e) => e.field);
    expect(fields).toEqual(
      expect.arrayContaining(["name", "experienceYears", "languages", "specializations", "city", "state", "pin", "confirmDetails", "acceptTerms"])
    );
  });

  it("refuses a 5-digit PIN code and empty language list", async () => {
    const res = await request(app)
      .post("/api/v1/pandit-applications")
      .send({ ...valid, pin: "20130", languages: [] });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "pin", message: "PIN code is 6 digits." }),
        expect.objectContaining({ field: "languages", message: "Choose at least one language." }),
      ])
    );
  });

  it("needs both boxes ticked", async () => {
    const res = await request(app)
      .post("/api/v1/pandit-applications")
      .send({ ...valid, acceptTerms: false });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: "acceptTerms" })]));
  });

  it("reads the answers from the multipart 'data' field", async () => {
    // Malformed JSON in "data" is refused before any check runs.
    const res = await request(app).post("/api/v1/pandit-applications").field("data", "{not json");
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("The form could not be read. Please try again.");
  });
});
