import { describe, expect, it } from "vitest";
import {
  loopDependencies,
  shownUnitFields,
  fieldUsage,
  undeclaredFields,
  designSetColumns,
  rightAnswerColumns,
  shownAnswerColumns,
  usedUnitFields,
} from "./shownFields.js";
import { designGroupSets } from "./assignment.js";

const loop = {
  type: "unit_loop",
  id: "loop_1",
  units: { part: "a", overlap: "ignore" },
  children: [
    { type: "layout", template: "{{$unit.headline}} as {{$var.role.label}}" },
    {
      type: "question",
      name: "topic",
      variable: { type: "nominal", question: "Topic of {{$unit.text}}?", options: [{ value: "a" }] },
    },
    {
      type: "branch",
      condition: { script: "$var.topic.is('a') && $var.age.gt(18) && $var.group.is('a') && $var.slot.is('1')" },
      children: [
        { type: "question", name: "tone", variable: { type: "nominal", question: "Tone?", options: [{ value: "x" }] } },
      ],
    },
  ],
};

describe("what unit loops refer to", () => {
  it("lists the unit fields shown", () => {
    expect(shownUnitFields([loop]).sort()).toEqual(["headline", "text"]);
  });

  it("lists the coder-level questions a loop depends on: in its layout and conditions, not its own questions", () => {
    expect(loopDependencies([loop]).get("loop_1")?.sort()).toEqual(["age", "group", "role", "slot"]);
  });
});

describe("fieldUsage", () => {
  it("tells shown fields from fields only conditions use, and answer columns", () => {
    const items = [
      {
        type: "unit_loop",
        id: "loop_1",
        units: {
          check: "after",
          checkAnswers: { questions: [{ question: "topic", answer: "right" }] },
          practiceAnswers: { questions: [{ question: "topic", answer: "key", message: "See $unit.why" }] },
        },
        children: [
          { type: "layout", template: "$unit.title" },
          {
            type: "branch",
            condition: { script: "$unit.year > 2000" },
            children: [
              {
                type: "question",
                name: "topic",
                variable: { type: "nominal", question: "About $unit.title?", options: [{ value: "a" }] },
              },
            ],
          },
          { type: "question", name: "who", variable: { type: "span", question: "Who?", fields: ["body"] } },
        ],
      },
    ];
    expect(Object.fromEntries(fieldUsage(items))).toEqual({
      title: "shown",
      year: "sent",
      body: "shown",
      why: "shown",
      right: "server",
      key: "server",
      test_set: "server",
    });
    expect(undeclaredFields(items, [{ name: "title" }])).toEqual(["body", "why", "year", "key", "right"]);
  });

  it("make a unit version of the fields the design uses, right answers included", () => {
    const items = [
      {
        type: "unit_loop",
        id: "loop_1",
        units: { checkAnswers: { questions: [{ question: "topic", answer: "right" }] } },
        children: [
          { type: "layout", template: "$unit.title {{$unit.right}}" },
          { type: "question", name: "topic", variable: { type: "nominal", question: "?", options: [{ value: "a" }] } },
        ],
      },
    ];
    expect(shownUnitFields(items)).toEqual(["title", "right"]);
    expect(usedUnitFields(items)).toEqual(["title", "right"]);
    expect(rightAnswerColumns(items)).toEqual(["right"]);
    // Shown too: coders get it with every unit
    expect(shownAnswerColumns(items)).toEqual(["right"]);
    const hidden = [{ ...items[0], children: [items[0].children[1]] }];
    expect(usedUnitFields(hidden)).toEqual(["right"]);
    expect(shownAnswerColumns(hidden)).toEqual([]);
  });
});

describe("set columns", () => {
  const items = [
    { type: "session" },
    { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }] },
    {
      type: "coder_block",
      condition: { script: '$coder.groups.framing.is("gain")' },
      children: [
        { type: "question", name: "q", variable: { type: "confirm", question: "{{$coder.groups.topic.value}}" } },
      ],
    },
    {
      type: "unit_loop",
      id: "loop_2",
      units: { part: "post" },
      children: [{ type: "layout", template: "" }],
    },
  ];

  it("are part_set (loop parts): group sets are the units', not the design's", () => {
    expect(designSetColumns(items)).toEqual(["part_set"]);
    expect(Object.fromEntries(fieldUsage(items))).toEqual({ part_set: "server", test_set: "server" });
    // Deploying checks them against the units: never undeclared fields
    expect(undeclaredFields(items, [])).toEqual([]);
    expect(designSetColumns([{ type: "session" }])).toEqual([]);
  });

  it("use the test set in every unit loop, and only role columns the design selects by", () => {
    const loop = { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }] };
    // No loop: a survey uses no unit columns
    expect(fieldUsage([{ type: "session" }]).size).toBe(0);
    expect(Object.fromEntries(fieldUsage([{ type: "session" }, loop]))).toEqual({
      test_set: "server",
    });
    // `$unit.test_set` in a layout: sent with the units
    const shown = { ...loop, children: [{ type: "layout", template: "{{$unit.test_set}}" }] };
    expect(fieldUsage([shown]).get("test_set")).toBe("shown");
    expect(undeclaredFields([shown], [])).toEqual([]);
  });

  it("count the fields a check's end message uses as shown", () => {
    const check = {
      type: "unit_loop",
      id: "loop_1",
      units: {
        check: "after",
        checkAnswers: {
          questions: [{ question: "topic", answer: "right" }],
          health: { start: 1, wrong: -1, message: "See $unit.hint" },
        },
      },
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "topic", variable: { type: "nominal", question: "?", options: [{ value: "a" }] } },
      ],
    };
    expect(fieldUsage([check]).get("hint")).toBe("shown");
    expect(shownUnitFields([check])).toEqual(["hint"]);
    expect(undeclaredFields([check], [])).toContain("hint");
  });
});

describe("the group sets a design reads", () => {
  it("are those of $coder.groups, in conditions and texts", () => {
    expect(designGroupSets([{ type: "session" }])).toEqual([]);
    expect(
      designGroupSets([
        { type: "coder_block", condition: { script: '$coder.groups.framing.is("gain")' }, children: [] },
        { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "{{$coder.groups.topic.label}}" }] },
      ]),
    ).toEqual(["framing", "topic"]);
  });
});
