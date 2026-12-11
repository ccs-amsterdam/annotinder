import type { RefObject } from "react";
import { useRelationAnnotation } from "../context/relationAnnotation";
import { arc, useArrowLayout, usePointer, type DrawnArrow, type Point } from "./relationArrowLayout";

// Arrows between related spans (docs/client.md §4 "Span and relation
// answers"). The SVG sits inside the unit's content and is positioned
// against it, so it scrolls with the text by itself (relationArrowLayout.ts
// measures where they go).

/** The relations of the current relation question as arrows over the unit's text, plus one following the pointer while a relation is made. */
export function RelationArrows({ containerRef }: { containerRef: RefObject<HTMLElement | null> }) {
  const ctx = useRelationAnnotation();
  // What the arrows are drawn from: pointing at one (`highlighted`) changes how it looks, not where it is
  const start = ctx?.start ?? null;
  const { arrows, startPoint } = useArrowLayout(containerRef, ctx?.relations, ctx?.options, start);
  const pointer = usePointer(containerRef, start !== null);

  if (!ctx) return null;
  const highlighted = ctx.highlighted;
  const isFull = (a: DrawnArrow) => highlighted === a.id || a.ends.includes(highlighted ?? "");

  return (
    <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible" aria-hidden="true">
      {arrows.map((a) => (
        <Arrow
          key={a.id}
          arrow={a}
          full={isFull(a)}
          // Faint until pointed at (the arrow, its spans): then solid, with its label
          opacity={isFull(a) ? 1 : highlighted === null ? 0.35 : 0.15}
          onOpen={() => ctx.openRelation(a.id)}
          onHighlight={(on) => ctx.setHighlighted(on ? a.id : null)}
        />
      ))}
      {startPoint && pointer && <RubberArrow from={startPoint} to={pointer} />}
    </svg>
  );
}

/** One relation's arrow; `full`: pointed at, so solid and with its label. */
function Arrow({
  arrow: a,
  full,
  opacity,
  onOpen,
  onHighlight,
}: {
  arrow: DrawnArrow;
  full: boolean;
  opacity: number;
  /** Opens the relation (to change or remove it). */
  onOpen: () => void;
  onHighlight: (on: boolean) => void;
}) {
  const events = {
    onClick: onOpen,
    onPointerEnter: () => onHighlight(true),
    onPointerLeave: () => onHighlight(false),
  };
  return (
    <g data-relation-arrow={a.id} style={{ opacity }} className="transition-opacity">
      <path d={a.path} fill="none" stroke={a.color} strokeWidth={full ? 2.5 : 1.75} />
      {/* A wider invisible line: easy to point at; clicking it opens the relation (to change or remove it) */}
      <path
        d={a.path}
        fill="none"
        stroke="transparent"
        strokeWidth={12}
        className="pointer-events-auto cursor-pointer"
        aria-label={a.label.text}
        {...events}
      />
      <polygon points={a.head} fill={a.color} />
      {full && (
        <g className="pointer-events-auto cursor-pointer" {...events}>
          <ArrowLabel arrow={a} />
        </g>
      )}
    </g>
  );
}

/** An arrow's label: its relation type, in a box at the top of the curve. */
function ArrowLabel({ arrow: a }: { arrow: DrawnArrow }) {
  const width = a.label.text.length * 6.2 + 10;
  return (
    <>
      <rect
        x={a.label.x - width / 2}
        y={a.label.y - 8}
        width={width}
        height={16}
        rx={4}
        fill="var(--background)"
        stroke={a.color}
      />
      <text
        x={a.label.x}
        y={a.label.y + 3.5}
        textAnchor="middle"
        fontSize={10.5}
        fontWeight={600}
        fill="var(--foreground)"
      >
        {a.label.text}
      </text>
    </>
  );
}

/** The dashed arrow from a relation's start to the pointer, while it is made. */
function RubberArrow({ from, to }: { from: Point; to: Point }) {
  const { path, head } = arc(from, to, 20);
  return (
    <g opacity={0.7}>
      <path d={path} fill="none" stroke="var(--wood)" strokeWidth={2} strokeDasharray="5 4" />
      <polygon points={head} fill="var(--wood)" />
    </g>
  );
}
