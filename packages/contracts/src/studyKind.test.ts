import { describe, expect, it } from "vitest";
import { JoinedBySchema, StudyKindSchema, signsIn } from "./studyKind.js";

describe("who a study's coders are", () => {
  it("is a team or a crowd", () => {
    expect(StudyKindSchema.options).toEqual(["team", "crowd"]);
    expect(StudyKindSchema.safeParse("mixed").success).toBe(false);
  });

  it("knows that only a team's coders sign in", () => {
    expect(signsIn("invited")).toBe(true);
    expect(signsIn("participant_id")).toBe(false);
    expect(signsIn("public")).toBe(false);
    expect(JoinedBySchema.safeParse("signup").success).toBe(false);
  });
});
