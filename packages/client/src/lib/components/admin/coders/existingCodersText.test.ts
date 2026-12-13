import { describe, expect, it } from "vitest";
import type { CoderChange } from "@annotinder/contracts";
import { changeLines, defaultChoice, storedChoiceText, unansweredText } from "./existingCodersText";

const change = (extra: Partial<CoderChange> = {}, affected: Partial<CoderChange["affected"]> = {}): CoderChange => ({
  choice: null,
  choices: ["keep", "block"],
  affected: { canContinue: 6, reopenable: 2, finished: 14, ...affected },
  ...extra,
});

describe("the question about coders who joined by the link, when sign-in is turned on", () => {
  it("says who can still continue and asks; then who finished", () => {
    expect(changeLines(change())).toEqual([
      "6 coders can still continue (2 of them finished, but can reopen). They joined by the link, without signing in. Can they still continue that way?",
      "14 coders finished: nothing changes for them.",
    ]);
    expect(changeLines(change({}, { canContinue: 1, reopenable: 0, finished: 0 }))).toEqual([
      "1 coder can still continue. They joined by the link, without signing in. Can they still continue that way?",
    ]);
  });

  it("starts on Block", () => {
    expect(defaultChoice(change())).toBe("block");
    expect(defaultChoice(change({ choices: ["keep"] }))).toBe("keep");
  });
});

describe("the stored answer under the setting", () => {
  it("says what the next deploy does to the coders who can still continue", () => {
    expect(storedChoiceText(change({ choice: "keep" }))).toBe(
      "At the next deploy: 6 coders who joined without signing in can continue.",
    );
    expect(storedChoiceText(change({ choice: "block" }, { canContinue: 1 }))).toBe(
      "At the next deploy: 1 coder is blocked.",
    );
  });

  it("is nothing without an answer or without coders who can continue; an open question says so", () => {
    expect(storedChoiceText(change())).toBeNull();
    expect(storedChoiceText(change({ choice: "keep" }, { canContinue: 0 }))).toBeNull();
    expect(unansweredText(change())).toMatch(/This affects 6 coders who can still continue/);
    expect(unansweredText(change({ choice: "keep" }))).toBeNull();
    expect(unansweredText(change({}, { canContinue: 0 }))).toBeNull();
  });
});
