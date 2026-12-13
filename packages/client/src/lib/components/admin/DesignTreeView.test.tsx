import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignTreeView } from "./DesignTreeView";
import type { TopLevelItem } from "@annotinder/contracts";
import { ensureKeys } from "../../design/itemEdit";

describe("DesignTreeView", () => {
  // As in the editor: every item has a key (a block has no name).
  const dummyItems: TopLevelItem[] = ensureKeys([
    { type: "session" },
    {
      type: "coder_block",
      children: [{ type: "question", name: "consent", variable: { type: "confirm", question: "Do you agree?" } }],
    },
    {
      type: "unit_loop",
      id: "loop_1",
      label: "main_loop",
      children: [
        { type: "layout", template: "$unit.text" },
        {
          type: "question",
          name: "sentiment",
          variable: { type: "confirm", question: "Sentiment?" },
        },
      ],
    },
  ] as TopLevelItem[]);

  it("renders the blocks folded (but the selected item's), with their summary, a + and a tick box per row", () => {
    const html = renderToStaticMarkup(
      <DesignTreeView
        items={dummyItems}
        selected="consent"
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onAddElse={vi.fn()}
        onDelete={vi.fn()}
        onMove={vi.fn()}
      />,
    );

    expect(html).toContain("Coder block");
    expect(html).toContain("main_loop");
    expect(html).not.toContain("sentiment");
    expect(html).toContain("1 survey question<");
    expect(html).toContain("1 question");
    // The selected item's block is open: its row, consent's, and the unit block's
    expect(html).toContain("consent");
    expect(html.match(/Add an item below/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Select main_loop"');
    // The main line from Start to the study's end, "Add a block" at the end
    expect(html).toContain(">Start<");
    expect(html).toContain("Add a block");
    // How to edit is behind the tree's info icon (TreePanel), not a line above the items
    expect(html).not.toContain("tick items to move or delete");
  });

  it("has no actions on a read-only codebook", () => {
    const html = renderToStaticMarkup(
      <DesignTreeView
        items={dummyItems}
        selected={null}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onAddElse={vi.fn()}
        onDelete={vi.fn()}
        onMove={vi.fn()}
        readOnly
      />,
    );
    expect(html).not.toContain("Add an item below");
    expect(html).not.toContain("checkbox");
  });
});
