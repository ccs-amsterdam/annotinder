// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { UnitField, UnitFilter } from "@annotinder/contracts";
import { UnitsFilter } from "./UnitsFilter";

afterEach(cleanup);

const FIELDS = [
  { name: "topic", type: "text" },
  { name: "year", type: "number" },
] as UnitField[];

describe("the units filter", () => {
  it("adds a condition: a value, or a range of numbers; × removes one", () => {
    const onChange = vi.fn<(filter: UnitFilter) => void>();
    const { rerender } = render(<UnitsFilter fields={FIELDS} filter={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Value" }), { target: { value: "sport" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).toHaveBeenLastCalledWith([{ field: "topic", op: "equals", value: "sport" }]);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Filter column" }), { target: { value: "year" } });
    fireEvent.change(screen.getByRole("combobox", { name: "How" }), { target: { value: "range" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "From" }), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).toHaveBeenLastCalledWith([{ field: "year", op: "range", min: 2000, max: undefined }]);

    rerender(
      <UnitsFilter fields={FIELDS} filter={[{ field: "topic", op: "equals", value: "sport" }]} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove filter topic = sport" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});
