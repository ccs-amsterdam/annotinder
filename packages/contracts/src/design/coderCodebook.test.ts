import { describe, expect, it } from "vitest";
import type { TopLevelItem } from "./item.js";
import { toCoderItems } from "./coderCodebook.js";

describe("the coder codebook", () => {
  it("leaves out how units are handed out, the Session item, and how experiments are drawn", () => {
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      label: "Main",
      order: "random",
      condition: { script: "true" },
      units: { part: "pre", overlap: "after" },
      children: [
        { type: "layout", template: "$unit.text" },
        { type: "question", name: "q", variable: { type: "confirm", question: "?" } },
      ],
    };
    const items = [
      { type: "session" },
      {
        type: "coder_block",
        label: "Groups",
        children: [
          {
            type: "experiment",
            name: "condition",
            variable: {
              type: "experiment",
              draw: "balanced",
              stratify: ["session.wave"],
              options: [{ value: "a", weight: 2, units: "set_a" }],
            },
          },
        ],
      },
      loop,
    ] as TopLevelItem[];
    const { units: _units, ...coderLoop } = loop;
    void _units;
    expect(toCoderItems(items)).toEqual([
      { type: "experiment", name: "condition", variable: { type: "experiment", options: [{ value: "a" }] } },
      coderLoop,
    ]);
  });

  it("gives a unit block's Random groups without their weights", () => {
    const arm = { type: "experiment", name: "arm", variable: { type: "experiment", draw: "random" } };
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      children: [{ ...arm, variable: { ...arm.variable, options: [{ value: "a", weight: 3 }, { value: "b" }] } }],
    };
    expect(toCoderItems([loop] as TopLevelItem[])).toEqual([
      {
        type: "unit_loop",
        id: "loop_1",
        children: [{ ...arm, variable: { type: "experiment", options: [{ value: "a" }, { value: "b" }] } }],
      },
    ]);
  });

  it("gives a coder block's items in its place, under its condition as a branch", () => {
    const question = { type: "question", name: "age", variable: { type: "numeric", question: "Age?" } };
    const end = { type: "end", name: "stop", outcome: "screenout" };
    const items = [
      { type: "coder_block", children: [question] },
      { type: "coder_block", label: "Screen-out", condition: { script: "$var.age.lt(18)" }, children: [end] },
    ] as TopLevelItem[];
    expect(toCoderItems(items)).toEqual([
      question,
      { type: "branch", condition: { script: "$var.age.lt(18)" }, children: [end] },
    ]);
  });
});
