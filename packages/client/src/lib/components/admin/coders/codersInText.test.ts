import { describe, expect, it } from "vitest";
import { codersInText } from "./codersInText";
import { coder } from "./codersPageFixtures";

describe("who is in", () => {
  it("says nothing while no coder is in", () => {
    expect(codersInText([])).toBeNull();
  });

  it("counts the coders, and those who can still continue", () => {
    const coders = [coder("a1"), coder("b2", { access: "finished" }), coder("c3", { access: "blocked" })];
    expect(codersInText(coders)).toBe("3 coders are in; 1 can still continue.");
    expect(codersInText([coder("a1")])).toBe("1 coder is in; 1 can still continue.");
  });
});
