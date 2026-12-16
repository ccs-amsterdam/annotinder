import {
  collectQuestions,
  itemName,
  type DesignItem,
  type CoderItem,
  type TopLevelItem,
  type InLoopItem,
  type TopLevelQuestionItem,
  type InLoopQuestionItem,
  type UnitLoopItem,
  type VariableValue,
  type Condition,
} from "@annotinder/contracts";
import { describe, expect, it } from "vitest";
import {
  computeLoopSteps,
  computeTopLevelSteps,
  unitConditions,
  findItem,
  findParent,
  flattenTree,
  isInsideUnitLoop,
  itemAtPath,
  keyOf,
} from "./tree";

/** Items by name; conditions (which have none) by their editor key. */
const id = (item: DesignItem) => itemName(item) ?? keyOf(item);

function confirm(name: string): TopLevelQuestionItem {
  return { name, type: "question", variable: { type: "confirm", question: "?" } };
}

function topBranch(name: string, condition: Condition, children: CoderItem[]): CoderItem {
  return { _key: name, type: "branch", condition, children } as CoderItem;
}

function coderBlock(name: string, children: CoderItem[], condition?: Condition): TopLevelItem {
  return { _key: name, type: "coder_block", children, ...(condition ? { condition } : {}) } as TopLevelItem;
}

function inLoopBranch(name: string, condition: Condition, children: InLoopItem[]): InLoopItem {
  return { _key: name, type: "branch", condition, children } as InLoopItem;
}

function unitVar(name: string): InLoopQuestionItem {
  return {
    name,
    type: "question",
    variable: { type: "nominal", question: "?", options: [{ value: "A" }, { value: "B" }] },
  };
}

function unitLoop(name: string, children: InLoopItem[]): UnitLoopItem {
  return { _key: name, type: "unit_loop", id: "loop_1", children } as UnitLoopItem;
}

const answered: VariableValue = { done: true, skip: false };
const code = (c: string): VariableValue => ({ done: true, skip: false, values: [{ value: c }] });

describe("tree utilities", () => {
  const loopNode = unitLoop("main_loop", [
    unitVar("sentiment"),
    inLoopBranch("inner_gate", { script: `$var.sentiment.is("A")` }, [unitVar("followup")]),
    inLoopBranch("unit_gate", { script: "$unit.n > 1" }, [unitVar("long")]),
  ]);

  const items: TopLevelItem[] = [
    coderBlock("intro", [
      confirm("consent"),
      topBranch("gate", { script: "$var.consent.answered" }, [confirm("gated_question")]),
      topBranch("second", { script: "$var.gated_question.answered" }, [confirm("deeper")]),
    ]),
    loopNode,
  ];
  const ctx = { questions: collectQuestions(items).questions };

  it("flattenTree returns all items in document order", () => {
    expect(flattenTree(items).map(id)).toEqual([
      "intro",
      "consent",
      "gate",
      "gated_question",
      "second",
      "deeper",
      "main_loop",
      "sentiment",
      "inner_gate",
      "followup",
      "unit_gate",
      "long",
    ]);
  });

  it("findItem finds items by unique name", () => {
    expect(findItem(items, "sentiment")?.type).toBe("question");
    expect(findItem(items, "unknown")).toBeNull();
  });

  it("findParent finds the parent item", () => {
    expect(id(findParent(items, "gated_question")!)).toBe("gate");
    expect(id(findParent(items, "followup")!)).toBe("inner_gate");
    expect(id(findParent(items, "consent")!)).toBe("intro");
    expect(findParent(items, "main_loop")).toBeNull();
  });

  it("isInsideUnitLoop identifies loop membership", () => {
    expect(isInsideUnitLoop(items, "sentiment")).toBe(true);
    expect(isInsideUnitLoop(items, "followup")).toBe(true);
    expect(isInsideUnitLoop(items, "consent")).toBe(false);
    expect(isInsideUnitLoop(items, "gated_question")).toBe(false);
  });

  describe("computeTopLevelSteps", () => {
    it("excludes a condition's children when false, does not descend into unit_loop", async () => {
      const { steps } = await computeTopLevelSteps(items, {}, ctx);
      expect(steps.map(id)).toEqual(["consent", "main_loop"]);
    });

    it("includes a condition's children when true", async () => {
      const { steps } = await computeTopLevelSteps(items, { consent: answered }, ctx);
      expect(steps.map(id)).toEqual(["consent", "gated_question", "main_loop"]);
    });

    it("treats answers of hidden questions as unanswered", async () => {
      // gated_question was answered, but consent is now skipped: gate hides it, so `second` doesn't show either
      const answers = { consent: { done: true, skip: true }, gated_question: answered };
      const { steps, visible } = await computeTopLevelSteps(items, answers, ctx);
      expect(steps.map(id)).toEqual(["consent", "main_loop"]);
      expect(Object.keys(visible)).toEqual(["consent"]);
    });

    it("excludes a coder block's items when its condition is false", async () => {
      const gated = [...items, coderBlock("later", [confirm("last")], { script: "$var.consent.answered" })];
      expect((await computeTopLevelSteps(gated, {}, ctx)).steps.map(id)).toEqual(["consent", "main_loop"]);
      const { steps } = await computeTopLevelSteps(gated, { consent: answered, gated_question: answered }, ctx);
      expect(steps.map(id)).toEqual(["consent", "gated_question", "deeper", "main_loop", "last"]);
    });
  });

  describe("computeLoopSteps", () => {
    it("gates nested conditions within the loop using per-unit values and unit data", async () => {
      const names = async (unitAnswers: Record<string, VariableValue>, n: number) =>
        (await computeLoopSteps(loopNode, {}, unitAnswers, { n }, ctx)).steps.map(id);
      expect(await names({ sentiment: code("A") }, 1)).toEqual(["sentiment", "followup"]);
      expect(await names({ sentiment: code("B") }, 2)).toEqual(["sentiment", "long"]);
    });

    it("reads a unit's Random groups, drawn by the server, in the whole loop: never a step", async () => {
      const arm = {
        type: "experiment",
        name: "arm",
        variable: { type: "experiment", draw: "random", options: [{ value: "A" }, { value: "B" }] },
      } as InLoopItem;
      const loop = { children: [...loopNode.children, arm] };
      const conditions = unitConditions(loop, { arm: code("B"), sentiment: code("A") });
      expect(conditions).toEqual({ arm: code("B") });
      const steps = await computeLoopSteps(loop, conditions, { sentiment: code("A") }, { n: 1 }, ctx);
      expect(steps.steps.map(id)).toEqual(["sentiment", "followup"]);
      expect(steps.visible.arm).toEqual(code("B"));
    });
  });

  it("itemAtPath follows only children", () => {
    // items[1] is the loop; its first child is "sentiment".
    expect(id(itemAtPath(items, [1, "units", 0, "mode"])!)).toBe("main_loop");
    expect(id(itemAtPath(items, [1, "children", 0, "variable", "question"])!)).toBe("sentiment");
    expect(id(itemAtPath(items, [1, "children", 1, "children", 0])!)).toBe("followup");
    expect(id(itemAtPath(items, [0, "children", 1, "children", 0])!)).toBe("gated_question");
    expect(itemAtPath(items, ["x"])).toBeNull();
  });
});
