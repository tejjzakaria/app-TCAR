/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption core, without the server-only guard so the import script
 * (scripts/import) can use it too. App code imports lib/crypto/pii instead.
 *
 * Encryption for the most sensitive driver details (BSN, IBAN, ID number).
 *
 * AES-256-GCM with a key that only the server has (PII_ENCRYPTION_KEY, 32 random
 * bytes in base64). The database stores "v1:<iv>:<tag>:<ciphertext>" and never
 * sees the key, so a database leak or backup alone does not expose the values.
 * Losing the key makes the values unreadable: keep a copy in a password manager.
 */

const VERSION = "v1";

function key(): Buffer {
  const raw = process.env.PII_ENCRYPTION_KEY;
  if (!raw) throw new Error("PII_ENCRYPTION_KEY is not set. Add it to .env.local (32 random bytes, base64) and restart the server.");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("PII_ENCRYPTION_KEY must be 32 bytes, base64-encoded.");
  return buf;
}

/** Encrypts a value for storage. */
export function encryptPii(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

/** Decrypts a stored value. Throws when it was changed or made with another key. */
export function decryptPii(stored: string): string {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error("Not an encrypted value.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Strips spaces and dots and upper-cases, so "nl91 abna 0417.1643.00" and "NL91ABNA0417164300" match. */
export function normalizePii(value: string): string {
  return value.replace(/[\s.]/g, "").toUpperCase();
}

/** The last four characters, kept in plain text so screens can show "•••• 4300". */
export function last4(value: string): string {
  return normalizePii(value).slice(-4);
}
