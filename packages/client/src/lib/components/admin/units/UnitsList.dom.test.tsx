// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SetGroupResponse, UnitField, UnitResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Pager } from "../Pager";
import { UnitsList } from "./UnitsList";
import { useUnitSelection } from "./useUnitSelection";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FIELDS = [
  { name: "headline", type: "text" },
  { name: "words", type: "number" },
  { name: "people", type: "list" },
] as UnitField[];

const unit = (id: number, data: UnitResponse["data"] = {}, coded = false, deployed = coded): UnitResponse => ({
  id,
  externalId: `u${id}`,
  data,
  coded,
  deployed,
});

/** The list with its selection, as the Units page keeps it. */
function ListWithSelection(props: Omit<Parameters<typeof UnitsList>[0], "selection">) {
  const selection = useUnitSelection(props.units, props.allUnits);
  return <UnitsList {...props} selection={selection} />;
}

/** A menu item of a unit's row ("⋯": "Actions for <id>"). */
function menuItem(externalId: string, item: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: `Actions for ${externalId}` }), { key: "Enter" });
  return within(screen.getByRole("menu")).getByRole("menuitem", { name: item });
}

/** The units list on one page of units (`page`), of all the study's (`all`, default: the page); `removed`: the removed units. */
function list(page: UnitResponse[], all: UnitResponse[] = page, removed = false) {
  const deleted: number[] = [];
  const restored: number[][] = [];
  const puts: { group: string; body: unknown }[] = [];
  const client = {
    studyId: 1,
    deleteUnit: async (id: number) => void deleted.push(id),
    restoreUnits: async (ids: number[]) => {
      restored.push(ids);
      return [];
    },
    putSetGroup: async (group: string, body: unknown) => {
      puts.push({ group, body });
      return { name: group, sets: [] };
    },
    listDesignVersions: async () => [],
    getUnit: async (id: number) => all.find((u) => u.id === id),
  } as unknown as ResearcherApi;
  const ui = (units: UnitResponse[]) => (
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <ListWithSelection
          client={client}
          units={units}
          allUnits={all}
          fields={FIELDS}
          groups={
            [{ name: "test_set", sets: [{ name: "practice", unitIds: [2], ordered: false }] }] as SetGroupResponse[]
          }
          cells={new Map([["test_set", new Map([[2, "practice # intro"]])]])}
          current={null}
          loading={false}
          removed={removed}
        />
      </ConfirmProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(ui(page));
  const row = (externalId: string) => within(screen.getByText(externalId).closest("tr")!);
  const selected = () =>
    screen.queryByRole("toolbar", { name: "Selected items" })?.textContent?.match(/(\d+) selected/)?.[1] ?? "0";
  return { deleted, restored, puts, row, selected, showPage: (units: UnitResponse[]) => rerender(ui(units)) };
}

describe("the units list", () => {
  it("selects units one by one, and all of the page at once", () => {
    const { selected } = list([unit(1), unit(2), unit(3)]);
    const all = screen.getByLabelText<HTMLInputElement>("Select all units on this page");
    fireEvent.click(screen.getByLabelText("Select u2"));
    expect(selected()).toBe("1");
    expect(all.checked).toBe(false);
    fireEvent.click(all);
    expect(selected()).toBe("3");
    expect(screen.getByLabelText<HTMLInputElement>("Select all units on this page").checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Select u1"));
    expect(selected()).toBe("2");
  });

  it("keeps the units selected on other pages", () => {
    const units = [unit(1), unit(2), unit(7), unit(8)];
    const { selected, showPage } = list(units.slice(2), units);
    fireEvent.click(screen.getByLabelText("Select all units on this page"));
    showPage(units.slice(0, 2));
    const all = () => screen.getByLabelText("Select all units on this page");
    fireEvent.click(all());
    expect(selected()).toBe("4");
    fireEvent.click(all());
    expect(selected()).toBe("2");
  });

  it("shows a list field as its labels, a missing value as –, and a unit's role column", () => {
    const { row } = list([
      unit(1, { headline: "Storm hits coast", words: 120, people: ["Lena", { value: "p2", label: "Tom" }] }),
      unit(2, { headline: "Quiet day" }),
    ]);
    const cells = (externalId: string) =>
      row(externalId)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells("u1").slice(2, 6)).toEqual(["", "Storm hits coast", "120", "Lena; Tom"]);
    expect(cells("u2").slice(2, 6)).toEqual(["practice # intro", "Quiet day", "–", "–"]);
  });

  it("a coded unit is removed, another deleted, from its menu after asking", async () => {
    const { deleted, row } = list([unit(1, {}, true), unit(2)]);
    expect(row("u1").getByTitle(/^Coded: removing it keeps its answers/)).toBeTruthy();
    fireEvent.click(menuItem("u1", "Remove…"));
    const removing = within(await screen.findByRole("dialog", { name: 'Remove unit "u1"?' }));
    expect(removing.getByText(/Coders no longer get it from the next deploy; the answers stay/)).toBeTruthy();
    fireEvent.click(removing.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(deleted).toEqual([1]));
    deleted.length = 0;
    fireEvent.click(menuItem("u2", "Delete…"));
    let dialog = within(await screen.findByRole("dialog", { name: 'Delete unit "u2"?' }));
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(deleted).toEqual([]);
    fireEvent.click(menuItem("u2", "Delete…"));
    dialog = within(await screen.findByRole("dialog", { name: 'Delete unit "u2"?' }));
    fireEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleted).toEqual([2]));
  });

  it("deletes the selected units and removes the coded ones, from the bar, with one question", async () => {
    const { deleted } = list([unit(1, {}, true), unit(2), unit(3)]);
    fireEvent.click(screen.getByLabelText("Select all units on this page"));
    const bar = within(screen.getByRole("toolbar", { name: "Selected items" }));
    expect(bar.getByRole("button", { name: "Put in" })).toBeTruthy();
    fireEvent.click(bar.getByRole("button", { name: "Delete or remove…" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete or remove 3 units?" }));
    expect(
      dialog.getByText(
        "2 units are deleted; 1 coded unit is removed: their answers stay. You can restore removed units.",
      ),
    ).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Delete and remove" }));
    await waitFor(() => expect(deleted).toEqual([1, 2, 3]));
  });

  it("removed units are shown and restored, one or the selected ones", async () => {
    const { restored } = list([unit(1, {}, true), unit(2, {}, false, true)], undefined, true);
    fireEvent.click(menuItem("u1", "Restore"));
    await waitFor(() => expect(restored).toEqual([[1]]));
    fireEvent.click(screen.getByLabelText("Select all units on this page"));
    const bar = within(screen.getByRole("toolbar", { name: "Selected items" }));
    expect(bar.queryByRole("button", { name: "Put in" })).toBeNull();
    fireEvent.click(bar.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(restored).toEqual([[1], [1, 2]]));
  });

  it("a click on a unit's id shows the unit with its fields in full; so does Show in its menu", async () => {
    list([unit(1, { headline: "Storm hits coast", people: ["Lena"] }, true)]);
    fireEvent.click(screen.getByTitle("Show this unit"));
    let dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Storm hits coast")).toBeTruthy();
    expect(dialog.getByText(/^Coded: replace it by uploading it again/)).toBeTruthy();
    expect(dialog.getByText("Lena")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(menuItem("u1", "Show"));
    dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Storm hits coast")).toBeTruthy();
  });

  it("selects with the checkboxes only: a Ctrl-click on a unit's id shows it", async () => {
    const { selected } = list([unit(1), unit(2)]);
    fireEvent.click(screen.getByText("u2"), { ctrlKey: true });
    expect(selected()).toBe("0");
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("changes a unit's kind from its menu: a test unit, or back to a normal unit", async () => {
    const { puts } = list([unit(1), unit(2)]);
    fireEvent.click(menuItem("u1", "Kind…"));
    let dialog = within(await screen.findByRole("dialog", { name: 'Kind of unit "u1"' }));
    expect(dialog.getByLabelText<HTMLInputElement>(/^Normal units/).checked).toBe(true);
    fireEvent.click(dialog.getByLabelText(/^Check units/));
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      group: "test_set",
      body: {
        sets: [
          { name: "practice", unitIds: [2], ordered: false },
          { name: "check", unitIds: [1], ordered: false },
        ],
      },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(menuItem("u2", "Kind…"));
    dialog = within(await screen.findByRole("dialog", { name: 'Kind of unit "u2"' }));
    expect(dialog.getByLabelText<HTMLInputElement>(/^Practice units/).checked).toBe(true);
    fireEvent.click(dialog.getByLabelText(/^Normal units/));
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts[1]).toEqual({ group: "test_set", body: { sets: [] } }));
  });

  it("offers right answers in the menu of a practice or check unit only", async () => {
    list([unit(1), unit(2)]);
    expect(() => menuItem("u1", "Right answers…")).toThrow();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(menuItem("u2", "Right answers…"));
    // The design has no unit block yet
    expect(await screen.findByText(/No unit block checks the answers on practice units yet/)).toBeTruthy();
  });

  it("shows nothing without units", () => {
    list([]);
    expect(document.querySelector("table")).toBeNull();
  });
});

describe("the units table's pages", () => {
  /** A pager over `total` units, 50 a page, that keeps the page shown. */
  function pager(total: number) {
    function Paged() {
      const [offset, setOffset] = useState(0);
      return <Pager offset={offset} total={total} pageSize={50} onOffsetChange={setOffset} />;
    }
    const { container } = render(<Paged />);
    const [previous, next] = screen.queryAllByRole<HTMLButtonElement>("button");
    return { previous, next, text: () => container.textContent };
  }

  it("goes forward and back, and stops at both ends", () => {
    const { previous, next, text } = pager(120);
    expect(text()).toBe("1–50 of 120");
    expect(previous.disabled).toBe(true);
    fireEvent.click(next);
    fireEvent.click(next);
    expect(text()).toBe("101–120 of 120");
    expect(next.disabled).toBe(true);
    fireEvent.click(previous);
    expect(text()).toBe("51–100 of 120");
  });

  it("is not there when the units fit one page", () => {
    expect(pager(50).text()).toBe("");
  });
});
