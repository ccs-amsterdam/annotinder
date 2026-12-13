import { Fragment } from "react";
import { cn } from "cn";
import type { CoderBlockItem, TopLevelItem, UnitLoopItem } from "@annotinder/contracts";
import type { TreePosition } from "../../../design/itemEdit";
import { childrenOf, isElse } from "../../../codebook/tree";
import { AddBlockRow } from "./AddBlockRow";
import { TreeItemRow } from "./TreeItemRow";
import { ITEM_TYPES } from "./itemTypes";
import { InsertionLine, Rails, type Rail } from "./TreeRow";
import { samePosition, useDesignTree } from "./context";
import { getItemKey, type TreeNode } from "./utils";

/** The last twig of a level, else one with the line running on. */
type Twig = "tee" | "end";

type Block = CoderBlockItem | UnitLoopItem;

/**
 * The design's main line, from the Start row to the "At the end" row (both
 * DesignTreeView's): the blocks in order, each a card the line runs
 * through, with "Add a block" between them and at the end. The Study entry
 * is the Start row, not a block here.
 */
export function MainLine({ items }: { items: TopLevelItem[] }) {
  const blocks = items.filter((item): item is Block => item.type !== "session");
  const first: TreePosition = blocks[0] ? { before: getItemKey(blocks[0]) } : { into: null };
  return (
    <div className="flex flex-col">
      <AddBlockRow position={first} last={blocks.length === 0} />
      {blocks.map((block, i) => (
        <Fragment key={getItemKey(block)}>
          {/* data-flip-key: glides to its new place when moved (useFlip in DesignTreeView) */}
          <div data-flip-key={getItemKey(block)}>
            <BlockCard block={block} />
          </div>
          <AddBlockRow position={{ after: getItemKey(block) }} last={i === blocks.length - 1} />
        </Fragment>
      ))}
    </div>
  );
}

/**
 * A block: a card the main line runs into at the top and out of at the
 * bottom, its items on it (layouts knots, the rest on twigs), not
 * indented. With a condition only some coders get it: the card forks off
 * and the main line runs on past it. Folded, only its first row, with its
 * summary.
 */
function BlockCard({ block }: { block: Block }) {
  const tree = useDesignTree();
  const key = getItemKey(block);
  const open = tree.folds.isOpen(key);
  const forked = !!block.condition?.script.trim();
  const children = (childrenOf(block) ?? []) as TreeNode[];
  const card = (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col",
        ITEM_TYPES[block.type].containerClass,
        // On the main line: its rows' lines where the main line is (the border and padding outside them)
        !forked && "-mx-1 px-[2.5px]",
      )}
    >
      <TreeItemRow
        item={block}
        rails={[forked ? "root" : "node"]}
        fold={{ open, toggle: () => tree.folds.toggle(key) }}
      />
      {open && <BlockItems block={block} items={children} forked={forked} />}
      {forked ? <div className="h-1" /> : <RailGap lines={["pass"]} />}
    </div>
  );
  return (
    <>
      <PreviewLine position={{ before: key }} depth={1} />
      {forked ? (
        <div className="flex pl-2">
          {/* The twig into the card's first row (its border, and half the 40px row, down) */}
          <span aria-hidden className="tree-rail tree-rail-tee [--twig-y:21.5px]" />
          {card}
        </div>
      ) : (
        card
      )}
      <PreviewLine position={{ after: key }} depth={1} />
    </>
  );
}

/** An open block's items; an empty coder block says how to fill it. */
function BlockItems({ block, items, forked }: { block: Block; items: TreeNode[]; forked: boolean }) {
  return (
    <>
      {items.map((child, i) => (
        <TreeNodeView
          key={getItemKey(child)}
          item={child}
          lines={[]}
          // Forked, the block's line ends at its last item; else it runs out of the card
          twig={forked && i === items.length - 1 ? "end" : "tee"}
        />
      ))}
      {items.length === 0 && (
        <div className="flex px-2">
          <Rails rails={["pass"]} />
          <p className="py-1.5 pl-1 text-xs text-muted-foreground">
            Empty: add {block.type === "coder_block" ? "survey questions or Random groups" : "questions"} with the + of
            the row above.
          </p>
        </div>
      )}
      <PreviewLine position={{ into: getItemKey(block) }} depth={1} />
    </>
  );
}

interface TreeListProps {
  nodes: TreeNode[];
  /** Container owning this list. */
  parent: TreeNode;
  /** The lines of the levels around it. */
  lines: Rail[];
}

/** A branch's items (recursing into nested branches), forking off its line; the last one's twig ends it. */
function TreeList({ nodes, parent, lines }: TreeListProps) {
  // Else items show only once there are some (begun from the branch's row)
  const shown = nodes.filter((node) => !isElse(node) || (childrenOf(node) ?? []).length > 0);
  return (
    <div className="flex flex-col">
      {shown.map((node, i) => (
        <TreeNodeView key={getItemKey(node)} item={node} lines={lines} twig={i === shown.length - 1 ? "end" : "tee"} />
      ))}
      <PreviewLine position={{ into: getItemKey(parent) }} depth={lines.length + 1} />
    </div>
  );
}

/** The lines below a twig: the level's line runs on past it, unless this was its last twig. */
const inner = (lines: Rail[], twig: Twig): Rail[] => [...lines, twig === "end" ? "none" : "pass"];

/**
 * An item in a block, on its twig. A branch's items fork off one level in,
 * and its else items, "otherwise", once more.
 */
function TreeNodeView({ item, lines, twig }: { item: TreeNode; lines: Rail[]; twig: Twig }) {
  const children = childrenOf(item);
  if (isElse(item)) {
    return (
      <div data-flip-key={getItemKey(item)}>
        <TreeItemRow item={item} rails={[...lines, twig]} />
        <TreeList nodes={children ?? []} parent={item} lines={inner(lines, twig)} />
      </div>
    );
  }
  // A layout in its block is a knot on the block's line
  const rails: Rail[] = item.type === "layout" && lines.length === 0 ? ["node"] : [...lines, twig];
  return (
    <>
      <PreviewLine position={{ before: getItemKey(item) }} depth={rails.length} />
      <div data-flip-key={getItemKey(item)}>
        <TreeItemRow item={item} rails={rails} />
        {children && <TreeList nodes={children} parent={item} lines={inner(lines, twig)} />}
      </div>
      <PreviewLine position={{ after: getItemKey(item) }} depth={rails.length} />
    </>
  );
}

/** A little room below a block's items, the line running through it. */
function RailGap({ lines }: { lines: Rail[] }) {
  return (
    <div className="flex h-2.5 px-2">
      <Rails rails={lines} />
    </div>
  );
}

/** Where an add or move button will put items: from where that level's rows start (`depth`: their lines). */
function PreviewLine({ position, depth }: { position: TreePosition; depth: number }) {
  const { preview } = useDesignTree();
  if (!preview.some((p) => samePosition(p, position))) return null;
  return (
    <div className="relative h-0" style={{ marginLeft: 8 + 22 * Math.max(0, depth - 1) + 11 }}>
      <InsertionLine />
    </div>
  );
}
