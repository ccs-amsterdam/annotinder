import { describe, it, expect } from "vitest";
import type { TopLevelItem, DesignItem } from "@annotinder/contracts";
import {
  canMoveAllTo,
  canMoveItemTo,
  dropInto,
  dropPosition,
  insertAt,
  levelMoves,
  moveAllTo,
  moveChanges,
  topmostSelected,
  canMoveToRootEnd,
  deleteItem,
  insertItem,
  insertItemBefore,
  moveItemTo,
  moveToRootEnd,
  updateItem,
} from "./itemEdit";
import { flattenTree, keyOf } from "../codebook/tree";

/** A condition; it has no name, so the tests identify it by its editor key. */
function cond(key: string, children: DesignItem[] = []): TopLevelItem {
  return {
    _key: key,
    type: "branch",
    condition: { script: "true" },
    children,
  } as unknown as TopLevelItem;
}

/** A coder block, by its editor key. */
function block(key: string, children: DesignItem[] = []): TopLevelItem {
  return { _key: key, type: "coder_block", children } as unknown as TopLevelItem;
}

describe("itemEdit", () => {
  describe("insertItem", () => {
    it("appends a new root item when parent is null", () => {
      const items: TopLevelItem[] = [cond("a")];
      const next = insertItem(items, null, cond("b"));
      expect(next.map(keyOf)).toEqual(["a", "b"]);
    });

    it("appends a child under an existing parent", () => {
      const items: TopLevelItem[] = [cond("a")];
      const next = insertItem(items, "a", cond("child"));
      expect(flattenTree(next).map(keyOf)).toEqual(["a", "child"]);
    });
  });

  describe("insertItemBefore", () => {
    it("inserts an item before the specified root item", () => {
      const items: TopLevelItem[] = [cond("b"), cond("c")];
      const next = insertItemBefore(items, "b", cond("a"));
      expect(next.map(keyOf)).toEqual(["a", "b", "c"]);
    });

    it("inserts an item before a middle item", () => {
      const items: TopLevelItem[] = [cond("a"), cond("c")];
      const next = insertItemBefore(items, "c", cond("b"));
      expect(next.map(keyOf)).toEqual(["a", "b", "c"]);
    });

    it("inserts an item before a nested child item", () => {
      const items: TopLevelItem[] = [cond("p", [cond("child2")])];
      const next = insertItemBefore(items, "child2", cond("child1"));
      expect(flattenTree(next).map(keyOf)).toEqual(["p", "child1", "child2"]);
    });
  });

  describe("deleteItem", () => {
    it("removes a root item", () => {
      const items: TopLevelItem[] = [cond("a"), cond("b"), cond("c")];
      const next = deleteItem(items, "b");
      expect(next.map(keyOf)).toEqual(["a", "c"]);
    });

    it("removes a nested item and all its descendants", () => {
      const items: TopLevelItem[] = [cond("a", [cond("a1", [cond("a1_nested")]), cond("a2")]), cond("b")];
      const next = deleteItem(items, "a1");
      expect(flattenTree(next).map(keyOf)).toEqual(["a", "a2", "b"]);
    });
  });

  describe("moveItemTo", () => {
    it("moves an item before another item", () => {
      const items: TopLevelItem[] = [cond("a"), cond("b"), cond("c")];
      const next = moveItemTo(items, "c", "a", "before");
      expect(next.map(keyOf)).toEqual(["c", "a", "b"]);
    });

    it("moves an item after another item", () => {
      const items: TopLevelItem[] = [cond("a"), cond("b"), cond("c")];
      const next = moveItemTo(items, "a", "b", "after");
      expect(next.map(keyOf)).toEqual(["b", "a", "c"]);
    });

    it("moves an item to become a child", () => {
      const items: TopLevelItem[] = [cond("a"), cond("b")];
      const next = moveItemTo(items, "b", "a", "inside");
      expect(next).toHaveLength(1);
      expect(flattenTree(next).map(keyOf)).toEqual(["a", "b"]);
    });
  });

  describe("canMoveToRootEnd and moveToRootEnd", () => {
    it("allows moving a block to root end if not already at end", () => {
      const items: TopLevelItem[] = [block("a"), block("b")];
      expect(canMoveToRootEnd(items, "a")).toBe(true);
      expect(canMoveToRootEnd(items, "b")).toBe(false);

      const next = moveToRootEnd(items, "a");
      expect(next.map(keyOf)).toEqual(["b", "a"]);
    });

    it("prevents moving an item in a block to root end (it goes in a block)", () => {
      const items: TopLevelItem[] = [block("block", [cond("nested")]), block("after")];
      expect(canMoveToRootEnd(items, "nested")).toBe(false);
    });

    it("prevents moving span question to root end (outside loop)", () => {
      const loop: TopLevelItem = {
        type: "unit_loop",
        id: "loop_1",
        ...{ _key: "loop" },
        children: [
          {
            type: "question",
            name: "span_q",
            variable: { type: "span", question: "Highlight", fields: ["text"], options: [{ value: "A" }] },
          },
        ],
      };
      const items: TopLevelItem[] = [loop];
      expect(canMoveToRootEnd(items, "span_q")).toBe(false);
    });
  });

  describe("canMoveItemTo question restrictions", () => {
    const loop: TopLevelItem = {
      type: "unit_loop",
      id: "loop_2",
      ...{ _key: "loop" },
      children: [
        {
          type: "question",
          name: "in_loop_q",
          variable: { type: "confirm", question: "Confirm?" },
        },
      ],
    };

    it("prevents moving an experiment inside a loop", () => {
      const autoQ: DesignItem = {
        type: "experiment",
        name: "auto_q",
        variable: { type: "experiment", draw: "random", options: [{ value: "a" }] },
      };
      const items: TopLevelItem[] = [block("block", [autoQ]), loop];
      expect(canMoveItemTo(items, "auto_q", "in_loop_q", "before")).toBe(false);
      expect(canMoveItemTo(items, "auto_q", "loop", "inside")).toBe(false);
    });

    it("prevents moving question with span outside loop", () => {
      const spanLoop: TopLevelItem = {
        type: "unit_loop",
        id: "loop_1",
        ...{ _key: "loop" },
        children: [
          {
            type: "question",
            name: "span_q",
            variable: { type: "span", question: "Highlight", fields: ["text"], options: [{ value: "A" }] },
          },
        ],
      };
      const topQ: DesignItem = {
        type: "question",
        name: "top_q",
        variable: { type: "confirm", question: "Yes?" },
      };
      const items: TopLevelItem[] = [spanLoop, block("block", [topQ])];
      expect(canMoveItemTo(items, "span_q", "top_q", "before")).toBe(false);
      expect(canMoveItemTo(items, "span_q", "top_q", "after")).toBe(false);
    });
  });

  describe("updateItem", () => {
    it("updates item properties while preserving children", () => {
      const items: TopLevelItem[] = [cond("p1", [cond("child")])];
      const next = updateItem(items, "p1", {
        type: "branch",
        label: "relabeled",
        condition: { script: "$var.x.value > 1" },
      } as unknown as TopLevelItem);
      expect(flattenTree(next).map(keyOf)).toEqual(["p1", "child"]);
      expect(next[0]).toMatchObject({ label: "relabeled", condition: { script: "$var.x.value > 1" } });
    });

    it("removes a setting the update leaves out (unticking, emptying)", () => {
      const items = [
        { type: "question", name: "q", comments: true, variable: { type: "confirm", question: "?" } },
      ] as unknown as TopLevelItem[];
      const next = updateItem(items, "q", {
        type: "question",
        name: "q",
        variable: { type: "confirm", question: "?" },
      } as unknown as TopLevelItem);
      expect(next[0]).not.toHaveProperty("comments");
    });
  });

  describe("positions, selections and moving several items", () => {
    function q(name: string): DesignItem {
      return { type: "question", name, variable: { type: "confirm", question: "?" } } as DesignItem;
    }
    // a, loop[ c[ x ] ], b
    const tree = (): TopLevelItem[] => [
      q("a") as TopLevelItem,
      {
        _key: "loop",
        type: "unit_loop",
        id: "loop_1",
        children: [cond("c", [q("x")])],
      } as unknown as TopLevelItem,
      q("b") as TopLevelItem,
      cond("empty"),
    ];
    const order = (items: TopLevelItem[]) => flattenTree(items).map((i) => keyOf(i) ?? (i as { name?: string }).name);

    it("inserts after an item", () => {
      expect(order(insertAt(tree(), { after: "c" }, q("new")))).toEqual(["a", "loop", "c", "x", "new", "b", "empty"]);
    });

    it("keeps the topmost ticked items in design order", () => {
      expect(topmostSelected(tree(), new Set(["b", "x", "loop"]))).toEqual(["loop", "b"]);
    });

    it("moves several items together, in order", () => {
      expect(order(moveAllTo(tree(), ["a", "b"], { into: "empty" }))).toEqual(["loop", "c", "x", "empty", "a", "b"]);
      expect(order(moveAllTo(tree(), ["b", "empty"], { before: "a" }))).toEqual(["b", "empty", "a", "loop", "c", "x"]);
      expect(order(moveAllTo(tree(), ["a"], { into: null }))).toEqual(["loop", "c", "x", "b", "empty", "a"]);
    });

    it("does not move items into themselves or a loop into a loop", () => {
      expect(canMoveAllTo(tree(), ["loop"], { into: "c" })).toBe(false);
      expect(canMoveAllTo(tree(), ["c"], { before: "x" })).toBe(false);
      expect(canMoveAllTo(tree(), [], { into: null })).toBe(false);
    });

    it("Move up and Move down: past the item before or after at its own level, none at the ends", () => {
      expect(levelMoves(tree(), "loop")).toEqual({ up: { before: "a" }, down: { after: "b" } });
      expect(levelMoves(tree(), "a")).toEqual({ up: null, down: { after: "loop" } });
      expect(levelMoves(tree(), "empty")).toEqual({ up: { before: "b" }, down: null });
      expect(levelMoves(tree(), "x")).toEqual({ up: null, down: null });
      // The Study entry stays first: the first item can't move up past it
      expect(levelMoves([{ type: "session" } as TopLevelItem, ...tree()], "a").up).toBeNull();
    });

    it("an item dragged onto another takes its place", () => {
      expect(dropPosition(tree(), "a", "b")).toEqual({ after: "b" });
      expect(dropPosition(tree(), "b", "x")).toEqual({ before: "x" });
      expect(order(moveAllTo(tree(), ["a"], dropPosition(tree(), "a", "b")))).toEqual([
        "loop",
        "c",
        "x",
        "b",
        "a",
        "empty",
      ]);
    });

    it("an item dragged onto a container goes inside, at its end", () => {
      const blocks = (): TopLevelItem[] => [
        block("one", [q("p"), cond("br", [q("y")])]),
        block("two"),
        {
          _key: "units",
          type: "unit_loop",
          id: "loop_2",
          children: [{ _key: "look", type: "layout", template: "" }, q("z")],
        } as unknown as TopLevelItem,
      ];
      // Onto a block (either half): at its end, also an empty one
      expect(dropPosition(blocks(), "p", "two", "top")).toEqual({ into: "two" });
      expect(dropPosition(blocks(), "z", "one", "bottom")).toEqual({ into: "one" });
      // The last item of a branch at the end of its block: out to the block's end
      expect(order(moveAllTo(blocks(), ["y"], dropPosition(blocks(), "y", "one", "top")))).toEqual([
        "one",
        "p",
        "br",
        "y",
        "two",
        "units",
        "look",
        "z",
      ]);
      expect(canMoveAllTo(blocks(), ["y"], dropPosition(blocks(), "y", "one", "top"))).toBe(true);
      expect(moveChanges(blocks(), ["y"], dropPosition(blocks(), "y", "one", "top"))).toBe(true);
      // A branch: its upper half above it, its lower half inside at its end
      expect(dropPosition(blocks(), "p", "br", "top")).toEqual({ before: "br" });
      expect(dropPosition(blocks(), "p", "br", "bottom")).toEqual({ into: "br" });
      expect(dropInto(blocks(), "p", "br", "bottom")).toBe("br");
      // A block onto a block takes its place
      expect(dropInto(blocks(), "one", "two", "bottom")).toBeNull();
      expect(dropPosition(blocks(), "one", "two", "bottom")).toEqual({ after: "two" });
    });

    it("knows a move right after the items themselves changes nothing", () => {
      expect(moveChanges(tree(), ["a"], { before: "loop" })).toBe(false);
      expect(moveChanges(tree(), ["a"], { before: "b" })).toBe(true);
    });
  });
});

