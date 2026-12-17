// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { StudySettingsPage } from "./StudyOverview";

afterEach(cleanup);

describe("the Settings page", () => {
  it("says who the coders are, under Coders, with the contact person; the rest is on the Coders page", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "crowd" })]]);
    expect(screen.getByText("Who the coders are")).toBeTruthy();
    expect(screen.getByText("Coders: a crowd.")).toBeTruthy();
    expect(screen.getByLabelText("Contact person")).toBeTruthy();
    expect(screen.getByText("Show the contact person to coders")).toBeTruthy();
    expect(screen.queryByLabelText("Most coders")).toBeNull();
  });

  it("a team's: how they join is on the Coders page", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "team" })]]);
    expect(screen.getByText("Coders: a team.")).toBeTruthy();
    expect(screen.queryByText("Anyone with the link can join")).toBeNull();
  });
});
