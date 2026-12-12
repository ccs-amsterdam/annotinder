import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { fromRow } from "./fromRow";

/**
 * The selected items of a list (docs/client.md, "Lists"), by id. `ids`:
 * the list's items in the order shown; an item that leaves the list leaves
 * the selection too.
 *
 * - A row's checkbox (`checkboxProps`) adds or removes it; with Shift, it
 *   selects the range from the last one clicked.
 * - On the row (`rowProps`): Shift-click selects a range, Ctrl- or
 *   Cmd-click adds or removes one.
 * - On a touch screen a long press starts selecting (`startSelecting`, as
 *   `useRowMenu`'s `onLongPress`); then a tap on a row adds or removes it.
 * - Escape clears the selection.
 */
export function useSelection(ids: readonly string[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [tapping, setTapping] = useState(false);
  const selected = useMemo(() => ids.filter((id) => picked.has(id)), [ids, picked]);

  const choose = (next: Set<string>) => {
    setPicked(next);
    if (next.size === 0) setTapping(false);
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

  const all = ids.length > 0 && selected.length === ids.length;
  return {
    /** The selected ids, in the list's order. */
    selected,
    isSelected: (id: string) => picked.has(id),
    clear,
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
    /** The checkbox above the list: all items, or none. */
    allCheckboxProps: () => ({
      checked: all,
      indeterminate: selected.length > 0 && !all,
      onChange: () => (all ? clear() : choose(new Set(ids))),
    }),
    rowProps: (id: string) => ({
      "aria-selected": picked.has(id),
      // Shift-click would select the row's text as well
      onMouseDown: (e: MouseEvent) => e.shiftKey && e.preventDefault(),
      onClick: (e: MouseEvent) => {
        if (!fromRow(e) || (e.target as HTMLElement).closest("button, a, input, label")) return;
        if (e.shiftKey) selectRange(id);
        else if (e.ctrlKey || e.metaKey || tapping) toggle(id);
      },
    }),
  };
}

/** Escape clears, unless something on top (a dialog, a menu) used it. */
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
