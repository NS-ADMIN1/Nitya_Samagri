import { canEncrypt, decryptSecret, encryptSecret } from "../../src/utils/crypto";

// tests/setup.ts sets a test PAYOUT_DATA_KEY.
describe("encryptSecret() / decryptSecret()", () => {
  it("reads back exactly what was saved", () => {
    expect(canEncrypt()).toBe(true);
    const stored = encryptSecret("123456789012", "bank");
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored).not.toContain("123456789012");
    expect(decryptSecret(stored, "bank")).toBe("123456789012");
  });

  it("never stores the same number the same way twice", () => {
    expect(encryptSecret("ABCDE1234F", "pan")).not.toBe(encryptSecret("ABCDE1234F", "pan"));
  });

  it("refuses an account number passed off as a PAN", () => {
    const stored = encryptSecret("123456789012", "bank");
    expect(() => decryptSecret(stored, "pan")).toThrow("Saved details could not be read");
  });

  it("refuses text that was changed after saving", () => {
    const [v, iv, tag, data] = encryptSecret("123456789012", "bank").split(".");
    const changed = [v, iv, tag, `${data.slice(0, -1)}${data.endsWith("A") ? "B" : "A"}`].join(".");
    expect(() => decryptSecret(changed, "bank")).toThrow("Saved details could not be read");
    expect(() => decryptSecret("not-encrypted", "bank")).toThrow("Saved details could not be read");
  });
});
