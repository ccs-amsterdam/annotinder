import { useRef, type MouseEvent, type PointerEvent } from "react";
import { inField } from "./fromRow";

/** Where on the screen (client coordinates) a menu opens, e.g. at a right-click. */
export interface MenuPoint {
  x: number;
  y: number;
}

/** How long a finger stays down for a long press. */
export const LONG_PRESS_MS = 500;
/** A finger that moves further (in pixels) scrolls instead. */
const MOVE_PX = 10;

/**
 * A long press on a touch screen (mice and pens are left alone, and so are
 * fields, where a long press selects text): the
 * handlers to spread on the element. The click that follows a long press
 * is swallowed, so it does not count as a tap too.
 */
export function useLongPress(onLongPress: (at: MenuPoint) => void) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      // A new press: a long press before it that ended without a click is over
      fired.current = false;
      if (e.pointerType !== "touch" || inField(e)) return;
      start.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        onLongPress(start.current);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y);
      if (moved > MOVE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e: MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
