import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import { kindBrief, signedInCoders } from "./studyKind";

describe("who the coders are, in words", () => {
  it("says a team or a crowd, with a crowd's participant id", () => {
    expect(kindBrief("team", null)).toBe("a team: coders sign in");
    expect(kindBrief("crowd", null)).toBe("a crowd, by the link");
    expect(kindBrief("crowd", { param: "pid" })).toBe("a crowd, participant id from ?pid");
  });

  it("the coders who sign in are a team's", () => {
    const coders = (["invited", "public", "participant_id"] as const).map(
      (joinedBy) => ({ coder: joinedBy, joinedBy }) as CoderResponse,
    );
    expect(signedInCoders(coders).map((c) => c.coder)).toEqual(["invited"]);
  });
});
