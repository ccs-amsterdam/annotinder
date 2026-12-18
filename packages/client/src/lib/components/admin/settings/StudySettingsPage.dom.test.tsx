// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { StudyUserResponse } from "@annotinder/contracts";
import { clientWith, study, STUDY_KEY, withCache } from "../coders/codersPageFixtures";
import { StudySettingsPage } from "./StudySettingsPage";
import { setSettingsTab } from "./settingsTab";
import { durationText, finishText, reopenText, securityText } from "./settingsText";

afterEach(() => {
  cleanup();
  setSettingsTab("Study");
});

const USERS_KEY = ["admin", "study", 1, "users"];
const ME_KEY = ["admin", "me"];
const person = (userId: number, email: string, extra: Partial<StudyUserResponse> = {}): StudyUserResponse => ({
  userId,
  email,
  name: null,
  role: "ADMIN",
  pending: false,
  disabled: false,
  ...extra,
});

const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));

describe("the Settings page", () => {
  it("Study: the name, then the other settings in a line each, with the way to their tab; who the coders are can't change", () => {
    withCache(<StudySettingsPage client={clientWith({ listDesignVersions: async () => [] })} />, [
      [STUDY_KEY, study({ kind: "crowd", finishMinutes: 3 * 24 * 60, reopenMinutes: 180, contactUserId: 1 })],
      [USERS_KEY, [person(1, "anna@uni.nl", { name: "Anna" }), person(2, "bob@uni.nl", { role: "WRITE" })]],
    ]);
    expect(screen.getByLabelText("Study name")).toBeTruthy();
    expect(screen.getByText(/crowd mode/)).toBeTruthy();
    expect(screen.getByText(/2 people have access · contact person Anna/)).toBeTruthy();
    expect(
      screen.getByText(
        /Time to finish: 3 days after starting\. When coders finish, their session closes after 3 hours\./,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export study" })).toBeTruthy();
    // Not here: the access list and the time limits' inputs
    expect(screen.queryByText("Who has access")).toBeNull();
    expect(screen.queryByText("Time limits")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Change coder sessions/ }));
    expect(screen.getByRole("tab", { name: "Coder sessions" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Time limits")).toBeTruthy();
  });

  it("Access: who has access (you marked), the contact person and security, each saved on its own", () => {
    withCache(<StudySettingsPage client={clientWith({ listDesignVersions: async () => [] })} />, [
      [STUDY_KEY, study({ kind: "crowd", contactUserId: 1 })],
      [USERS_KEY, [person(1, "anna@uni.nl"), person(2, "bob@uni.nl", { role: "WRITE" })]],
      [ME_KEY, { email: "Anna@uni.nl" }],
    ]);
    tab("Access");
    const list = screen.getAllByRole("list")[0]!;
    expect(within(list).getByText("(you)").parentElement!.textContent).toContain("anna@uni.nl");
    expect(screen.getByLabelText("Contact person")).toBeTruthy();
    expect(screen.getByText("Show the contact person to coders")).toBeTruthy();
    expect(screen.getByText(/Sign in again before a sensitive action/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(2);
  });

  it("you, with access but not on the list (the development login): a line on top says so", () => {
    withCache(<StudySettingsPage client={clientWith({ listDesignVersions: async () => [] })} />, [
      [STUDY_KEY, study({ kind: "team" })],
      [USERS_KEY, []],
      [ME_KEY, { email: "dev@example.com" }],
    ]);
    tab("Access");
    expect(screen.getByText("dev@example.com")).toBeTruthy();
    expect(screen.getByText(/Not on this list: your access comes from the development login/)).toBeTruthy();
  });

  it("opens on the tab another page asked for", () => {
    setSettingsTab("Access");
    withCache(<StudySettingsPage client={clientWith({ listDesignVersions: async () => [] })} />, [
      [STUDY_KEY, study({ kind: "team" })],
      [USERS_KEY, []],
    ]);
    expect(screen.getByText("Who has access")).toBeTruthy();
  });
});

describe("the settings in words", () => {
  it("says lengths of time, the time to finish, what happens when coders finish and what sensitive actions need", () => {
    expect([durationText(90), durationText(120), durationText(24 * 60), durationText(1)]).toEqual([
      "90 minutes",
      "2 hours",
      "1 day",
      "1 minute",
    ]);
    expect(finishText({ finishMinutes: null, finishBy: null })).toBe("no limit");
    expect(reopenText(null)).toBe("their session stays open");
    expect(securityText({ stepUp: false, secondFactor: false })).toBe("nothing extra for sensitive actions");
    expect(securityText({ stepUp: true, secondFactor: true })).toBe(
      "sensitive actions need signing in again and a second factor",
    );
  });
});
