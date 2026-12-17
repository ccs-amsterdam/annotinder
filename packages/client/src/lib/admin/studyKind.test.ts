import { describe, expect, it } from "vitest";
import { DEFAULT_DIVIDE, type CoderResponse, type DistributionResponse } from "@annotinder/contracts";
import { distributionWithMode, kindBrief, signedInCoders } from "./studyKind";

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

describe("choosing a way on the Coders page", () => {
  const divide = { codersPerUnit: { min: 2 } };
  it("keeps the numbers the draft or the deployed distribution has", () => {
    const data: DistributionResponse = {
      draft: { mode: "own", codersPerUnit: 3 },
      deployed: { mode: "divided", divide },
      setUp: true,
    };
    expect(distributionWithMode("divided", data)).toEqual({ mode: "divided", divide });
    expect(distributionWithMode("own", data)).toEqual({ mode: "own", codersPerUnit: 3 });
    expect(distributionWithMode("all", data)).toEqual({ mode: "all" });
  });

  it("starts dividing with the default numbers", () => {
    const data: DistributionResponse = { draft: { mode: "all" }, deployed: null, setUp: false };
    expect(distributionWithMode("divided", data)).toEqual({ mode: "divided", divide: DEFAULT_DIVIDE });
    expect(distributionWithMode("own", data)).toEqual({ mode: "own" });
  });
});
