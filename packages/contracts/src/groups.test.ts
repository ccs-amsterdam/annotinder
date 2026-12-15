import { describe, expect, it } from "vitest";
import { coderGroups, divideIntoGroups, groupValueName, numberedGroups, parseGroupNames } from "./groups.js";
import { buildScope } from "./design/references.js";
import { evaluateSimpleCondition, parseSimpleCondition, printSimpleCondition } from "./design/condition.js";

describe("a coder's groups", () => {
  it("are kept as session values groups.<set>, read back by group set", () => {
    const session = { coder: "k7", [groupValueName("framing")]: "gain", [groupValueName("topic")]: "eu" };
    expect(coderGroups(session)).toEqual({ framing: "gain", topic: "eu" });
    expect(coderGroups({ coder: "k7" })).toEqual({});
  });

  it("are $coder.groups.<set> in conditions: one answer each, null before they are given", () => {
    const scope = buildScope(new Map(), {}, null, { [groupValueName("framing")]: "gain" });
    expect(scope.$coder?.groups.framing).toEqual({ answered: true, value: "gain", label: "gain" });
    const condition = parseSimpleCondition('$coder.groups.framing.is("gain")')!;
    expect(condition).toEqual({ op: "call", question: "framing", group: true, method: "is", args: ["gain"] });
    expect(printSimpleCondition(condition)).toBe('$coder.groups.framing.is("gain")');
    expect(evaluateSimpleCondition(condition, scope)).toBe(true);
    expect(evaluateSimpleCondition(parseSimpleCondition('$coder.groups.framing.isAny("loss")')!, scope)).toBe(false);
    // Not given yet: no group matches
    expect(evaluateSimpleCondition(condition, buildScope(new Map(), {}))).toBe(false);
  });
});

describe("dividing units into groups", () => {
  it("names the groups from a list, or numbers them", () => {
    expect(parseGroupNames("gain, loss\nloss")).toEqual({ names: ["gain", "loss"] });
    expect(parseGroupNames(" , ")).toEqual({ error: "Name at least one group" });
    expect(parseGroupNames("a;b")).toEqual({ error: expect.stringContaining("no ; or #") });
    expect(numberedGroups(3)).toEqual(["g1", "g2", "g3"]);
  });

  it("puts every unit in as many groups as asked, the groups about equal", () => {
    const units = [1, 2, 3, 4, 5, 6];
    const one = divideIntoGroups(units, { names: ["a", "b"] });
    expect(one.map((g) => g.name)).toEqual(["a", "b"]);
    expect(one.map((g) => g.unitIds.length)).toEqual([3, 3]);
    expect(one.flatMap((g) => g.unitIds).sort()).toEqual(units);
    const two = divideIntoGroups(units, { names: ["a", "b", "c"], perUnit: 2 });
    expect(two.map((g) => g.unitIds.length)).toEqual([4, 4, 4]);
    // Seeded: the same division again
    expect(divideIntoGroups(units, { names: ["a", "b"], seed: 3 })).toEqual(
      divideIntoGroups(units, { names: ["a", "b"], seed: 3 }),
    );
  });
});
