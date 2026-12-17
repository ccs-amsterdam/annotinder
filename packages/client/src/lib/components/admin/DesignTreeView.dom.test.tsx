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
/** An item's (or block's) editor key, by its name or label. */
const key = (title: string) =>
  (
    flattenTree(ITEMS).find((i) =>
      [(i as { name?: string }).name, (i as { label?: string }).label].includes(title),
    ) as unknown as {
      _key: string;
    }
  )._key;
/** The entries of a row's menu, under their group's heading ("Move › Up"; submenus by their place). */
function entries(title: string) {
  menu(title);
  let group = "";
  const found: string[] = [];
  for (const child of screen.getByRole("menu").children) {
    const role = child.getAttribute("role");
    if (role === "separator") group = "";
    else if (role === "menuitem") found.push(group + child.textContent);
    else {
      // A line of inline actions (after its group's name), or a group's heading
      const inline = [...child.querySelectorAll("[role=menuitem]")];
      if (inline.length === 0) group = `${child.textContent} › `;
      else found.push(...inline.map((item) => `${child.textContent} › ${item.getAttribute("aria-label")}`));
    }
  }
  return found;
}
/** A place's submenu of a row's menu: the item types to add there. */
function submenu(title: string, group: string, place: string) {
  expect(entries(title)).toContain(`${group} › ${place}`);
  const trigger = within(screen.getByRole("menu")).getByRole("menuitem", { name: place });
  fireEvent.keyDown(trigger, { key: "ArrowRight" });
  return within(screen.getByRole("menu", { name: place }));
}
/** Adds an item of a type (its label) at a place of a row's menu. */
const add = (title: string, group: string, place: string, type: RegExp) =>
  fireEvent.click(submenu(title, group, place).getByRole("menuitem", { name: type }));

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

  it("are created from the Start row: at the end, and from its menu at the start", () => {
    const { onAdd } = tree();
    fireEvent.click(screen.getByRole("button", { name: /^Create block/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Unit block/ }));
    expect(onAdd).toHaveBeenLastCalledWith({ into: null }, "unit_loop");
    add("Start", "New block", "At the start", /^Coder block/);
    expect(onAdd).toHaveBeenLastCalledWith({ before: key("Intro") }, "coder_block");
  });

  it("have a menu: move, an item inside, a block above or below, delete", () => {
    const { onAdd, names } = tree();
    expect(entries("Intro")).toEqual([
      "Move › Move up",
      "Move › Move down",
      "New item › Inside",
      "New block › Above",
      "New block › Below",
      "Delete…",
    ]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    add("News", "New block", "Below", /^Coder block/);
    expect(onAdd).toHaveBeenLastCalledWith({ after: key("News") }, "coder_block");
    // Inside: at the end of the block
    add("Intro", "New item", "Inside", /^Survey question/);
    expect(onAdd).toHaveBeenLastCalledWith({ into: key("Intro") }, "question");
    pick("Intro", "Move down");
    expect(names()).toEqual(["News", "topic", "Intro", "age", "consent", "framing", "Outro", "done"]);
  });
});

