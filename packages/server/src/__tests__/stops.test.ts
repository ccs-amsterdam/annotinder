import { describe, expect, it } from "vitest";
import type { StopItem, VariableValue } from "@annotinder/contracts";
import type { LoopInfo } from "../runtime/designItems.js";
import { UnitStops, type StopDesign } from "../runtime/stops.js";
import type { StopAnswer } from "../runtime/types.js";

// Which units a stop item closes, per coder (runtime/stops.ts).

const value = (v: string): VariableValue => ({ done: true, skip: false, values: [{ value: v }] });

/** A design with a loop with this stop item, and a loop after it; the units have a group set "arm". */
function design(item: StopItem): StopDesign {
  const info = { key: "loop_1", stops: [{ item, above: ["q"] }] } as unknown as LoopInfo;
  const next = { key: "loop_2", stops: [] } as unknown as LoopInfo;
  return {
    loops: new Map([
      ["loop_1", info],
      ["loop_2", next],
    ]),
    groupSets: ["arm"],
  };
}

const answer = (sessionId: number, arm: string, v: string): StopAnswer => ({
  unitId: 1,
  sessionId,
  variable: "q",
  value: value(v),
  session: { "groups.arm": arm },
});

describe("stopped units", () => {
  const rule = { question: "q", agree: 2 };

  it("for everyone: any two coders who agree stop the unit for everyone", () => {
    const item: StopItem = { type: "stop", reason: "agreed", when: [rule], scope: { for: "everyone" } };
    const stops = new UnitStops(design(item), [
      answer(1, "x", "yes"),
      answer(2, "y", "yes"),
    ]);
    expect(stops.stoppedIn("loop_1", 1, { "groups.arm": "x" })?.item.reason).toBe("agreed");
    expect(stops.stoppedIn("loop_1", 2, { "groups.arm": "x" })).toBeNull();
    expect(stops.all()).toEqual([{ unitId: 1, loop: "loop_1", reason: "agreed" }]);
  });

  it("for the group: only the coders of the coder's own group count", () => {
    const item: StopItem = { type: "stop", reason: "agreed", when: [rule], scope: { for: "group" } };
    const stops = new UnitStops(design(item), [answer(1, "x", "yes"), answer(2, "y", "yes"), answer(3, "y", "yes")]);
    expect(stops.stoppedIn("loop_1", 1, { "groups.arm": "x" })).toBeNull();
    expect(stops.stoppedIn("loop_1", 1, { "groups.arm": "y" })).not.toBeNull();
    // the status: stopped for some group
    expect(stops.stoppedIn("loop_1", 1, null)).not.toBeNull();
    expect(stops.all()).toEqual([{ unitId: 1, loop: "loop_1", reason: "agreed", group: "arm=y" }]);
  });

  it("in every block (the default), or only in its own", () => {
    const rows = [answer(1, "x", "yes"), answer(2, "x", "yes")];
    const own: StopItem = { type: "stop", reason: "a", when: [rule], scope: { blocks: "this" } };
    expect(new UnitStops(design(own), rows).stoppedIn("loop_2", 1, null)).toBeNull();
    const all: StopItem = { type: "stop", reason: "a", when: [rule] };
    expect(new UnitStops(design(all), rows).stoppedIn("loop_2", 1, null)).not.toBeNull();
  });

  it("for the group (the default) without group sets: for everyone", () => {
    const item: StopItem = { type: "stop", reason: "agreed", when: [rule] };
    const stops = new UnitStops({ ...design(item), groupSets: [] }, [answer(1, "x", "yes"), answer(2, "y", "yes")]);
    expect(stops.stoppedIn("loop_1", 1, { "groups.arm": "x" })).not.toBeNull();
    expect(stops.all()).toEqual([{ unitId: 1, loop: "loop_1", reason: "agreed" }]);
  });

  it("for me: the coder's own answer, skipping the unit in their later blocks only", () => {
    const item: StopItem = {
      type: "stop",
      reason: "irrelevant",
      when: [{ question: "q", value: "no", coders: 1 }],
      scope: { for: "me" },
    };
    const stops = new UnitStops(design(item), [answer(1, "x", "no"), answer(2, "x", "yes")]);
    expect(stops.skippedFor("loop_2", 1, 1)).toBe(true);
    expect(stops.skippedFor("loop_1", 1, 1)).toBe(false);
    expect(stops.skippedFor("loop_2", 1, 2)).toBe(false);
    expect(stops.skippedFor("loop_2", 1, 3)).toBe(false);
    // Not stopped for other coders, nor in the results
    expect(stops.stoppedIn("loop_1", 1, { "groups.arm": "x" })).toBeNull();
    expect(stops.stoppedIn("loop_2", 1, null)).toBeNull();
    expect(stops.all()).toEqual([]);
  });
});
