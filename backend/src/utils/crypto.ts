// src/utils/crypto.ts
//
// Encrypts the few numbers we must keep but never show again — a Pandit's
// bank account number and PAN — with AES-256-GCM (Node's built-in crypto,
// no package). The key is PAYOUT_DATA_KEY. Without it the rest of the API
// runs normally; only saving these numbers is refused.
//
// Each value is tied to what it is ("bank", "pan"), so an encrypted account
// number can't be passed off as a PAN, and any change to the stored text
// makes decryption fail instead of returning wrong digits.
//
// Stored form: v1.<iv>.<tag>.<data>   (base64url parts)
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { env } from "../config/env";
import { AppError } from "./AppError";

export type SecretKind = "bank" | "pan";

const VERSION = "v1";
const IV_BYTES = 12;

function key(): Buffer {
  if (!env.PAYOUT_DATA_KEY) {
    throw new AppError("Bank and PAN details can't be saved right now. Please try again later.", 503);
  }
  return Buffer.from(env.PAYOUT_DATA_KEY, "hex");
}

/** True when PAYOUT_DATA_KEY is set, so bank and PAN numbers can be saved. */
export function canEncrypt(): boolean {
  return Boolean(env.PAYOUT_DATA_KEY);
}

export function encryptSecret(plain: string, kind: SecretKind): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(kind));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(stored: string, kind: SecretKind): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new AppError("Saved details could not be read", 500);

  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(kind));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  try {
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new AppError("Saved details could not be read", 500);
  }
}
