import { describe, expect, it } from "vitest";
import { StudyKindSchema, signsIn } from "./studyKind.js";

describe("who a study's coders are", () => {
  it("is a team or a crowd", () => {
    expect(StudyKindSchema.options).toEqual(["team", "crowd"]);
  });

  it("knows that only a team's coders sign in", () => {
    expect(signsIn("invited")).toBe(true);
    expect(signsIn("signed_up")).toBe(true);
    expect(signsIn("participant_id")).toBe(false);
    expect(signsIn("public")).toBe(false);
  });
});
