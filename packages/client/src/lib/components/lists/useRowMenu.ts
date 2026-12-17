import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { fromRow, inField } from "./fromRow";
import { useLongPress, type MenuPoint } from "./useLongPress";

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
 * `menu` on its `RowMenu`. Opened by a right-click or a long press, the
 * menu opens where it was (`point`); else at its button.
 */
export function useRowMenu({ onLongPress }: { onLongPress?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<MenuPoint | null>(null);
  const openAt = (at: MenuPoint | null) => {
    setPoint(at);
    setOpen(true);
  };
  const longPress = useLongPress(onLongPress ?? openAt);
  const rowProps = {
    tabIndex: 0,
    onContextMenu: (e: MouseEvent) => {
      if (!fromRow(e) || inField(e)) return;
      e.preventDefault();
      // A finger's long press is handled by `useLongPress`, the same on every browser
      if (!byTouch(e)) openAt({ x: e.clientX, y: e.clientY });
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (!fromRow(e) || inField(e) || !opensMenu(e)) return;
      e.preventDefault();
      openAt(null);
    },
    ...longPress,
  };
  // Opened another way (its button): at the button
  const onOpenChange = (next: boolean) => {
    if (next) setPoint(null);
    setOpen(next);
  };
  return { rowProps, menu: { open, onOpenChange, point } };
}
