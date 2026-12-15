// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { StudySettingsPage } from "./StudyOverview";

afterEach(cleanup);

describe("the Settings page", () => {
  it("says who the coders are, under Coders, with the most coders and the contact email address", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "crowd" })]]);
    expect(screen.getByText("Who the coders are")).toBeTruthy();
    expect(screen.getByText("Coders: a crowd.")).toBeTruthy();
    expect(screen.getByLabelText("Most coders")).toBeTruthy();
    expect(screen.getByLabelText("Contact email address")).toBeTruthy();
  });

  it("a team's coders sign in", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [[STUDY_KEY, study({ kind: "team" })]]);
    expect(screen.getByText("Coders: a team.")).toBeTruthy();
    expect(screen.getByText(/coders who sign in/)).toBeTruthy();
  });
});