describe("a branch's else items in the editor", () => {
  it("are a stand-in container after the branch's items, and saved back as elseChildren", async () => {
    const { ensureKeys, stripKeys } = await import("./itemEdit");
    const { itemPath, itemAtPath, findItem } = await import("../codebook/tree");
    const saved = [
      {
        type: "branch",
        condition: { script: "true" },
        children: [{ type: "question", name: "a", variable: { type: "confirm", question: "?" } }],
        elseChildren: [{ type: "question", name: "b", variable: { type: "confirm", question: "?" } }],
      },
    ] as unknown as TopLevelItem[];
    const editing = ensureKeys(saved);
    const branch = editing[0] as unknown as {
      children: { type: string; children?: unknown[] }[];
      elseChildren?: unknown;
    };
    expect(branch.elseChildren).toBeUndefined();
    expect(branch.children.map((c) => c.type)).toEqual(["question", "else"]);
    expect(stripKeys(editing)).toEqual(saved);
    // Paths stay as saved: validation issues find the item
    expect(itemPath(editing, "b")).toEqual([0, "elseChildren", 0]);
    expect(itemAtPath(editing, [0, "elseChildren", 0])).toBe(findItem(editing, "b"));
    expect(itemAtPath(editing, [0, "children", 0])).toBe(findItem(editing, "a"));
    // An emptied else part stays (shown, to add items to) until it is turned off; without it, none
    branch.children[1].children = [];
    expect((stripKeys(editing)[0] as { elseChildren?: unknown }).elseChildren).toEqual([]);
    branch.children = branch.children.slice(0, 1);
    expect((stripKeys(editing)[0] as { elseChildren?: unknown }).elseChildren).toBeUndefined();
    // An empty one as saved comes back as an empty stand-in
    const empty = ensureKeys([{ ...saved[0], elseChildren: [] }] as unknown as TopLevelItem[]);
    expect((empty[0] as unknown as { children: { type: string }[] }).children.map((c) => c.type)).toEqual([
      "question",
      "else",
    ]);
  });

  it("stay after the branch's items: its last item can't move down past them", async () => {
    const { ensureKeys } = await import("./itemEdit");
    const editing = ensureKeys([
      {
        type: "branch",
        condition: { script: "true" },
        children: [{ type: "question", name: "a", variable: { type: "confirm", question: "?" } }],
        elseChildren: [{ type: "question", name: "b", variable: { type: "confirm", question: "?" } }],
      },
    ] as unknown as TopLevelItem[]);
    expect(levelMoves(editing, "a")).toEqual({ up: null, down: null });
    expect(levelMoves(editing, "b")).toEqual({ up: null, down: null });
  });
  describe("moving between blocks", () => {
    const q = (name: string) => ({ type: "question", name, variable: { type: "confirm", question: "?" } });
    const loop = (key: string, children: unknown[]) =>
      ({ _key: key, type: "unit_loop", id: key, children }) as unknown as TopLevelItem;
    // intro[ age, c[ x ] ], news[ topic ], outro[ done ], more[ tone ]
    const blocks = (): TopLevelItem[] => [
      block("intro", [q("age") as DesignItem, cond("c", [q("x") as DesignItem])]),
      loop("news", [q("topic")]),
      block("outro", [q("done") as DesignItem]),
      loop("more", [q("tone")]),
    ];

    it("an item moves within its block, or into another block of the same kind", () => {
      expect(canMoveItemTo(blocks(), "age", "x", "after")).toBe(true);
      expect(canMoveItemTo(blocks(), "age", "done", "before")).toBe(true);
      expect(canMoveItemTo(blocks(), "topic", "tone", "after")).toBe(true);
      expect(canMoveItemTo(blocks(), "age", "topic", "before")).toBe(false);
      expect(canMoveItemTo(blocks(), "tone", "outro", "inside")).toBe(false);
    });

    it("a branch moves with everything in it, into a block of its kind", () => {
      expect(canMoveItemTo(blocks(), "c", "outro", "inside")).toBe(true);
      expect(canMoveItemTo(blocks(), "c", "news", "inside")).toBe(false);
    });

    it("blocks move whole, among the blocks; nothing else goes there", () => {
      expect(canMoveItemTo(blocks(), "outro", "intro", "before")).toBe(true);
      expect(canMoveItemTo(blocks(), "news", "more", "after")).toBe(true);
      expect(canMoveItemTo(blocks(), "outro", "news", "inside")).toBe(false);
      expect(canMoveItemTo(blocks(), "age", "news", "after")).toBe(false);
      expect(canMoveAllTo(blocks(), ["age"], { into: null })).toBe(false);
    });
  });
});
