// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { TopLevelItem } from "@annotinder/contracts";
import { deleteItems, ensureKeys, moveAllTo } from "../../design/itemEdit";
import { flattenTree, isElse } from "../../codebook/tree";
import type { StudyUnits } from "../../design/unitKinds";
import { DesignTreeView } from "./DesignTreeView";

// The design tree as a list (docs/client.md, "Lists"): its blocks (added,
// folded, moved whole), each item's menu, the selected items' bar, and
// moving.

afterEach(cleanup);
beforeEach(() => sessionStorage.clear());

const question = (name: string) => ({ type: "question", name, variable: { type: "confirm", question: "?" } });
const groups = (options: string[]) => ({
  type: "experiment",
  name: "framing",
  variable: { type: "experiment", draw: "random", options: options.map((value) => ({ value })) },
});

/** The Study entry, then a block (age, consent, Random groups), a unit block (its layout and topic) and a block (done). */
const ITEMS = ensureKeys([
  { type: "session" },
  { type: "coder_block", label: "Intro", children: [question("age"), question("consent"), groups(["a", "b"])] },
  {
    type: "unit_loop",
    id: "loop_1",
    label: "News",
    children: [{ type: "layout", template: "$unit.text" }, question("topic")],
  },
  { type: "coder_block", label: "Outro", children: [question("done")] },
] as unknown as TopLevelItem[]);

/** 10 units, 2 of them practice. */
const UNITS: StudyUnits = {
  count: 10,
  groups: [{ name: "test_set", sets: [{ name: "practice", unitIds: [1, 2], ordered: false }] }],
};

/** The tree, keeping what it changes; `names()`: the items in tree order. */
function tree({ studyId = 7, items = ITEMS }: { studyId?: number; items?: TopLevelItem[] } = {}) {
  let latest = items;
  const onDelete = vi.fn();
  const onAdd = vi.fn();
  function Tree() {
    const [now, setItems] = useState(items);
    latest = now;
    return (
      <DesignTreeView
        items={now}
        selected={null}
        onSelect={() => {}}
        onAdd={onAdd}
        onAddElse={() => {}}
        onDelete={(keys) => {
          onDelete(keys.map(name));
          setItems(deleteItems(now, keys));
        }}
        onMove={(keys, position) => setItems(moveAllTo(now, keys, position))}
        studyId={studyId}
        units={UNITS}
      />
    );
  }
  const name = (key: string) => {
    const item = flattenTree(latest).find((i) => (i as { _key?: string })._key === key) as {
      name?: string;
      label?: string;
    };
    return item.name ?? item.label ?? "?";
  };
  const view = render(<Tree />);
  const names = () =>
    flattenTree(latest)
      .filter((i) => i.type !== "session" && i.type !== "layout" && !isElse(i))
      .map((i) => (i as { name?: string; label?: string }).name ?? (i as { label?: string }).label);
  return { names, onDelete, onAdd, view };
}

const open = (block: string) => fireEvent.click(screen.getByRole("button", { name: `Open ${block}` }));
const openAll = () => ["Intro", "News", "Outro"].forEach(open);
function menu(title: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: `Actions for ${title}` }), { key: "Enter" });
  return within(screen.getByRole("menu"));
}
const pick = (title: string, item: string) => fireEvent.click(menu(title).getByRole("menuitem", { name: item }));
const row = (title: string) => screen.getByRole("button", { name: `Actions for ${title}` }).closest("[data-drag-row]")!;

