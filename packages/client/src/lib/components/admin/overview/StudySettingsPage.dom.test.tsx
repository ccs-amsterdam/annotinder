// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { StudySettingsPage } from "./StudyOverview";

afterEach(cleanup);

describe("the Settings page", () => {
  it("says who the coders are, under Coders; a crowd's link can carry a participant id", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "crowd" })]]);
    expect(screen.getByText("Who the coders are")).toBeTruthy();
    expect(screen.getByText("Coders: a crowd.")).toBeTruthy();
    expect(screen.getByText("The link carries a participant id")).toBeTruthy();
    expect(screen.getByLabelText("Most coders")).toBeTruthy();
  });

  it("a team has no participant id", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "team" })]]);
    expect(screen.getByText("Coders: a team.")).toBeTruthy();
    expect(screen.queryByText("The link carries a participant id")).toBeNull();
    expect(screen.getByText(/coders who sign in/)).toBeTruthy();
  });
});
