// @vitest-environment happy-dom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { TopLevelItem } from "@annotinder/contracts";
import { deleteItems, ensureKeys, moveAllTo } from "../../design/itemEdit";
import { flattenTree, isElse } from "../../codebook/tree";
import { DesignTreeView } from "./DesignTreeView";

// The design tree as a list (docs/client.md, "Lists"): each item's menu,
// the selected items' bar, and moving.

afterEach(cleanup);

const question = (name: string) => ({ type: "question", name, variable: { type: "confirm", question: "?" } });

/** The Study entry, then a block (age, consent), a loop (its layout and topic) and a block (done). */
const ITEMS = ensureKeys([
  { type: "session" },
  { type: "coder_block", label: "Intro", children: [question("age"), question("consent")] },
  {
    type: "unit_loop",
    id: "loop_1",
    label: "News",
    children: [{ type: "layout", template: "$unit.text" }, question("topic")],
  },
  { type: "coder_block", label: "Outro", children: [question("done")] },
] as unknown as TopLevelItem[]);

/** The tree, keeping what it changes; `names()`: the items in tree order. */
function tree() {
  let latest = ITEMS;
  const onDelete = vi.fn();
  function Tree() {
    const [items, setItems] = useState(ITEMS);
    latest = items;
    return (
      <DesignTreeView
        items={items}
        selected={null}
        onSelect={() => {}}
        onAdd={() => {}}
        onAddElse={() => {}}
        onDelete={(keys) => {
          onDelete(keys.map(name));
          setItems(deleteItems(items, keys));
        }}
        onMove={(keys, position) => setItems(moveAllTo(items, keys, position))}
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
  render(<Tree />);
  const names = () =>
    flattenTree(latest)
      .filter((i) => i.type !== "session" && i.type !== "layout" && !isElse(i))
      .map((i) => (i as { name?: string; label?: string }).name ?? (i as { label?: string }).label);
  return { names, onDelete };
}

function menu(title: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: `Actions for ${title}` }), { key: "Enter" });
  return within(screen.getByRole("menu"));
}
const pick = (title: string, item: string) => fireEvent.click(menu(title).getByRole("menuitem", { name: item }));
const row = (title: string) => screen.getByRole("button", { name: `Actions for ${title}` }).closest("[data-drag-row]")!;

describe("the design tree's items", () => {
  it("move up and down at their own level, from their menu", () => {
    const { names } = tree();
    // The first at its level can't move up (out of its block: that is Move…)
    expect(menu("age").getByRole("menuitem", { name: "Move up" }).hasAttribute("data-disabled")).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    pick("consent", "Move up");
    expect(names()).toEqual(["Intro", "consent", "age", "News", "topic", "Outro", "done"]);
    pick("consent", "Move down");
    expect(names()).toEqual(["Intro", "age", "consent", "News", "topic", "Outro", "done"]);
  });

  it("Move… in the menu moves that item to a place picked in the tree", () => {
    const { names } = tree();
    pick("age", "Move…");
    expect(screen.getByText(/on a row to move 1 item below it/)).toBeTruthy();
    // Below done: its row's + is "move below this item" now, and the menus are away
    expect(screen.queryByRole("button", { name: "Actions for done" })).toBeNull();
    const done = screen.getByText("done").closest(".group") as HTMLElement;
    fireEvent.click(within(done).getByTitle(/^Move/));
    expect(names()).toEqual(["Intro", "consent", "News", "topic", "Outro", "done", "age"]);
  });

  it("Escape stops moving, and leaves the selection", () => {
    tree();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select consent" }));
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "Selected items" })).getByRole("button", { name: "Move…" }),
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText(/on a row to move/)).toBeNull();
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("deletes one from its menu, and the selected ones from the bar", () => {
    const { names, onDelete } = tree();
    pick("age", "Delete…");
    expect(onDelete).toHaveBeenLastCalledWith(["age"]);
    // A selected loop brings its items: they are selected with it
    fireEvent.click(screen.getByRole("checkbox", { name: "Select News" }));
    const topic = screen.getByRole<HTMLInputElement>("checkbox", { name: "Select topic" });
    expect([topic.checked, topic.disabled]).toEqual([true, true]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select consent" }));
    const bar = within(screen.getByRole("toolbar", { name: "Selected items" }));
    expect(bar.getByText("2 selected")).toBeTruthy();
    fireEvent.click(bar.getByRole("button", { name: "Delete…" }));
    expect(onDelete).toHaveBeenLastCalledWith(["consent", "News"]);
    expect(names()).toEqual(["Intro", "Outro", "done"]);
  });

  it("opens an item's menu on a right-click on its row", () => {
    tree();
    fireEvent.contextMenu(row("consent"));
    expect(screen.getByRole("menuitem", { name: "Move…" })).toBeTruthy();
  });

  it("Ctrl-click on an item selects it, instead of opening it", () => {
    tree();
    fireEvent.click(screen.getByText("consent"), { ctrlKey: true });
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("drags an item by its handle onto another's place", () => {
    const { names } = tree();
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
    fireEvent.dragStart(row("age").querySelector("[draggable]")!, { dataTransfer });
    fireEvent.dragOver(row("done"), { dataTransfer });
    fireEvent.drop(row("done"), { dataTransfer });
    expect(names()).toEqual(["Intro", "consent", "News", "topic", "Outro", "done", "age"]);
  });
});
