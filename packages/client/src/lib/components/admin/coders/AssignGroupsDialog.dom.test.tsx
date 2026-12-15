// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { SetGroupResponse, SetGroupWrite } from "@annotinder/contracts";
import { AssignGroupsDialog } from "./AssignGroupsDialog";
import { clientWith, STUDY_KEY, withCache } from "./codersPageFixtures";

// Dividing the units into a group set's groups at random
// (`PUT /study/:id/sets/:column`); test units are for every group.

afterEach(cleanup);

const UNITS = [1, 2, 3, 4, 5].map((id) => ({ id }));
const TESTS: SetGroupResponse = { name: "test_set", sets: [{ name: "test", unitIds: [5], ordered: false }] };

function dialog(groupSets: SetGroupResponse[] = []) {
  const putSetGroup = vi.fn<(group: string, body: SetGroupWrite) => Promise<void>>(async () => {});
  const deleteSetGroup = vi.fn(async () => {});
  const onClose = vi.fn();
  withCache(
    <AssignGroupsDialog
      client={clientWith({ putSetGroup, deleteSetGroup })}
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
  return { putSetGroup, deleteSetGroup, onClose };
}

describe("assigning groups", () => {
  it("divides the units but the test units over named groups of a new group set", async () => {
    const { putSetGroup, onClose } = dialog();
    fireEvent.change(screen.getByRole("textbox", { name: "The groups' names" }), { target: { value: "pos\nneg" } });
    expect(screen.getByText(/Makes pos \(2\), neg \(2\), at random/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make the groups" }));
    await waitFor(() => expect(putSetGroup).toHaveBeenCalled());
    const [group, body] = putSetGroup.mock.calls[0]!;
    expect(group).toBe("group");
    expect(body.sets.map((s) => s.name)).toEqual(["pos", "neg"]);
    expect(body.sets.flatMap((s) => s.unitIds).sort()).toEqual([1, 2, 3, 4]);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("a number of groups, each unit in two; a group set's name must be a field name", () => {
    dialog();
    fireEvent.change(screen.getByRole("textbox", { name: "Its name (as in $coder.groups.name)" }), {
      target: { value: "1x" },
    });
    expect(screen.getByText(/The group set's name:/)).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Its name (as in $coder.groups.name)" }), {
      target: { value: "arm" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /A number of groups/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of groups" }), { target: { value: "3" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Groups per unit" }), { target: { value: "2" } });
    expect(screen.getByText(/Makes g1 \(\d\), g2 \(\d\), g3 \(\d\)/)).toBeTruthy();
  });

  it("replaces an existing group set's groups, or removes it", async () => {
    const tone: SetGroupResponse = { name: "tone", sets: [{ name: "a", unitIds: [1], ordered: false }] };
    const { deleteSetGroup } = dialog([tone]);
    expect(screen.getByRole("button", { name: "Replace the groups" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove group set tone" }));
    await waitFor(() => expect(deleteSetGroup).toHaveBeenCalledWith("tone"));
  });
});
