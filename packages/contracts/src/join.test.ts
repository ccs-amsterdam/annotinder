import { describe, expect, it } from "vitest";
import { JoinSchema, joinParticipantParam, joinSignup, linkMaxCoders, loginRequired, signsIn } from "./join.js";

describe("how coders join a study", () => {
  it("is signed in (with or without signing up), or by the link (with or without a participant id)", () => {
    expect(JoinSchema.safeParse({ signIn: true }).success).toBe(true);
    expect(
      JoinSchema.safeParse({ signIn: true, signup: { open: true, emailDomain: null, maxCoders: 20 } }).success,
    ).toBe(true);
    expect(JoinSchema.safeParse({ signIn: false, participantParam: { param: "PID" }, maxCoders: 5 }).success).toBe(
      true,
    );
  });

  it("keeps each way's settings apart: no participant id with sign-in, no signing up by a link", () => {
    expect(JoinSchema.safeParse({ signIn: true, participantParam: { param: "PID" } }).success).toBe(false);
    expect(
      JoinSchema.safeParse({ signIn: false, signup: { open: true, emailDomain: null, maxCoders: null } }).success,
    ).toBe(false);
  });

  it("knows when new coders sign in, who can sign up, and the link's participant id and most coders", () => {
    expect(loginRequired({ signIn: true })).toBe(true);
    expect(loginRequired({ signIn: false })).toBe(false);
    expect(loginRequired(null)).toBe(false);
    expect(joinSignup({ signIn: true }).open).toBe(false);
    expect(joinSignup({ signIn: true, signup: { open: true, emailDomain: "uni.nl", maxCoders: null } }).open).toBe(
      true,
    );
    expect(joinSignup({ signIn: false }).open).toBe(false);
    expect(joinParticipantParam({ signIn: false, participantParam: { param: "PID" } })).toEqual({ param: "PID" });
    expect(joinParticipantParam({ signIn: true })).toBeUndefined();
    expect(linkMaxCoders({ signIn: false, maxCoders: 10 })).toBe(10);
    expect(linkMaxCoders({ signIn: true })).toBeUndefined();
  });

  it("a coder who was invited or signed up signs in; one who joined by a link doesn't", () => {
    expect(["invited", "signup", "participant_id", "public"].map((j) => signsIn(j as never))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
