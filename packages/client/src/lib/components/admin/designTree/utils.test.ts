import { describe, expect, it } from "vitest";
import type { TopLevelItem } from "@annotinder/contracts";
import { insertableTypesAt } from "./utils";

const session = { type: "session", _key: "S" };
const question = (key: string) => ({
  type: "question",
  _key: key,
  name: key,
  variable: { type: "confirm", question: "?" },
});
const branch = (key: string, ...children: object[]) => ({
  type: "branch",
  _key: key,
  condition: { script: "true" },
  children,
});
const block = (key: string, ...children: object[]) => ({ type: "coder_block", _key: key, children });
const loop = (key: string) => ({
  type: "unit_loop",
  id: "loop_1",
  _key: key,
  children: [question(`${key}_q`)],
});
const items = (...list: object[]) => list as unknown as TopLevelItem[];

describe("the tree's blocks and branches", () => {
  const design = items(
    session,
    block("C1", branch("B1", question("a"), question("b"))),
    loop("L1"),
    block("C2", branch("B2", question("c"))),
  );

  it("offers blocks at the top level, and items in them; End here only in a branch", () => {
    expect(insertableTypesAt(design, { into: null })).toEqual(["coder_block", "unit_loop"]);
    expect(insertableTypesAt(design, { after: "L1" })).toEqual(["coder_block", "unit_loop"]);
    expect(insertableTypesAt(design, { before: "C1" })).toEqual(["coder_block", "unit_loop"]);
    expect(insertableTypesAt(design, { before: "B1" })).toEqual(["question", "experiment", "branch"]);
    expect(insertableTypesAt(design, { into: "C2" })).toEqual(["question", "experiment", "branch"]);
    expect(insertableTypesAt(design, { after: "a" })).toEqual(["question", "experiment", "branch", "end"]);
    expect(insertableTypesAt(design, { into: "B2" })).toEqual(["question", "experiment", "branch", "end"]);
    expect(insertableTypesAt(design, { into: "L1" })).toEqual([
      "question",
      "layout",
      "branch",
      "stop",
      "experiment",
    ]);
    expect(insertableTypesAt(design, { after: "L1_q" })).toEqual(["question", "layout", "branch", "stop", "experiment"]);
  });
});
