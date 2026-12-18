// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DesignItem } from "@annotinder/contracts";
import { isElse } from "../../../codebook/tree";
import { BranchForm } from "./ConditionFields";

// A branch's form: its condition, and its Else switch (the else part
// begun or ended here; its items are added in the tree).

afterEach(cleanup);

type Branch = Extract<DesignItem, { type: "branch" }>;
const question = { type: "question", name: "a", variable: { type: "confirm", question: "?" } };

function edited(start: Branch) {
  let latest = start;
  function Form() {
    const [item, setItem] = useState<Branch>(start);
    latest = item;
    return (
      <BranchForm
        item={item}
        questions={[]}
        inLoop={false}
        issues={[]}
        onChange={(next: DesignItem) => setItem(next as Branch)}
      />
    );
  }
  render(<Form />);
  return () => latest;
}

const elseOf = (item: Branch) =>
  (item.children as unknown as { type: string; children?: unknown[] }[]).find(isElse);

describe("a branch's Else switch", () => {
  it("begins an empty else part, and ends it while it is empty", () => {
    const item = edited({ type: "branch", condition: { script: "true" }, children: [question] } as unknown as Branch);
    const toggle = screen.getByRole("checkbox");
    fireEvent.click(toggle);
    expect(elseOf(item())).toMatchObject({ children: [] });
    fireEvent.click(toggle);
    expect(elseOf(item())).toBeUndefined();
  });

  it("can't end an else part that has items", () => {
    edited({
      type: "branch",
      condition: { script: "true" },
      children: [question, { type: "else", _key: "e", children: [question] }],
    } as unknown as Branch);
    const toggle = screen.getByRole("checkbox") as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(toggle.disabled).toBe(true);
  });
});