describe("the design tree's items", () => {
  it("have a menu: move, an item above or below, delete (no Move…)", () => {
    tree();
    openAll();
    expect(entries("consent")).toEqual([
      "Move › Move up",
      "Move › Move down",
      "New item › Above",
      "New item › Below",
      "Delete…",
    ]);
  });

  it("add only what fits there", () => {
    const { onAdd } = tree();
    openAll();
    const types = submenu("age", "New item", "Below")
      .getAllByRole("menuitem")
      .map((b) => b.textContent ?? "");
    expect(types.some((t) => t.startsWith("Random groups"))).toBe(true);
    expect(types.some((t) => t.startsWith("How the unit looks"))).toBe(false);
    expect(types.some((t) => t.startsWith("Unit block"))).toBe(false);
    fireEvent.click(screen.getByRole("menuitem", { name: /^Random groups/ }));
    expect(onAdd).toHaveBeenLastCalledWith({ after: key("age") }, "experiment");
  });

  it("move up and down at their own level, from their menu", () => {
    const { names } = tree();
    openAll();
    // The first at its level can't move up (out of its block: drag it)
    expect(menu("age").getByRole("menuitem", { name: "Move up" }).hasAttribute("data-disabled")).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    pick("consent", "Move up");
    expect(names()).toEqual(["Intro", "consent", "age", "framing", "News", "topic", "Outro", "done"]);
  });

  it("deletes one from its menu, and the selected ones from the bar (no bulk move)", () => {
    const { names, onDelete } = tree();
    openAll();
    pick("age", "Delete…");
    expect(onDelete).toHaveBeenLastCalledWith(["age"]);
    // No tick boxes: Ctrl-click selects, and a selected block brings its items, marked with it
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByText("News"), { ctrlKey: true });
    expect(row("topic").hasAttribute("data-selected")).toBe(true);
    fireEvent.click(screen.getByText("consent"), { metaKey: true });
    expect(row("consent").hasAttribute("data-selected")).toBe(true);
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
    fireEvent.contextMenu(row("consent"), { clientX: 120, clientY: 340 });
    expect(screen.getByRole("menuitem", { name: "Move up" })).toBeTruthy();
    // Hanging from where the click was, not from the row's ⋯
    const anchor = document.querySelector<HTMLElement>("[aria-hidden=true][data-state=open]")!;
    expect([anchor.style.left, anchor.style.top]).toEqual(["120px", "340px"]);
  });

  it("a plain click on an item, or on the tree's empty space, ends a selection", () => {
    tree();
    openAll();
    fireEvent.click(screen.getByText("consent"), { ctrlKey: true });
    fireEvent.click(screen.getByText("age"), { shiftKey: true });
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByText("done"));
    expect(screen.queryByText(/selected$/)).toBeNull();
    fireEvent.click(screen.getByText("consent"), { ctrlKey: true });
    fireEvent.click(row("consent").parentElement!.parentElement!);
    expect(screen.queryByText(/selected$/)).toBeNull();
  });

  it("Space on a focused row adds it to the selection, or takes it out", () => {
    tree();
    openAll();
    fireEvent.keyDown(row("consent"), { key: " " });
    expect(screen.getByText("1 selected")).toBeTruthy();
    fireEvent.keyDown(row("consent"), { key: " " });
    expect(screen.queryByText(/selected$/)).toBeNull();
  });

  it("a branch adds inside (before its else items); its otherwise row, at the branch's line, adds to the else items", () => {
    const branch = {
      type: "branch",
      label: "Fans",
      condition: { script: "true" },
      children: [question("a")],
      elseChildren: [question("b")],
    };
    const items = ensureKeys([
      { type: "session" },
      { type: "coder_block", label: "Intro", children: [branch] },
    ] as unknown as TopLevelItem[]);
    const { onAdd } = tree({ items });
    open("Intro");
    const fans = flattenTree(items).find((i) => (i as { label?: string }).label === "Fans")!;
    const otherwise = (fans as unknown as { children: { type: string; _key: string }[] }).children.find(isElse)!;
    // Its else items begun: no Otherwise in its menu
    expect(entries("Fans")).toEqual([
      "Move › Move up",
      "Move › Move down",
      "New item › Above",
      "New item › Inside",
      "Delete…",
    ]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    add("Fans", "New item", "Inside", /^Survey question/);
    expect(onAdd).toHaveBeenLastCalledWith({ before: otherwise._key }, "question");
    add("otherwise", "New item", "Inside", /^Survey question/);
    expect(onAdd).toHaveBeenLastCalledWith({ into: otherwise._key }, "question");
    // One level out from the items around it
    const rails = (el: Element) => el.querySelectorAll(":scope > .tree-rail").length;
    const otherwiseRow = screen.getByText("otherwise").closest(".group")!;
    expect(rails(otherwiseRow)).toBe(rails(row("a")) - 1);
    expect(rails(row("b"))).toBe(rails(row("a")));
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
  it("drops an item onto a block into it, at its end, and marks the block while over it", () => {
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
    fireEvent.dragStart(row("done").querySelector("[draggable]")!, { dataTransfer });
    fireEvent.dragOver(row("Intro"), { dataTransfer });
    expect(row("Intro").className).toContain("ring-primary/50");
    fireEvent.drop(row("Intro"), { dataTransfer });
    expect(names()).toEqual(["Intro", "age", "consent", "framing", "done", "News", "topic", "Outro"]);
  });
  it("keeps the mark while the pointer crosses a row's parts or a gap, and a drop in the gap goes there", () => {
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
    const list = row("Intro").closest("[data-drag-list]")!;
    fireEvent.dragStart(row("done").querySelector("[draggable]")!, { dataTransfer });
    fireEvent.dragOver(row("Intro"), { dataTransfer });
    // Into the list, over the row, then into a gap: still marked
    fireEvent.dragEnter(list, { dataTransfer });
    fireEvent.dragEnter(row("Intro"), { dataTransfer });
    fireEvent.dragLeave(row("Intro"), { dataTransfer });
    expect(row("Intro").className).toContain("ring-primary/50");
    fireEvent.dragOver(list, { dataTransfer });
    fireEvent.drop(list, { dataTransfer });
    expect(names()).toEqual(["Intro", "age", "consent", "framing", "done", "News", "topic", "Outro"]);
  });
  it("unmarks the row when the pointer leaves the tree", () => {
    tree();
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
    const list = row("Intro").closest("[data-drag-list]")!;
    fireEvent.dragStart(row("done").querySelector("[draggable]")!, { dataTransfer });
    fireEvent.dragEnter(list, { dataTransfer });
    fireEvent.dragOver(row("Intro"), { dataTransfer });
    fireEvent.dragLeave(list, { dataTransfer });
    expect(row("Intro").className).not.toContain("ring-primary/50");
  });
});
