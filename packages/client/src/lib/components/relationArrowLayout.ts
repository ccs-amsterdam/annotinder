import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { NominalOption, RelationAnswer } from "@annotinder/contracts";
import { optionColor, optionLabelOf } from "./spanText";

// Where the arrows between related spans go (RelationArrows.tsx), measured
// against the unit's content: only again when the layout can change (the
// relations, a resize of the content, fonts loading), never on scroll.

/** A point in the content box. */
export interface Point {
  x: number;
  y: number;
}

/** A relation's arrow as drawn: its curve, head, label and the spans it joins. */
export interface DrawnArrow {
  id: string;
  path: string;
  head: string;
  label: { x: number; y: number; text: string };
  color: string;
  ends: [string, string];
}

/** The rectangles (relative to `box`) of a span's parts, in text order. */
function spanRects(container: HTMLElement, box: DOMRect, spanId: string): DOMRect[] {
  const rects: DOMRect[] = [];
  for (const el of container.querySelectorAll(`[data-relation-span~="${CSS.escape(spanId)}"]`))
    for (const r of el.getClientRects()) rects.push(new DOMRect(r.left - box.left, r.top - box.top, r.width, r.height));
  return rects;
}

/** A cubic curve from `a` to `b` arching above both; its arrowhead and label point. */
export function arc(a: Point, b: Point, lift: number) {
  // Kept inside the content box (the unit leaves room above the text during relation questions)
  const top = Math.max(2, Math.min(a.y, b.y) - lift);
  const c1 = { x: a.x + (b.x - a.x) * 0.25, y: top };
  const c2 = { x: a.x + (b.x - a.x) * 0.75, y: top };
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  // The head points along the curve's end: from the second control point to the end
  const angle = Math.atan2(b.y - c2.y, b.x - c2.x);
  const size = 7;
  const corner = (turn: number) => `${b.x - size * Math.cos(angle + turn)},${b.y - size * Math.sin(angle + turn)}`;
  return {
    path: `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`,
    head: `${b.x},${b.y} ${corner(0.45)} ${corner(-0.45)}`,
    mid,
  };
}

/** Counts uses of a key: how many came before this one. */
function counter() {
  const seen = new Map<string, number>();
  return (key: string) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n;
  };
}

/** The arrows of the relations whose spans are on screen, from the end of the first span to the start of the second. */
function layoutArrows(container: HTMLElement, relations: RelationAnswer[], options: NominalOption[]): DrawnArrow[] {
  const box = container.getBoundingClientRect();
  // Arrows between the same spans, or sharing an end, are spread out
  const pairs = counter();
  const ends = counter();
  const drawn: DrawnArrow[] = [];
  for (const r of relations) {
    const from = spanRects(container, box, r.fromId);
    const to = spanRects(container, box, r.toId);
    if (from.length === 0 || to.length === 0) continue;
    // Just above the text
    const last = from[from.length - 1];
    const first = to[0];
    const n = pairs([r.fromId, r.toId].sort().join("|"));
    const a = { x: last.right - 3 - ends(r.fromId) * 6, y: last.top + 2 };
    const b = { x: first.left + 3 + ends(r.toId) * 6, y: first.top + 2 };
    const lift = Math.min(40, 14 + Math.abs(b.x - a.x) * 0.08 + Math.abs(b.y - a.y) * 0.3) + n * 12;
    const { path, head, mid } = arc(a, b, lift);
    drawn.push({
      id: r.id,
      path,
      head,
      label: { ...mid, text: optionLabelOf(options, r.value) },
      color: optionColor(options, r.value) ?? "var(--foreground)",
      ends: [r.fromId, r.toId],
    });
  }
  return drawn;
}

/** Where a relation being made starts: the end of its first span. */
function startPointOf(container: HTMLElement, start: string | null): Point | null {
  const from = start ? spanRects(container, container.getBoundingClientRect(), start).at(-1) : undefined;
  return from ? { x: from.right - 3, y: from.top + 2 } : null;
}

/**
 * The relations' arrows, and the start of a relation being made, measured
 * before paint when they change, and again when the content resizes or
 * fonts load.
 */
export function useArrowLayout(
  containerRef: RefObject<HTMLElement | null>,
  relations: RelationAnswer[] | undefined,
  options: NominalOption[] | undefined,
  start: string | null,
): { arrows: DrawnArrow[]; startPoint: Point | null } {
  const [arrows, setArrows] = useState<DrawnArrow[]>([]);
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!relations || !options || !container) return;
    setArrows(layoutArrows(container, relations, options));
    setStartPoint(startPointOf(container, start));
  }, [relations, options, start, containerRef]);

  // Measured when the relations or the start change, before paint
  useLayoutEffect(() => measure(), [measure]);

  // A resize of the content (the window, the font, the answer pane) moves the text; so can fonts loading
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(container);
    void document.fonts?.ready.then(() => measure());
    return () => observer.disconnect();
  }, [containerRef, measure]);

  return { arrows, startPoint };
}

/** While a relation is started (`active`): where the mouse is in the content box; else null. */
export function usePointer(containerRef: RefObject<HTMLElement | null>, active: boolean): Point | null {
  const [pointer, setPointer] = useState<Point | null>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !active) {
      setPointer(null);
      return;
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = container.getBoundingClientRect();
      setPointer({ x: e.clientX - box.left, y: e.clientY - box.top });
    };
    container.addEventListener("pointermove", onMove);
    return () => container.removeEventListener("pointermove", onMove);
  }, [containerRef, active]);
  return pointer;
}
