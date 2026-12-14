// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Divide } from "@annotinder/contracts";
import { DivideEditor } from "./DivideEditor";

afterEach(cleanup);

function edit(divide: Divide) {
  const onChange = vi.fn<(d: Divide) => void>();
  render(<DivideEditor divide={divide} units={200} onChange={onChange} />);
  return onChange;
}

describe("the divided units editor", () => {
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
