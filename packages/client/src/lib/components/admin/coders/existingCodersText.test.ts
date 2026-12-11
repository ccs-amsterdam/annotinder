import { describe, expect, it } from "vitest";
import type { CoderChange } from "@annotinder/contracts";
import {
  changeLines,
  changeTitle,
  defaultChoice,
  storedChoiceText,
  unansweredText,
  type ChangedSetting,
} from "./existingCodersText";

const change = (extra: Partial<CoderChange> = {}, affected: Partial<CoderChange["affected"]> = {}): CoderChange => ({
  choice: null,
  choices: ["keep", "move", "block"],
  affected: { canContinue: 6, reopenable: 2, finished: 14, ...affected },
  ...extra,
});
const JOIN: ChangedSetting = { setting: "join" };
const toAll: ChangedSetting = { setting: "distribution", from: "own", to: "all" };

describe("the question about coders who are in", () => {
  it("says who can still continue, how they get units now, and asks to move them; then who finished", () => {
    expect(changeLines(change(), toAll)).toEqual([
      "6 coders can still continue (2 of them finished, but can reopen). They get the units of their set. Move them to all units too?",
      "14 coders finished: nothing changes for them.",
    ]);
  });

  it("without Move (a set per coder), several ways, nobody finished or reopening: says only what holds", () => {
    const toOwn: ChangedSetting = { setting: "distribution", from: null, to: "own" };
    expect(
      changeLines(change({ choices: ["keep", "block"] }, { canContinue: 1, reopenable: 0, finished: 0 }), toOwn),
    ).toEqual(["1 coder can still continue. They get units another way. What happens to them?"]);
  });

  it("for sign-in turned on: they joined by the link", () => {
    expect(changeTitle(JOIN)).toBe("Coders who joined without signing in");
    expect(changeLines(change({ choices: ["keep", "block"] }), JOIN)[0]).toBe(
      "6 coders can still continue (2 of them finished, but can reopen). They joined by the link, without signing in. Can they still continue that way?",
    );
  });

  it("starts on Block when sign-in is turned on, on Keep for the distribution", () => {
    expect(defaultChoice(change({ choices: ["keep", "block"] }), JOIN)).toBe("block");
    expect(defaultChoice(change(), toAll)).toBe("keep");
    expect(defaultChoice(change({ choices: ["move"] }), toAll)).toBe("move");
  });
});

describe("the stored answer under a setting", () => {
  it("says what the next deploy does to the coders who can still continue", () => {
    expect(storedChoiceText(change({ choice: "keep" }), toAll)).toBe(
      "At the next deploy: 6 coders keep the units of their set.",
    );
    expect(storedChoiceText(change({ choice: "move" }), toAll)).toBe("At the next deploy: 6 coders move to all units.");
    expect(storedChoiceText(change({ choice: "block" }, { canContinue: 1 }), toAll)).toBe(
      "At the next deploy: 1 coder is blocked.",
    );
    expect(storedChoiceText(change({ choice: "keep" }, { canContinue: 1 }), { ...toAll, from: null })).toBe(
      "At the next deploy: 1 coder keeps the way they get units.",
    );
  });

  it("is nothing without an answer or without coders who can continue; an open question says so", () => {
    expect(storedChoiceText(change(), toAll)).toBeNull();
    expect(storedChoiceText(change({ choice: "keep" }, { canContinue: 0 }), toAll)).toBeNull();
    expect(unansweredText(change())).toMatch(/This affects 6 coders who can still continue/);
    expect(unansweredText(change({ choice: "keep" }))).toBeNull();
    expect(unansweredText(change({}, { canContinue: 0 }))).toBeNull();
  });
});
