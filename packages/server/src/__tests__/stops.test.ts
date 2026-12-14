import { describe, expect, it } from "vitest";
import type { StopItem, VariableValue } from "@annotinder/contracts";
import type { LoopInfo } from "../runtime/designItems.js";
import { UnitStops, type StopDesign } from "../runtime/stops.js";
import type { StopAnswer } from "../runtime/types.js";

// Which units a stop item closes, per coder (runtime/stops.ts).

const value = (v: string): VariableValue => ({ done: true, skip: false, values: [{ value: v }] });

/** A design with one loop and its stop item; its Random groups "arm" give units. */
function design(item: StopItem): StopDesign {
  const info = { key: "loop_1", stops: [{ item, above: ["q"] }] } as unknown as LoopInfo;
  return {
    loops: new Map([["loop_1", info]]),
    conditionLinks: new Map([["loop_1", [{ name: "arm", sets: new Map() }]]]),
  };
}

const answer = (sessionId: number, arm: string, v: string): StopAnswer => ({
  unitId: 1,
  sessionId,
  variable: "q",
  value: value(v),
  session: { arm },
});

describe("stopped units", () => {
  const rule = { question: "q", agree: 2 };

  it("for all groups: any two coders who agree stop the unit for everyone", () => {
    const stops = new UnitStops(design({ type: "stop", reason: "agreed", when: [rule] }), [
      answer(1, "x", "yes"),
      answer(2, "y", "yes"),
    ]);
    expect(stops.stoppedIn("loop_1", 1, { arm: "x" })?.item.reason).toBe("agreed");
    expect(stops.stoppedIn("loop_1", 2, { arm: "x" })).toBeNull();
    expect(stops.all()).toEqual([{ unitId: 1, loop: "loop_1", reason: "agreed" }]);
  });

  it("for each group: only the coders of the coder's own group count", () => {
    const item: StopItem = { type: "stop", reason: "agreed", when: [rule], scope: { groups: "own" } };
    const stops = new UnitStops(design(item), [answer(1, "x", "yes"), answer(2, "y", "yes"), answer(3, "y", "yes")]);
    expect(stops.stoppedIn("loop_1", 1, { arm: "x" })).toBeNull();
    expect(stops.stoppedIn("loop_1", 1, { arm: "y" })).not.toBeNull();
    // the status: stopped for some group
    expect(stops.stoppedIn("loop_1", 1, null)).not.toBeNull();
    expect(stops.all()).toEqual([{ unitId: 1, loop: "loop_1", reason: "agreed", group: "arm=y" }]);
  });

  it("only in its own block, unless its scope is all blocks", () => {
    const rows = [answer(1, "x", "yes"), answer(2, "x", "yes")];
    expect(
      new UnitStops(design({ type: "stop", reason: "a", when: [rule] }), rows).stoppedIn("loop_2", 1, null),
    ).toBeNull();
    const all: StopItem = { type: "stop", reason: "a", when: [rule], scope: { blocks: "all" } };
    expect(new UnitStops(design(all), rows).stoppedIn("loop_2", 1, null)).not.toBeNull();
  });
});
