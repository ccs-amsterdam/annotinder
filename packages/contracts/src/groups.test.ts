import { describe, expect, it } from "vitest";
import { coderGroups, groupValueName, numberedGroups } from "./groups.js";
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

describe("numbered groups", () => {
  it("are g1 to gN", () => {
    expect(numberedGroups(3)).toEqual(["g1", "g2", "g3"]);
  });
});
