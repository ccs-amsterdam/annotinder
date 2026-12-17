import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { fromRow } from "./fromRow";

/**
 * The selected items of a list (docs/client.md, "Lists"), by id. `ids`:
 * the items shown, in their order (for ranges and the checkbox above).
 * `kept`: all the list's items, also those on other pages (default: `ids`);
 * an item that leaves it leaves the selection too.
 *
 * Two kinds of list:
 * - With checkboxes (the default): a row's checkbox (`checkboxProps`)
 *   adds or removes it; with Shift, it selects the range from the last one
 *   clicked. A click on the row itself is the row's own.
 * - Without (`byClick`, the design tree): on the row (`rowProps`)
 *   Shift-click selects a range, Ctrl- or Cmd-click adds or removes one. A
 *   row's own button (e.g. the item's name, which opens it) does the same
 *   with `selectByClick`; the list marks the selected rows itself.
 *
 * In both:
 * - On a touch screen a long press starts selecting (`startSelecting`, as
 *   `useRowMenu`'s `onLongPress`); then a tap on a row adds or removes it.
 * - Escape clears the selection.
 */
export function useSelection(
  ids: readonly string[],
  { kept = ids, byClick = false }: { kept?: readonly string[]; byClick?: boolean } = {},
) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [startedTapping, setTapping] = useState(false);
  const selected = useMemo(() => kept.filter((id) => picked.has(id)), [kept, picked]);
  // Selecting by taps ends with the selection, also when its items left the list
  const tapping = startedTapping && selected.length > 0;

  const choose = (next: Set<string>) => {
    setPicked(next);
    setTapping(tapping && next.size > 0);
  };
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setAnchor(id);
    choose(next);
  };
  const selectRange = (id: string) => {
    const [from, to] = [ids.indexOf(anchor ?? ""), ids.indexOf(id)];
    if (from < 0) return toggle(id);
    const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    choose(new Set([...selected, ...range]));
  };
  const clear = () => {
    setAnchor(null);
    choose(new Set());
  };
  useEscape(selected.length > 0, clear);

  /** A click with Shift, Ctrl or Cmd (`byClick`), or a tap while selecting: selects. Whether it did. */
  const selectByClick = (id: string, e: MouseEvent) => {
    if (byClick && e.shiftKey) selectRange(id);
    else if ((byClick && (e.ctrlKey || e.metaKey)) || tapping) toggle(id);
    else return false;
    e.preventDefault();
    return true;
  };

  const allShown = ids.length > 0 && ids.every((id) => picked.has(id));
  const someShown = ids.some((id) => picked.has(id));
  return {
    /** The selected ids, in the order of `kept`. */
    selected,
    isSelected: (id: string) => picked.has(id),
    clear,
    /** Adds or removes one (e.g. Space on a focused row, in a list without checkboxes). */
    toggle,
    selectByClick,
    /** A long press on a touch screen: selects the item, and later taps add or remove. */
    startSelecting: (id: string) => {
      setTapping(true);
      setAnchor(id);
      setPicked(new Set([...selected, id]));
    },
    checkboxProps: (id: string) => ({
      checked: picked.has(id),
      onChange: () => {},
      onClick: (e: MouseEvent) => {
        e.stopPropagation();
        if (e.shiftKey) selectRange(id);
        else toggle(id);
      },
    }),
    /** The checkbox above the list: all items shown, or none of them. */
    allCheckboxProps: () => ({
      checked: allShown,
      indeterminate: someShown && !allShown,
      onChange: () => {
        const next = new Set(selected);
        for (const id of ids) {
          if (allShown) next.delete(id);
          else next.add(id);
        }
        choose(next);
      },
    }),
    // (Whether a row is selected, its checkbox says: `aria-selected` is for grids and lists of options)
    rowProps: (id: string) => ({
      // Shift-click would select the row's text as well
      onMouseDown: (e: MouseEvent) => byClick && e.shiftKey && e.preventDefault(),
      onClick: (e: MouseEvent) => {
        if (!fromRow(e) || (e.target as HTMLElement).closest("button, a, input, label")) return;
        selectByClick(id, e);
      },
    }),
  };
}

/** Escape clears, unless something on top (a dialog, a menu, moving) used it. */
function useEscape(active: boolean, clear: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) clear();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
}

/** A list's selection, as `useSelection` gives it. */
export type Selection = ReturnType<typeof useSelection>;
