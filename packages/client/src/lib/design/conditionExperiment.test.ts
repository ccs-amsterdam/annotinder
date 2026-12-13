import { describe, expect, it } from "vitest";
import { validateDesignItems, type TopLevelItem } from "@annotinder/contracts";
import { unitsConditions, withUnitsCondition } from "./conditionExperiment";

const loop = { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }] } as TopLevelItem;

describe("units by condition", () => {
  it("adds Random groups at the start, a group per condition set, with a free name", () => {
    const items = withUnitsCondition([loop], ["a", "b"]);
    expect(unitsConditions(items)).toEqual(["condition"]);
    expect(items[0]).toMatchObject({
      type: "coder_block",
      children: [
        {
          type: "experiment",
          variable: {
            options: [
              { value: "a", units: "a" },
              { value: "b", units: "b" },
            ],
          },
        },
      ],
    });
    expect(validateDesignItems([{ type: "session" }, ...items]).filter((i) => !i.warning)).toEqual([]);
    const question = { type: "question", name: "condition", variable: { type: "confirm", question: "?" } };
    const taken = [{ type: "coder_block", children: [question] }, loop] as TopLevelItem[];
    expect(unitsConditions(withUnitsCondition(taken, ["a"]))).toEqual(["condition_2"]);
  });

  it("finds none in a design without one", () => {
    expect(unitsConditions([loop])).toEqual([]);
  });
});
