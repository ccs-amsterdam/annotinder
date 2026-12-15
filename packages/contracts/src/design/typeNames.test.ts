import { describe, expect, it } from "vitest";
import { validateDesignItems } from "./validation.js";

const session = { type: "session" };
const errors = (items: object[]) =>
  validateDesignItems(items as never)
    .filter((i) => !i.warning)
    .map((i) => i.message);

describe("the names of types in a stored design", () => {
  const swipe = (type: string) => ({
    type: "unit_loop",
    id: "loop_1",
    children: [
      { type: "layout", template: "" },
      {
        type: "question",
        name: "q",
        variable: { type, question: "?", options: [{ value: "no" }, { value: "yes" }] },
      },
    ],
  });

  it("a swipe question is `swipe` (the product's name is not a type)", () => {
    expect(errors([session, swipe("swipe")])).toEqual([]);
    expect(errors([session, swipe("annotinder")])).not.toEqual([]);
  });

  const experiment = (variable: object) => ({
    type: "coder_block",
    children: [{ type: "experiment", name: "arm", variable }],
  });
  const options = [{ value: "a" }, { value: "b" }];

  it("an experiment's variable is `experiment`; its groups get no units", () => {
    expect(errors([session, experiment({ type: "experiment", draw: "balanced", options })])).toEqual([]);
    const linked = [{ value: "a", units: "a" }];
    expect(errors([session, experiment({ type: "experiment", draw: "balanced", options: linked })])).toEqual([
      expect.stringContaining("units"),
    ]);
    // The names from before the release are not accepted
    expect(errors([session, experiment({ type: "random", draw: "balanced", options })])).not.toEqual([]);
    expect(errors([session, experiment({ type: "experiment", draw: "balanced", options, units: true })])).toEqual([
      expect.stringContaining("units"),
    ]);
  });
});
