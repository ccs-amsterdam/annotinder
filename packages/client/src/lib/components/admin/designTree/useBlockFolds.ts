import { useEffect, useState } from "react";
import type { TopLevelItem } from "@annotinder/contracts";
import { blockAround, isBlock } from "../../../codebook/tree";
import { getItemKey } from "./utils";

// Which blocks of the tree are open. A study opens with every block folded;
// while the browser tab is open (session storage, per study) the editor
// keeps which ones are open. Editor keys are new on every load, so storage
// names a block by what survives a reload: a unit block by its loop id, a
// coder block by its place among the coder blocks.

const storageKey = (studyId: number) => `annotinder:design-open-blocks:${studyId}`;

/** The blocks with the name storage knows them by. */
function blockNames(items: readonly TopLevelItem[]): { key: string; name: string }[] {
  let coderBlocks = 0;
  return items.filter(isBlock).map((block) => ({
    key: getItemKey(block),
    name: block.type === "unit_loop" ? `loop:${block.id}` : `block:${coderBlocks++}`,
  }));
}

function loadOpen(studyId: number | undefined, items: readonly TopLevelItem[]): Set<string> {
  if (studyId === undefined) return new Set();
  try {
    const names = JSON.parse(sessionStorage.getItem(storageKey(studyId)) ?? "[]") as unknown;
    if (!Array.isArray(names)) return new Set();
    return new Set(blockNames(items).flatMap((b) => (names.includes(b.name) ? [b.key] : [])));
  } catch {
    return new Set();
  }
}

function saveOpen(studyId: number | undefined, items: readonly TopLevelItem[], open: ReadonlySet<string>) {
  if (studyId === undefined) return;
  try {
    const names = blockNames(items).flatMap((b) => (open.has(b.key) ? [b.name] : []));
    sessionStorage.setItem(storageKey(studyId), JSON.stringify(names));
  } catch {
    // No storage (a private window, blocked site data): the blocks fold on the next load
  }
}

export interface BlockFolds {
  isOpen: (key: string) => boolean;
  toggle: (key: string) => void;
}

/**
 * Which blocks are open. Selecting an item (or a block) opens its block,
 * so an item added, or opened from an issue, is in sight.
 */
export function useBlockFolds(items: TopLevelItem[], studyId: number | undefined, selected: string | null): BlockFolds {
  const [open, setOpen] = useState(() => loadOpen(studyId, items));
  const [seen, setSeen] = useState<string | null>(null);
  if (selected !== seen) {
    setSeen(selected);
    const block = selected === null ? undefined : blockAround(items, selected);
    if (block && !open.has(getItemKey(block))) setOpen(new Set([...open, getItemKey(block)]));
  }
  useEffect(() => saveOpen(studyId, items, open), [studyId, items, open]);
  return {
    isOpen: (key) => open.has(key),
    toggle: (key) =>
      setOpen((now) => (now.has(key) ? new Set([...now].filter((k) => k !== key)) : new Set([...now, key]))),
  };
}
