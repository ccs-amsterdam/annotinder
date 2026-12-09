import { describe, expect, it } from "vitest";
import { welcomeBack } from "./welcomeBack";

const loop = (done: number, totalUnits: number | null | undefined) => ({
  loop: `loop_${done}`,
  doneUnitIds: Array.from({ length: done }, (_, i) => i + 1),
  totalUnits,
});

describe("where a coder coming back left off", () => {
  it("is the units finished in all loops, of all they get", () => {
    expect(welcomeBack([loop(12, 30), loop(0, 10)])).toEqual({ done: 12, total: 40 });
  });

  it("is without a total when a loop's number isn't known", () => {
    expect(welcomeBack([loop(12, null), loop(0, 10)])).toEqual({ done: 12, total: null });
    expect(welcomeBack([loop(3, undefined)])).toEqual({ done: 3, total: null });
  });

  it("is nothing for a session without finished units", () => {
    expect(welcomeBack([loop(0, 40)])).toBeNull();
    expect(welcomeBack([])).toBeNull();
  });
});