describe("the design tree's blocks", () => {
  it("open folded, each with its summary", () => {
    tree();
    expect(screen.queryByText("age")).toBeNull();
    expect(screen.getByText("2 survey questions · Random groups (2)")).toBeTruthy();
    expect(screen.getByText("Normal and practice units · 1 question · 10 units")).toBeTruthy();
    open("Intro");
    expect(screen.getByText("age")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fold Intro" }));
    expect(screen.queryByText("age")).toBeNull();
  });

  it("stay open while the tab is open (session storage, per study)", () => {
    const first = tree();
    open("News");
    first.view.unmount();
    tree();
    expect(screen.getByText("topic")).toBeTruthy();
    expect(screen.queryByText("age")).toBeNull();
    cleanup();
    // Another study: its own
    tree({ studyId: 8 });
    expect(screen.queryByText("topic")).toBeNull();
  });

  it("work without session storage", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    tree();
    open("Intro");
    expect(screen.getByText("age")).toBeTruthy();
    get.mockRestore();
    set.mockRestore();
  });

  it("are added between blocks and at the end, the two kinds", () => {
    const { onAdd } = tree();
    fireEvent.click(screen.getByRole("button", { name: /^Add a block$/ }));
    expect(screen.getByRole("button", { name: /^Coder block/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Unit block/ }));
    const outro = ITEMS[3] as unknown as { _key: string };
    expect(onAdd).toHaveBeenLastCalledWith({ after: outro._key }, "unit_loop");
    // Between blocks: before the first, and after each
    expect(screen.getAllByRole("button", { name: /^Add a block here/ })).toHaveLength(3);
  });

  it("inside a block, + offers only what fits there", () => {
    tree();
    openAll();
    fireEvent.click(within(row("age") as HTMLElement).getByTitle("Add an item below"));
    const addMenu = screen.getByText('In "Intro"').parentElement!.parentElement!;
    const types = within(addMenu)
      .getAllByRole("button")
      .map((b) => b.textContent ?? "");
    expect(types.some((t) => t.startsWith("Random groups"))).toBe(true);
    expect(types.some((t) => t.startsWith("How the unit looks"))).toBe(false);
    expect(types.some((t) => t.startsWith("Unit block"))).toBe(false);
  });

  it("move whole, among the blocks", () => {
    const { names } = tree();
    pick("Outro", "Move…");
    expect(screen.getByText(/Click Move here between the blocks/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Move here" })[0]!);
    expect(names()).toEqual(["Outro", "done", "Intro", "age", "consent", "framing", "News", "topic"]);
  });
});

describe("the design tree's items", () => {
  it("move up and down at their own level, from their menu", () => {
    const { names } = tree();
    openAll();
    // The first at its level can't move up (out of its block: that is Move…)
    expect(menu("age").getByRole("menuitem", { name: "Move up" }).hasAttribute("data-disabled")).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    pick("consent", "Move up");
    expect(names()).toEqual(["Intro", "consent", "age", "framing", "News", "topic", "Outro", "done"]);
  });

  it("Move… goes within the block or into another block of the same kind", () => {
    const { names } = tree();
    openAll();
    pick("age", "Move…");
    expect(screen.getByText(/on a row to move “age” below it/)).toBeTruthy();
    // Not into the unit block, nor among the blocks
    const topic = screen.getByText("topic").closest(".group") as HTMLElement;
    expect(within(topic).queryByTitle(/^Move/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Move here" })).toBeNull();
    const done = screen.getByText("done").closest(".group") as HTMLElement;
    fireEvent.click(within(done).getByTitle(/^Move/));
    expect(names()).toEqual(["Intro", "consent", "framing", "News", "topic", "Outro", "done", "age"]);
  });

  it("Escape stops moving", () => {
    tree();
    openAll();
    pick("age", "Move…");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText(/on a row to move/)).toBeNull();
  });

  it("deletes one from its menu, and the selected ones from the bar (no bulk move)", () => {
    const { names, onDelete } = tree();
    openAll();
    pick("age", "Delete…");
    expect(onDelete).toHaveBeenLastCalledWith(["age"]);
    // A selected block brings its items: they are selected with it
    fireEvent.click(screen.getByRole("checkbox", { name: "Select News" }));
    const topic = screen.getByRole<HTMLInputElement>("checkbox", { name: "Select topic" });
    expect([topic.checked, topic.disabled]).toEqual([true, true]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select consent" }));
    const bar = within(screen.getByRole("toolbar", { name: "Selected items" }));
    expect(bar.getByText("2 selected")).toBeTruthy();
    expect(bar.queryByRole("button", { name: "Move…" })).toBeNull();
    fireEvent.click(bar.getByRole("button", { name: "Delete…" }));
    expect(onDelete).toHaveBeenLastCalledWith(["consent", "News"]);
    expect(names()).toEqual(["Intro", "framing", "Outro", "done"]);
  });

  it("opens an item's menu on a right-click on its row", () => {
    tree();
    openAll();
    fireEvent.contextMenu(row("consent"));
    expect(screen.getByRole("menuitem", { name: "Move…" })).toBeTruthy();
  });

  it("Ctrl-click on an item selects it, instead of opening it", () => {
    tree();
    openAll();
    fireEvent.click(screen.getByText("consent"), { ctrlKey: true });
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("drags an item by its handle onto another's place, in a block of its kind", () => {
    const { names } = tree();
    openAll();
    const data = new Map<string, string>();
    const dataTransfer = {
      get types() {
        return [...data.keys()];
      },
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      setDragImage: () => {},
      effectAllowed: "",
    };
    const drop = (from: string, onto: string) => {
      fireEvent.dragStart(row(from).querySelector("[draggable]")!, { dataTransfer });
      fireEvent.dragOver(row(onto), { dataTransfer });
      fireEvent.drop(row(onto), { dataTransfer });
    };
    drop("age", "topic");
    expect(names()).toEqual(["Intro", "age", "consent", "framing", "News", "topic", "Outro", "done"]);
    drop("age", "done");
    expect(names()).toEqual(["Intro", "consent", "framing", "News", "topic", "Outro", "done", "age"]);
  });
});
