// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DivideSchema, type AgreementCandidate, type Divide } from "@annotinder/contracts";
import { DivideEditor } from "./DivideEditor";

afterEach(cleanup);

const candidates: AgreementCandidate[] = [
  { question: "topic", loop: "first", problem: null },
  { question: "tone", loop: "first", problem: null },
  { question: "note", loop: "first", problem: "Open text answers can't agree" },
  { question: "frame", loop: "second", problem: null },
];

function edit(divide: Divide) {
  const onChange = vi.fn<(d: Divide) => void>();
  render(<DivideEditor divide={divide} candidates={candidates} units={200} onChange={onChange} />);
  return onChange;
}

describe("the divided units editor", () => {
  it("switches to agreeing coders with room above them, on the first usable question", () => {
    const onChange = edit({ codersPerUnit: { min: 1 } });
    fireEvent.change(screen.getByLabelText("Each unit is coded until"), { target: { value: "agree" } });
    const divide = onChange.mock.lastCall![0];
    expect(divide).toEqual({ until: { agree: 2, questions: ["topic"] }, codersPerUnit: { max: 3 } });
    expect(DivideSchema.safeParse(divide).success).toBe(true);
  });

  it("switches back to a number of coders, keeping it", () => {
    const onChange = edit({ until: { agree: 3, questions: ["topic"] }, codersPerUnit: { max: 5 } });
    fireEvent.change(screen.getByLabelText("Each unit is coded until"), { target: { value: "coders" } });
    expect(onChange.mock.lastCall![0]).toEqual({ codersPerUnit: { min: 3, max: 5 } });
  });

  it("raises the most coders with the coders a unit needs", () => {
    const onChange = edit({ codersPerUnit: { min: 1, max: 2 } });
    fireEvent.change(screen.getByLabelText("Coders per unit"), { target: { value: "4" } });
    expect(onChange.mock.lastCall![0]).toEqual({ codersPerUnit: { min: 4, max: 4 } });
  });

  it("leaves out empty units per coder", () => {
    const onChange = edit({ codersPerUnit: { min: 1 }, unitsPerCoder: { max: 10 } });
    fireEvent.change(screen.getByLabelText("Max units per coder"), { target: { value: "" } });
    expect(onChange.mock.lastCall![0]).toEqual({ codersPerUnit: { min: 1 } });
  });

  it("chooses one agreement question per loop, and can't choose one with a problem", () => {
    const onChange = edit({ until: { agree: 2, questions: ["topic"] }, codersPerUnit: { max: 3 } });
    const first = screen.getByLabelText<HTMLSelectElement>("Agreement question in first");
    expect(first.value).toBe("topic");
    expect(screen.getByRole<HTMLOptionElement>("option", { name: /note/ }).disabled).toBe(true);
    fireEvent.change(first, { target: { value: "tone" } });
    expect(onChange.mock.lastCall![0].until!.questions).toEqual(["tone"]);
    fireEvent.change(screen.getByLabelText("Agreement question in second"), { target: { value: "frame" } });
    expect(onChange.mock.lastCall![0].until!.questions).toEqual(["topic", "frame"]);
  });

  it("leaves the batch size empty for one batch of all units; a size shows as a share of the units", () => {
    const onChange = edit({ codersPerUnit: { min: 1 } });
    const size = screen.getByLabelText<HTMLInputElement>("Units in a batch");
    expect(size.value).toBe("");
    fireEvent.change(size, { target: { value: "50" } });
    expect(onChange.mock.lastCall![0]).toEqual({ codersPerUnit: { min: 1 }, batchSize: 50 });
    cleanup();
    const again = edit({ codersPerUnit: { min: 1 }, batchSize: 50 });
    expect(screen.getByText("50 of 200 units (25%)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Units in a batch"), { target: { value: "" } });
    expect(again.mock.lastCall![0]).toEqual({ codersPerUnit: { min: 1 } });
  });
});
