import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/** A text's SHA-256, in hex: how keys and secrets are stored and looked up. */
export const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");

/** A random key nobody can guess (256 bits), in characters that are safe in a URL, a cookie and a header. */
export const randomToken = (): string => randomBytes(32).toString("base64url");

/**
 * A 256-bit key for one purpose, derived from the server's secret
 * (`ANNOTINDER_SECRET`) with HKDF-SHA256: each purpose has its own key, and
 * no key reveals the secret.
 */
export const deriveKey = (secret: string, purpose: string): Buffer =>
  Buffer.from(hkdfSync("sha256", secret, "", purpose, 32));

/** The format of `encrypt`'s values. */
const ENCRYPTED = "v1.";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * A text encrypted with AES-256-GCM, as one text value: `v1.` and the
 * base64url of a random IV (12 bytes), the authentication tag (16 bytes)
 * and the ciphertext.
 */
export function encrypt(key: Buffer, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ENCRYPTED + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

/** The text of an `encrypt` value; null when it can't be read (encrypted with another key: the secret changed). */
export function decrypt(key: Buffer, value: string): string | null {
  if (!value.startsWith(ENCRYPTED)) return null;
  const data = Buffer.from(value.slice(ENCRYPTED.length), "base64url");
  if (data.length < IV_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, IV_BYTES));
    decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const text = Buffer.concat([decipher.update(data.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
    return text.toString("utf8");
  } catch {
    return null;
  }
}

/** A text's HMAC-SHA256 with a key, in hex: a value the server signed. */
export const hmacHex = (key: string, text: string): string => createHmac("sha256", key).update(text).digest("hex");

/** Whether two texts are equal, in a time that doesn't tell how much of them matches. */
export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
