// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { CoderResponse, CoderUnitsAssign, CodersUpdate, Distribution } from "@annotinder/contracts";
import { CodersPage } from "./CodersPage";
import { clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";

// A team's Coders page (docs/client.md §7, "Coders"): with "I assign them",
// the units per number of coders and each coder's uncoded units with − and
// + (a draft until Save); with units divided automatically, each coder's
// most units and "Set a custom max".

afterEach(cleanup);

const anna = coder("a1", { name: "Anna" });
const bob = coder("b2", { name: "Bob" });

/** A team with units 1–4, anna with units 1 and 2 (she coded 1), and the way given; its calls. */
function page(distribution: Distribution = { mode: "own" }, coders: CoderResponse[] = [anna, bob]) {
  const assignCoderUnits = vi.fn<(body: CoderUnitsAssign) => Promise<void>>(async () => {});
  const updateCoders = vi.fn<(body: CodersUpdate) => Promise<{ coders: CoderResponse[] }>>(async () => ({ coders }));
  const putSetGroup = vi.fn(async (group: string) => ({ name: group, sets: [] }));
  const onDirtyChange = vi.fn();
  const divideUnits = vi.fn(async () => ({ units: 2 }));
  const client = clientWith({ assignCoderUnits, updateCoders, putSetGroup, divideUnits });
  withCache(
    <CodersPage
      client={client}
      onOpenUnits={() => {}}
      onOpenSettings={() => {}}
      unsaved={{ onDirtyChange, registerSave: () => {} }}
    />,
    [
      [STUDY_KEY, study()],
      [[...STUDY_KEY, "coders"], { coders, unassigned: { live: null, draft: 2 } }],
      [[...STUDY_KEY, "coders", "distribution"], { draft: distribution, deployed: null }],
      [[...STUDY_KEY, "coders", "units"], { coders: [{ coder: "a1", coded: [1], served: [] }] }],
      [[...STUDY_KEY, "units"], [1, 2, 3, 4].map((id) => ({ id }))],
      [
        [...STUDY_KEY, "sets", "draft"],
        [{ name: "coder_set", sets: [{ name: "a1", unitIds: [1, 2], ordered: false }] }],
      ],
    ],
  );
  return { assignCoderUnits, updateCoders, putSetGroup, divideUnits, onDirtyChange };
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const row = (name: string) => screen.getAllByRole("row").find((r) => within(r).queryByText(name))!;

describe("I assign them", () => {
  it("counts the units by their number of coders, unassigned, assigned and done", () => {
    page();
    const table = within(screen.getByRole("table", { name: /Units by their number of coders/ }));
    expect(table.getAllByRole("row").map((r) => r.textContent)).toEqual([
      "CodersUnassignedAssignedDone",
      "02––",
      "1–11",
    ]);
  });

  it("adds units to a coder in a draft: the change shows, Save sends it, and the page reports it as unsaved", async () => {
    const { assignCoderUnits, onDirtyChange } = page();
    // Anna has no uncoded unit she could lose but unit 2; bob can get the two unassigned ones
    fireEvent.click(button("Add units to Bob"));
    const popover = within(await screen.findByRole("dialog", { name: "Add units to Bob" }));
    fireEvent.click(popover.getByRole("button", { name: "All (2)" }));
    fireEvent.click(popover.getByRole("button", { name: "Add 2" }));
    await waitFor(() => expect(within(row("Bob")).getByText("+2")).toBeTruthy());
    expect(button("Add units to Bob").disabled).toBe(true);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    // The way can't change while there are changes
    expect(screen.getByText("Save or revert the changes below first.")).toBeTruthy();
    fireEvent.click(button("Save"));
    await waitFor(() => expect(assignCoderUnits).toHaveBeenCalledWith({ changes: [{ coder: "b2", units: 2 }] }));
  });

  it("takes uncoded units away, and Revert forgets the changes", async () => {
    page();
    fireEvent.click(button("Take units from Anna"));
    const popover = within(await screen.findByRole("dialog", { name: "Take units from Anna" }));
    fireEvent.click(popover.getByRole("button", { name: "Take away 1" }));
    await waitFor(() => expect(within(row("Anna")).getByText("−1")).toBeTruthy());
    expect(button("Take units from Anna").disabled).toBe(true);
    fireEvent.click(button("Revert"));
    await waitFor(() => expect(within(row("Anna")).queryByText("−1")).toBeNull());
  });

  it("distributes the units left over the selected coders (all without a selection), the way chosen", async () => {
    const { divideUnits } = page();
    fireEvent.click(button("Distribute units over the selected coders (all)"));
    const dialog = within(await screen.findByRole("dialog", { name: "Distribute units over coders" }));
    fireEvent.click(dialog.getByRole("radio", { name: /Fewest uncoded first/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Distribute units over coders" }));
    await waitFor(() =>
      expect(divideUnits).toHaveBeenCalledWith(
        "coder_set",
        expect.objectContaining({ units: { from: "all" }, sets: ["a1", "b2"], way: "fewest" }),
      ),
    );
  });
});

describe("test units on the Coders page", () => {
  it("Assign test units takes the units with the most coders", async () => {
    const { putSetGroup } = page();
    expect(screen.getByText(/Test units: none\./)).toBeTruthy();
    fireEvent.click(button("Assign test units"));
    const dialog = within(await screen.findByRole("dialog", { name: "Assign test units" }));
    fireEvent.change(dialog.getByLabelText("Units everyone codes"), { target: { value: "2" } });
    fireEvent.click(dialog.getByRole("button", { name: "Assign test units" }));
    // Units 1 and 2 have a coder (anna), 3 and 4 none
    await waitFor(() =>
      expect(putSetGroup).toHaveBeenCalledWith("test_set", {
        sets: [{ name: "overlap", unitIds: expect.arrayContaining([1, 2]), ordered: false }],
      }),
    );
  });
});

describe("automatically divide units", () => {
  it("shows each coder's most units, the default or their own, and sets a custom max for the selected coders", async () => {
    const divided: Distribution = { mode: "divided", divide: { unitsPerCoder: { max: 20 } } };
    const { updateCoders } = page(divided, [anna, coder("b2", { name: "Bob", maxUnits: 5 })]);
    expect(screen.getByRole("columnheader", { name: "Max units" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Uncoded" })).toBeNull();
    expect(within(row("Anna")).getByText("20")).toBeTruthy();
    expect(within(row("Bob")).getByText("5")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Anna" }));
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "Selected items" })).getByRole("button", {
        name: "Set a custom max…",
      }),
    );
    const dialog = within(screen.getByRole("dialog", { name: "Max units for Anna" }));
    fireEvent.change(dialog.getByRole("spinbutton"), { target: { value: "8" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1"], maxUnits: 8 }));
  });
});
