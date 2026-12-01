import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** A text's SHA-256, in hex: how keys and secrets are stored and looked up. */
export const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");

/** A random key nobody can guess (256 bits), in characters that are safe in a URL, a cookie and a header. */
export const randomToken = (): string => randomBytes(32).toString("base64url");

/** A text's HMAC-SHA256 with a key, in hex: a value the server signed. */
export const hmacHex = (key: string, text: string): string => createHmac("sha256", key).update(text).digest("hex");

/** Whether two texts are equal, in a time that doesn't tell how much of them matches. */
export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
