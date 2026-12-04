import { describe, expect, it } from "vitest";
import { decrypt, deriveKey, encrypt } from "../shared/crypto.js";

describe("encrypting stored secrets", () => {
  const key = deriveKey("0123456789abcdef0123456789abcdef", "annotinder session tokens");

  it("derives one key per secret and purpose", () => {
    expect(deriveKey("0123456789abcdef0123456789abcdef", "annotinder session tokens")).toEqual(key);
    expect(deriveKey("0123456789abcdef0123456789abcdef", "another purpose")).not.toEqual(key);
    expect(deriveKey("another secret", "annotinder session tokens")).not.toEqual(key);
    expect(key.length).toBe(32);
  });

  it("encrypts with a random IV, as one text value, and decrypts", () => {
    const a = encrypt(key, "refresh-token");
    expect(a).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(a).not.toContain("refresh-token");
    expect(encrypt(key, "refresh-token")).not.toBe(a);
    expect(decrypt(key, a)).toBe("refresh-token");
  });

  it("reads nothing encrypted with another key, changed, or in another format", () => {
    const value = encrypt(key, "refresh-token");
    expect(decrypt(deriveKey("another secret", "annotinder session tokens"), value)).toBeNull();
    const data = Buffer.from(value.slice(3), "base64url");
    data[data.length - 1] ^= 1;
    expect(decrypt(key, `v1.${data.toString("base64url")}`)).toBeNull();
    expect(decrypt(key, "refresh-token")).toBeNull();
    expect(decrypt(key, "v1.AAAA")).toBeNull();
  });
});
