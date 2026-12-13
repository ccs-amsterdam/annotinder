// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { StudySettingsPage } from "./StudyOverview";

afterEach(cleanup);

describe("the Settings page", () => {
  it("has how coders join and how coders get units, under Coders", () => {
    withCache(<StudySettingsPage client={clientWith({})} />, [
      [STUDY_KEY, study({ join: { signIn: true } })],
      [[...STUDY_KEY, "coders", "distribution"], { draft: { mode: "all" }, deployed: null, inUse: [] }],
      [[...STUDY_KEY, "units"], [{ id: "u1" }]],
    ]);
    expect(screen.getByText("How coders join and get units")).toBeTruthy();
    expect(screen.getByText("How coders join:")).toBeTruthy();
    expect(screen.getByText("Sign in by email")).toBeTruthy();
    expect(screen.getByText("How coders get units:")).toBeTruthy();
    expect(screen.getByText("All units")).toBeTruthy();
  });
});
