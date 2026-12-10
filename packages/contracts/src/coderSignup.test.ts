import { describe, expect, it } from "vitest";
import { CoderSignupSchema, DEFAULT_CODER_SIGNUP, signupAllows } from "./coderSignup.js";

describe("coders who register themselves", () => {
  it("nobody registers until the study opens it", () => {
    expect(signupAllows(DEFAULT_CODER_SIGNUP, "anna@uni.nl")).toBe(false);
    expect(signupAllows({ ...DEFAULT_CODER_SIGNUP, open: true }, "anna@uni.nl")).toBe(true);
  });

  it("takes only addresses at the domain or its subdomains", () => {
    const signup = CoderSignupSchema.parse({ open: true, emailDomain: " UNI.nl ", maxCoders: null });
    expect(signup.emailDomain).toBe("uni.nl");
    expect(signupAllows(signup, "anna@uni.nl")).toBe(true);
    expect(signupAllows(signup, "anna@mail.UNI.nl")).toBe(true);
    expect(signupAllows(signup, "anna@otheruni.nl")).toBe(false);
  });

  it("refuses a domain that isn't one", () => {
    expect(CoderSignupSchema.safeParse({ open: true, emailDomain: "uni", maxCoders: null }).success).toBe(false);
  });
});
