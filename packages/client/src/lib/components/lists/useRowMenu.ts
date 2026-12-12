import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { fromRow, inField } from "./fromRow";
import { useLongPress } from "./useLongPress";

/** Whether a key opens a row's menu: the context menu key, or Shift+F10. */
const opensMenu = (e: KeyboardEvent) => e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");

/** A context menu event from a finger (browsers that send one on a long press). */
const byTouch = (e: MouseEvent) => (e.nativeEvent as PointerEvent).pointerType === "touch";

/**
 * A row's menu, opened by its "⋯" button (`RowMenu`), a right-click on the
 * row, the context menu key or Shift+F10 on the focused row, and a long
 * press on a touch screen; in a field of the row (a text box) those are the
 * field's own. `onLongPress` gives the long press another
 * meaning: in a list with a selection it starts selecting
 * (`useSelection().startSelecting`). Spread `rowProps` on the row and
 * `menu` on its `RowMenu`.
 */
export function useRowMenu({ onLongPress }: { onLongPress?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const longPress = useLongPress(onLongPress ?? (() => setOpen(true)));
  const rowProps = {
    tabIndex: 0,
    onContextMenu: (e: MouseEvent) => {
      if (!fromRow(e) || inField(e)) return;
      e.preventDefault();
      // A finger's long press is handled by `useLongPress`, the same on every browser
      if (!byTouch(e)) setOpen(true);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (!fromRow(e) || inField(e) || !opensMenu(e)) return;
      e.preventDefault();
      setOpen(true);
    },
    ...longPress,
  };
  return { rowProps, menu: { open, onOpenChange: setOpen } };
}
