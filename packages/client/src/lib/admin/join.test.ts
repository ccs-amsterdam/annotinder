import { describe, expect, it } from "vitest";
import type { CoderChange, CoderResponse } from "@annotinder/contracts";
import { ResearcherApiError } from "../api/httpResearcherApi";
import { existingCodersQuestion, joinBrief, joinSummary, signedInCoders } from "./join";

describe("how coders join, in words", () => {
  it("is one line: signed in (with who can sign up), or by a link (with its participant id and limit)", () => {
    expect(joinSummary(null)).toBeNull();
    expect(joinSummary({ signIn: true })).toBe("Sign in by email");
    expect(joinSummary({ signIn: true, signup: { open: false, emailDomain: "uni.nl", maxCoders: 3 } })).toBe(
      "Sign in by email",
    );
    expect(joinSummary({ signIn: true, signup: { open: true, emailDomain: null, maxCoders: null } })).toBe(
      "Sign in by email, anyone with the link can sign up",
    );
    expect(joinSummary({ signIn: true, signup: { open: true, emailDomain: "uni.nl", maxCoders: 1 } })).toBe(
      "Sign in by email, anyone with the link can sign up (addresses at uni.nl, at most 1 coder)",
    );
    expect(joinSummary({ signIn: false })).toBe("By a link, without signing in");
    expect(joinSummary({ signIn: false, participantParam: { param: "pid" }, maxCoders: 50 })).toBe(
      "By a link, without signing in, participant id from ?pid, at most 50 coders",
    );
  });

  it("is a few words on the design tree's Start row", () => {
    expect(joinBrief({ signIn: true })).toBe("coders sign in");
    expect(joinBrief({ signIn: false })).toBe("by a link");
    expect(joinBrief({ signIn: false, participantParam: { param: "pid" } })).toBe(
      "by a link, participant id from ?pid",
    );
  });
});

describe("the coders who sign in", () => {
  it("are those the researchers added and those who signed up", () => {
    const coders = (["invited", "signup", "participant_id", "public"] as const).map(
      (joinedBy) => ({ coder: joinedBy, joinedBy }) as CoderResponse,
    );
    expect(signedInCoders(coders).map((c) => c.coder)).toEqual(["invited", "signup"]);
  });
});

describe("a save refused for an answer about coders who are in", () => {
  const change: CoderChange = {
    choice: null,
    choices: ["keep", "block"],
    affected: { canContinue: 6, reopenable: 2, finished: 14 },
  };
  const refusal = (body: object) => new ResearcherApiError(409, "Choose", body);

  it("gives the change the server asks about", () => {
    expect(existingCodersQuestion(refusal({ code: "existing_coders_choice", change }))).toEqual(change);
    expect(existingCodersQuestion(refusal({ code: "existing_coders_choice", data: { change } }))).toEqual(change);
  });

  it("is nothing for another error, or a refusal without a change", () => {
    expect(existingCodersQuestion(refusal({ code: "design_conflict", change }))).toBeNull();
    expect(existingCodersQuestion(refusal({ code: "existing_coders_choice" }))).toBeNull();
    expect(existingCodersQuestion(new Error("offline"))).toBeNull();
  });
});
