import { describe, expect, it } from "vitest";
import { CoderSignupSchema, DEFAULT_CODER_SIGNUP, handsOutSets, signupAllows } from "./coderSignup.js";

describe("coder sign-up", () => {
  const open = { ...DEFAULT_CODER_SIGNUP, open: true };

  it("lets any address in when open, only the domain or its subdomains with one", () => {
    expect(signupAllows(DEFAULT_CODER_SIGNUP, "kim@uni.nl")).toBe(false);
    expect(signupAllows(open, "kim@uni.nl")).toBe(true);
    const domain = { ...open, emailDomain: "uni.nl" };
    expect(signupAllows(domain, "Kim@UNI.nl")).toBe(true);
    expect(signupAllows(domain, "kim@dept.uni.nl")).toBe(true);
    expect(signupAllows(domain, "kim@notuni.nl")).toBe(false);
    expect(signupAllows(domain, "kim@uni.nl.evil.org")).toBe(false);
  });

  it("hands out sets with sign-up or more sets; reads domains lowercased", () => {
    expect(handsOutSets(DEFAULT_CODER_SIGNUP)).toBe(false);
    expect(handsOutSets(open)).toBe(true);
    expect(handsOutSets({ ...DEFAULT_CODER_SIGNUP, moreSets: true })).toBe(true);
    expect(CoderSignupSchema.parse({ ...open, emailDomain: "Uni.NL" }).emailDomain).toBe("uni.nl");
    expect(CoderSignupSchema.safeParse({ ...open, emailDomain: "not a domain" }).success).toBe(false);
  });
});
