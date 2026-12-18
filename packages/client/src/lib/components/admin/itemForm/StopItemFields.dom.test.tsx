// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnyVariableType, DesignItem, StopItem } from "@annotinder/contracts";
import { StopItemFields } from "./StopItemFields";

// The form of a "Stop unit if" item: for whom and where, its rules over the
// questions above it, and its reason.

afterEach(cleanup);

const nominal = (...values: string[]): AnyVariableType => ({
  type: "nominal",
  question: "?",
  options: values.map((value) => ({ value })),
});
const questions = [
  { name: "relevant", variable: nominal("yes", "no") },
  { name: "topics", variable: { ...nominal("a", "b"), multiple: true } as AnyVariableType },
  { name: "note", variable: { type: "text", question: "?" } as AnyVariableType },
];

function edited(start: StopItem) {
  let latest = start;
  function Form() {
    const [item, setItem] = useState<StopItem>(start);
    latest = item;
    return (
      <StopItemFields
        item={item}
        questions={questions}
        issues={[]}
        onChange={(next: DesignItem) => setItem(next as StopItem)}
      />
    );
  }
  render(<Form />);
  return () => latest;
}

describe("the stop item's form", () => {
  it("adds a rule on the first question that can have one: coders who agree", () => {
    const item = edited({ type: "stop", reason: "", when: [] });
    fireEvent.change(screen.getByPlaceholderText("done, irrelevant"), { target: { value: "irrelevant" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    expect(item()).toEqual({ type: "stop", reason: "irrelevant", when: [{ question: "relevant", agree: 2 }] });
    // Open answers can't be in a rule
    expect(screen.queryByRole("option", { name: "note" })).toBeNull();
  });

  it("switches a rule to an answer, and a question that can't agree gets one", () => {
    const item = edited({ type: "stop", reason: "done", when: [{ question: "relevant", agree: 2 }] });
    fireEvent.change(screen.getByLabelText("Rule"), { target: { value: "value" } });
    expect(item().when).toEqual([{ question: "relevant", value: "yes", coders: 2 }]);
    fireEvent.change(screen.getByLabelText("Answer"), { target: { value: "no" } });
    fireEvent.change(screen.getByLabelText("Coders"), { target: { value: "1" } });
    expect(item().when).toEqual([{ question: "relevant", value: "no", coders: 1 }]);
    fireEvent.change(screen.getByLabelText("Question"), { target: { value: "topics" } });
    expect(item().when).toEqual([{ question: "topics", value: "a", coders: 1 }]);
    fireEvent.click(screen.getByRole("button", { name: "Remove rule" }));
    expect(item().when).toEqual([]);
  });

  it("keeps the default scope out of the item", () => {
    const item = edited({ type: "stop", reason: "done", when: [{ question: "relevant", agree: 2 }] });
    // The defaults: the coder's group, every unit block
    fireEvent.change(screen.getByDisplayValue("Every unit block"), { target: { value: "this" } });
    expect(item().scope).toEqual({ blocks: "this" });
    fireEvent.change(screen.getByDisplayValue("This unit block"), { target: { value: "all" } });
    expect(item().scope).toBeUndefined();
    fireEvent.change(screen.getByDisplayValue("The coder's group"), { target: { value: "everyone" } });
    expect(item().scope).toEqual({ for: "everyone" });
  });

  it("for the coder only: rules on their own answer, no unit blocks", () => {
    const item = edited({
      type: "stop",
      reason: "done",
      when: [
        { question: "relevant", agree: 2 },
        { question: "topics", value: "b", coders: 3 },
      ],
      scope: { blocks: "this" },
    });
    fireEvent.change(screen.getByDisplayValue("The coder's group"), { target: { value: "me" } });
    expect(item().scope).toEqual({ for: "me" });
    expect(item().when).toEqual([
      { question: "relevant", value: "yes", coders: 1 },
      { question: "topics", value: "b", coders: 1 },
    ]);
    expect(screen.queryByDisplayValue("Every unit block")).toBeNull();
    expect(screen.queryByLabelText("Coders")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add a rule" }));
    expect(item().when[2]).toEqual({ question: "relevant", value: "yes", coders: 1 });
    fireEvent.change(screen.getByDisplayValue("Only this coder"), { target: { value: "group" } });
    expect(item().scope).toBeUndefined();
  });
});
