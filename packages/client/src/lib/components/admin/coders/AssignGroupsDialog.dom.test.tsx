// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { DivideUnits, SetGroupResponse } from "@annotinder/contracts";
import { AssignGroupsDialog } from "./AssignGroupsDialog";
import { clientWith, STUDY_KEY, withCache } from "./codersPageFixtures";

// Dividing the units into a group set's groups with the Units page's
// "Make groups" (`POST /study/:id/sets/:column/divide`); the server leaves
// the test units out.

afterEach(cleanup);

const UNITS = [1, 2, 3, 4, 5].map((id) => ({ id }));
const TESTS: SetGroupResponse = { name: "test_set", sets: [{ name: "test", unitIds: [5], ordered: false }] };

function dialog(groupSets: SetGroupResponse[] = []) {
  const divideUnits = vi.fn<(group: string, body: DivideUnits) => Promise<{ units: number }>>(async () => ({
    units: 4,
  }));
  const onClose = vi.fn();
  withCache(
    <AssignGroupsDialog
      client={clientWith({ divideUnits })}
      groupSets={groupSets}
      onOpenUnits={() => {}}
      onClose={onClose}
    />,
    [
      [[...STUDY_KEY, "units"], UNITS],
      [
        [...STUDY_KEY, "sets", "draft"],
        [TESTS, ...groupSets],
      ],
    ],
  );
  return { divideUnits, onClose };
}

describe("assigning groups", () => {
  it("divides all units over named groups of a new group set", async () => {
    const { divideUnits, onClose } = dialog();
    fireEvent.change(screen.getByRole("textbox", { name: "Names" }), { target: { value: "pos\nneg" } });
    fireEvent.click(screen.getByRole("button", { name: "Make groups" }));
    await waitFor(() => expect(divideUnits).toHaveBeenCalled());
    const [group, body] = divideUnits.mock.calls[0]!;
    expect(group).toBe("group");
    expect(body).toMatchObject({ units: { from: "all" }, sets: ["pos", "neg"], perUnit: 1 });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("a number of groups, each unit in two; a group set's name must be a field name", async () => {
    const { divideUnits } = dialog();
    const name = screen.getByRole("textbox", { name: "Its name (as in $coder.groups.name)" });
    fireEvent.change(name, { target: { value: "1x" } });
    expect(screen.getByText(/The group set's name:/)).toBeTruthy();
    fireEvent.change(name, { target: { value: "arm" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of groups" }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Groups per unit" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Make groups" }));
    await waitFor(() =>
      expect(divideUnits).toHaveBeenCalledWith(
        "arm",
        expect.objectContaining({ sets: ["g1", "g2", "g3"], perUnit: 2 }),
      ),
    );
  });

  it("divides over an existing group set, stratified by a column", async () => {
    const tone: SetGroupResponse = { name: "tone", sets: [{ name: "a", unitIds: [1], ordered: false }] };
    const { divideUnits } = dialog([tone]);
    expect(screen.getByRole("combobox", { name: "Group set" })).toHaveProperty("value", "tone");
    fireEvent.click(screen.getByRole("button", { name: "Make groups" }));
    await waitFor(() =>
      expect(divideUnits).toHaveBeenCalledWith("tone", expect.objectContaining({ sets: ["g1", "g2"] })),
    );
  });
});
