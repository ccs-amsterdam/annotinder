import { Fragment } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "cn";
import type { CoderBlockItem, TopLevelItem, UnitLoopItem } from "@annotinder/contracts";
import type { TreePosition } from "../../../design/itemEdit";
import { childrenOf, isBlock, isElse } from "../../../codebook/tree";
import { TreeItemRow } from "./TreeItemRow";
import { ITEM_TYPES } from "./itemTypes";
import { HANDLE_COLUMN, InsertionLine, Knot, Rails, type Rail } from "./TreeRow";
import { samePosition, useDesignTree } from "./context";
import { getItemKey, type TreeNode } from "./utils";

/** The last twig of a level, else one with the line running on. */
type Twig = "tee" | "end";

type Block = CoderBlockItem | UnitLoopItem;

/**
 * The design's main line, from the Start row to the "End" row (both
 * DesignTreeView's): the blocks in order, each a card the line runs
 * through, a little room between them. New blocks come from the Start
 * row's menu and a block's menu. The Study entry is
 * the Start row, not a block here.
 */
export function MainLine({ items }: { items: TopLevelItem[] }) {
  const blocks = items.filter(isBlock);
  return (
    <div className="flex flex-col">
      <RailGap lines={["pass"]} />
      {blocks.map((block) => (
        <Fragment key={getItemKey(block)}>
          {/* data-flip-key: glides to its new place when moved (useFlip in DesignTreeView) */}
          <div data-flip-key={getItemKey(block)}>
            <BlockCard block={block} />
          </div>
          <RailGap lines={["pass"]} />
        </Fragment>
      ))}
      <PreviewLine position={{ into: null }} depth={1} />
    </div>
  );
}

/**
 * A block: a card the main line runs into at the top and out of at the
 * bottom, its items on it (layouts knots, the rest on twigs): a coder
 * block's on the main line, a unit block's on a line of their own
 * (`LoopItems`). With a condition only some coders get it: the card forks off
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

/** An open block's items; an empty block says how to fill it. */
function BlockItems({ block, items, forked }: { block: Block; items: TreeNode[]; forked: boolean }) {
  if (block.type === "unit_loop" && items.length > 0) return <LoopItems block={block} items={items} forked={forked} />;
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
      {/*{items.length === 0 && (
        <div className="flex px-2">
          <Rails rails={["pass"]} />
          <p className="py-1.5 pl-1 text-xs text-muted-foreground">
            Open the ⋯ menu or right-click the block to create items
          </p>
        </div>
      )}*/}
      <PreviewLine position={{ into: getItemKey(block) }} depth={1} />
    </>
  );
}

/**
 * A unit block's items: on a line of their own, one level in (they are
 * asked for every unit). It forks off the block's line at a repeat knot,
 * right into the first item, and ends at the last one. The block's line
 * runs on beside them: the main line; a forked block's own line ends in the
 * knot.
 */
function LoopItems({ block, items, forked }: { block: UnitLoopItem; items: TreeNode[]; forked: boolean }) {
  const { readOnly } = useDesignTree();
  const lines: Rail[] = [forked ? "none" : "pass"];
  return (
    <>
      {items.map((child, i) => {
        const node = (
          <TreeNodeView
            key={getItemKey(child)}
            item={child}
            lines={lines}
            twig={i === items.length - 1 ? "end" : "tee"}
            inLoop
            first={i === 0 ? (forked ? "loopend" : "loop") : undefined}
          />
        );
        if (i > 0) return node;
        return (
          <div key={getItemKey(child)} className="relative">
            {node}
            {/* The knot on the block's line, over the first row's fork (after the drag handles' column) */}
            <span
              className="pointer-events-none absolute top-0 z-10 h-8 w-[22px]"
              style={{ left: 8 + (readOnly ? 0 : HANDLE_COLUMN) }}
            >
              <Knot icon={RefreshCw} className={REPEAT_KNOT} iconClass="text-wood" />
              <span className="sr-only">Repeats for every unit</span>
            </span>
          </div>
        );
      })}
      <PreviewLine position={{ into: getItemKey(block) }} depth={2} />
    </>
  );
}

/** The repeat knot's box: as a layout's knot, on the unit block's line. */
const REPEAT_KNOT = "rounded-[5px] border-[1.5px] border-twig bg-card";

interface TreeListProps {
  nodes: TreeNode[];
  /** Container owning this list. */
  parent: TreeNode;
  /** The lines of the levels around it. */
  lines: Rail[];
}

/**
 * A branch's items (recursing into nested branches), forking off its line;
 * the last one's twig ends it. Its else items follow on the same line,
 * after "otherwise" (on the line itself, one level out): the branch's own
 * items end before it.
 */
function TreeList({ nodes, parent, lines }: TreeListProps) {
  // The else part shows once the branch has one (its form's Otherwise switch), also without items yet
  const own = nodes.filter((node) => !isElse(node));
  const otherwise = nodes.find(isElse);
  // Where the branch's own items end: before its else items (codebook/tree.ts `ELSE`), else at the end
  const stand = nodes.find(isElse);
  const end: TreePosition = stand ? { before: getItemKey(stand) } : { into: getItemKey(parent) };
  return (
    <div className="flex flex-col">
      {own.map((node, i) => (
        <TreeNodeView key={getItemKey(node)} item={node} lines={lines} twig={i === own.length - 1 ? "end" : "tee"} />
      ))}
      <PreviewLine position={end} depth={lines.length + 1} />
      {otherwise && <ElseView item={otherwise} lines={lines} />}
    </div>
  );
}

/** The lines below a twig: the level's line runs on past it, unless this was its last twig. */
const inner = (lines: Rail[], twig: Twig): Rail[] => [...lines, twig === "end" ? "none" : "pass"];

/** A branch's else items: "otherwise" where the branch's line is, its items forking off a line from there. */
function ElseView({ item, lines }: { item: TreeNode; lines: Rail[] }) {
  return (
    <div data-flip-key={getItemKey(item)}>
      <TreeItemRow item={item} rails={lines} />
      <TreeList nodes={childrenOf(item) ?? []} parent={item} lines={lines} />
    </div>
  );
}

/**
 * An item in a block, on its twig. A branch's items fork off one level in.
 * `inLoop`: directly on a unit block's own line.
 */
function TreeNodeView({
  item,
  lines,
  twig,
  inLoop = false,
  first,
}: {
  item: TreeNode;
  lines: Rail[];
  twig: Twig;
  inLoop?: boolean;
  /** A unit block's first item: the block's line here, where the item's line forks off. */
  first?: "loop" | "loopend";
}) {
  const children = childrenOf(item);
  // A layout directly in its block is a knot on the block's (own) line
  const knot = item.type === "layout" && (inLoop || lines.length === 0);
  const own: Rail = first
    ? knot
      ? "root"
      : twig === "end"
        ? "twig"
        : "start"
    : knot
      ? "node"
      : twig;
  const rails: Rail[] = first ? [first, own] : [...lines, own];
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

/** Where an add button or menu will put items: from where that level's rows start (`depth`: their lines). */
function PreviewLine({ position, depth }: { position: TreePosition; depth: number }) {
  const { preview, readOnly } = useDesignTree();
  if (!preview.some((p) => samePosition(p, position))) return null;
  const handles = readOnly ? 0 : HANDLE_COLUMN;
  return (
    <div className="relative h-0" style={{ marginLeft: 8 + handles + 22 * Math.max(0, depth - 1) + 11 }}>
      <InsertionLine />
    </div>
  );
}
