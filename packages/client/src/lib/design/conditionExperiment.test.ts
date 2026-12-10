import { describe, expect, it } from "vitest";
import { validateDesignItems, type TopLevelItem } from "@annotinder/contracts";
import { unitsCondition, withUnitsCondition } from "./conditionExperiment";

const loop = { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }] } as TopLevelItem;

describe("units by condition", () => {
  it("adds an experiment at the start whose conditions select units, with a free name", () => {
    const items = withUnitsCondition([loop]);
    expect(unitsCondition(items)).toBe("condition");
    expect(items[0]).toMatchObject({ type: "experiment", variable: { selectsUnits: true } });
    expect(validateDesignItems([{ type: "session" }, ...items]).filter((i) => !i.warning)).toEqual([]);
    const taken = [{ type: "question", name: "condition", variable: { type: "confirm", question: "?" } }, loop];
    expect(unitsCondition(withUnitsCondition(taken as TopLevelItem[]))).toBe("condition_2");
  });

  it("finds none in a design without one", () => {
    expect(unitsCondition([loop])).toBeNull();
  });
});
