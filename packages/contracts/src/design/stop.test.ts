import { describe, expect, it } from "vitest";
import type { VariableValue } from "../variableValue.js";
import { decidedByOwnAnswers, stopHolds, stopSummary, StopItemSchema, type StopItem } from "./stop.js";
import { validateDesignItems } from "./validation.js";

const nominal = (multiple = false) => ({
  type: "nominal",
  question: "?",
  options: [{ value: "yes" }, { value: "no" }],
  ...(multiple ? { multiple: true } : {}),
});
const question = (name: string, variable: object = nominal()) => ({ type: "question", name, variable });
const stop = (when: object[], extra: object = {}) => ({ type: "stop", reason: "done", when, ...extra });
const loop = (children: object[]) => ({ type: "unit_loop", id: "loop_1", children });
const answer = (value: string): VariableValue => ({ done: true, skip: false, values: [{ value }] });

/** The validation messages of a design, with their paths. */
const issues = (items: object[]) =>
  validateDesignItems(items).map((i) => [i.path.join("."), i.message] as [string, string]);

describe("a stop item", () => {
  it("has a reason and rules; scope defaults to this block and everyone", () => {
    expect(StopItemSchema.safeParse(stop([{ question: "q", agree: 3 }])).success).toBe(true);
    expect(StopItemSchema.safeParse(stop([{ question: "q", value: "yes", coders: 1 }])).success).toBe(true);
    expect(StopItemSchema.safeParse(stop([{ question: "q", agree: 1 }])).success).toBe(false);
    expect(StopItemSchema.safeParse(stop([{ question: "q", agree: 2 }], { scope: { blocks: "all" } })).success).toBe(
      true,
    );
  });

  it("holds when all its rules hold over coders' answers", () => {
    const rule = stop([
      { question: "relevant", value: "no", coders: 1 },
      { question: "tone", agree: 2 },
    ]) as StopItem;
    const coders = [
      { relevant: answer("no"), tone: answer("yes") },
      { relevant: answer("yes"), tone: answer("yes") },
    ];
    expect(stopHolds(rule, coders)).toBe(true);
    expect(stopHolds(rule, coders.slice(0, 1))).toBe(false);
    expect(stopHolds(rule, [{ relevant: answer("yes"), tone: answer("yes") }, coders[1]])).toBe(false);
    // A skipped question is no answer
    expect(
      stopHolds(stop([{ question: "tone", agree: 2 }]) as StopItem, [{ tone: { done: true, skip: true } }, coders[1]]),
    ).toBe(false);
    expect(decidedByOwnAnswers(rule)).toBe(false);
    expect(decidedByOwnAnswers(stop([{ question: "relevant", value: "no", coders: 1 }]) as StopItem)).toBe(true);
    expect(stopSummary(rule)).toBe("1 coder answered relevant = no and 2 coders gave the same answer to tone");
  });

  it("is checked against the design: questions above it in the same unit block", () => {
    const items = [
      loop([
        question("tone"),
        question("topics", nominal(true)),
        question("note", { type: "text", question: "?" }),
        stop([
          { question: "tone", agree: 2 },
          { question: "topics", value: "yes", coders: 1 },
          { question: "topics", agree: 2 },
          { question: "note", value: "x", coders: 1 },
          { question: "tone", value: "maybe", coders: 1 },
          { question: "later", agree: 2 },
          { question: "nope", agree: 2 },
        ]),
        question("later"),
      ]),
    ];
    expect(issues(items)).toEqual([
      ["0.children.3.when.2.question", expect.stringContaining("Coders can't give “the same answer” to 'topics'")],
      ["0.children.3.when.3.question", expect.stringContaining("'note' has no options to answer")],
      ["0.children.3.when.4.value", "'maybe' is not an option of 'tone'"],
      [
        "0.children.3.when.5.question",
        "'later' is asked after “Stop this unit”: a rule can only use the questions above it",
      ],
      ["0.children.3.when.6.question", "'nope' is not a question of this unit block"],
    ]);
  });

  it("for me: rules on the coder's own answer, no blocks", () => {
    const items = [
      loop([
        question("tone"),
        stop(
          [
            { question: "tone", value: "yes", coders: 1 },
            { question: "tone", agree: 2 },
            { question: "tone", value: "no", coders: 2 },
          ],
          { scope: { for: "me", blocks: "all" } },
        ),
      ]),
    ];
    expect(issues(items)).toEqual([
      ["0.children.1.scope.blocks", expect.stringContaining("leave out the unit blocks")],
      ["0.children.1.when.1.agree", expect.stringContaining("coders agreeing means nothing for one coder")],
      ["0.children.1.when.2.coders", "For the coder only, a rule counts 1 coder: the coder"],
    ]);
    const mine = stop([{ question: "tone", value: "no", coders: 1 }], { scope: { for: "me" } }) as StopItem;
    expect(issues([loop([question("tone"), mine])])).toEqual([]);
    expect(stopSummary(mine)).toBe("the coder answered tone = no");
  });

  it("needs a reason and a rule (a new one in the editor has neither)", () => {
    expect(issues([loop([question("tone"), { type: "stop", reason: "", when: [] }])])).toEqual([
      ["0.children.1.reason", "Give the reason the unit stops, e.g. done or irrelevant"],
      ["0.children.1.when", "Add a rule: when the unit stops"],
    ]);
    expect(stopHolds({ when: [] }, [{}])).toBe(false);
    expect(decidedByOwnAnswers({ when: [] })).toBe(false);
  });

  it("goes directly in a unit block", () => {
    const inBranch = loop([
      question("tone"),
      { type: "branch", condition: { script: "true" }, children: [stop([{ question: "tone", agree: 2 }])] },
    ]);
    expect(issues([inBranch])).toEqual([
      [
        "0.children.1.children.0.type",
        "“Stop this unit” goes directly in the unit block, not in “Only for some coders”",
      ],
    ]);
    const inCoderBlock = { type: "coder_block", children: [question("q"), stop([{ question: "q", agree: 2 }])] };
    expect(issues([inCoderBlock]).map(([path]) => path)).toContain("0.children.1.type");
  });
});
