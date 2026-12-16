// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { DivideUnits, SetGroupResponse } from "@annotinder/contracts";
import { clientWith, STUDY_KEY, withCache } from "../../coders/codersPageFixtures";
import { DivideUnitsDialog } from "./DivideUnitsDialog";

// The Units page's one dialog: which units, order by, stratify by, over parts.

afterEach(cleanup);

const PARTS: SetGroupResponse = { name: "part_set", sets: [{ name: "pre", unitIds: [1], ordered: false }] };

function dialog(from = {}, divided = 2) {
  const divideUnits = vi.fn<(group: string, body: DivideUnits) => Promise<{ units: number }>>(async () => ({
    units: divided,
  }));
  const onClose = vi.fn();
  withCache(<DivideUnitsDialog client={clientWith({ divideUnits })} target="parts" from={from} onClose={onClose} />, [
    [[...STUDY_KEY, "units"], [1, 2, 3, 4].map((id) => ({ id }))],
    [
      [...STUDY_KEY, "units", "fields"],
      [
        { name: "topic", type: "text" },
        { name: "year", type: "number" },
      ],
    ],
    [[...STUDY_KEY, "sets", "draft"], [PARTS]],
  ]);
  return { divideUnits, onClose };
}

describe("dividing units", () => {
  it("splits the selected units into named parts, ordered and stratified by columns", async () => {
    const { divideUnits, onClose } = dialog({ selected: [2, 3] });
    expect(screen.getByRole("radio", { name: "The selected units (2)" })).toHaveProperty("checked", true);
    fireEvent.change(screen.getByRole("textbox", { name: "Names" }), { target: { value: "a\nb" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Add a column to order by" }), { target: { value: "year" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Add a column to stratify by" }), {
      target: { value: "topic" },
    });
    expect(screen.getByText(/Each part gets the same mix/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Split into parts" }));
    await waitFor(() =>
      expect(divideUnits).toHaveBeenCalledWith(
        "part_set",
        expect.objectContaining({
          units: { from: "ids", ids: [2, 3] },
          sets: ["a", "b"],
          orderBy: ["year"],
          stratifyBy: ["topic"],
        }),
      ),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("gives the units without a value one of the column's values", async () => {
    const { divideUnits } = dialog();
    fireEvent.click(screen.getByRole("radio", { name: "The units without a value (3)" }));
    fireEvent.click(screen.getByRole("button", { name: "Split into parts" }));
    await waitFor(() =>
      expect(divideUnits).toHaveBeenCalledWith(
        "part_set",
        expect.objectContaining({ units: { from: "ids", ids: [2, 3, 4] }, sets: ["pre"] }),
      ),
    );
  });

  it("says when no unit was divided, and stays open", async () => {
    const { onClose } = dialog({}, 0);
    fireEvent.click(screen.getByRole("button", { name: "Split into parts" }));
    expect(await screen.findByText("No units to divide.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
