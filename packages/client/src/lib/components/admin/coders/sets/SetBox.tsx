import type { DragEvent } from "react";
import { GripVertical, Lock } from "lucide-react";
import type { CoderResponse, CoderSet } from "@annotinder/contracts";
import { SET_DRAG_TYPE, movable, setProgress, setSize, setUnitsText } from "../../../../admin/coderSetBoxes";
import { SetMenu } from "./SetMenu";

/** What a set's box can do: give it to a coder (or nobody), or split off what its coder hasn't got yet. */
export interface SetActions {
  coders: readonly CoderResponse[];
  onAssign: (set: CoderSet, coder: string | null) => void;
  onSplit: (set: CoderSet) => void;
}

/** Starts dragging a set: its name is the drag data. */
const startDrag = (set: CoderSet) => (e: DragEvent) => {
  e.dataTransfer.setData(SET_DRAG_TYPE, set.name);
  e.dataTransfer.effectAllowed = "move";
};

/**
 * A coder's set as a small box: its name, "12 / 40" with a fill as
 * progress, and a lock once its coder started it. One nobody started has a
 * handle to drag it to another coder; its menu does the same by keyboard.
 */
export function SetBox({ set, actions }: { set: CoderSet; actions: SetActions }) {
  const free = movable(set);
  return (
    <div
      draggable={free}
      onDragStart={free ? startDrag(set) : undefined}
      data-testid={`set-${set.name}`}
      className="relative flex min-w-28 items-center gap-1.5 overflow-hidden rounded-md border bg-background px-2 py-1 text-xs"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-100 to-emerald-300/70 dark:from-emerald-950 dark:to-emerald-800/70"
        style={{ width: `${Math.round(setProgress(set) * 100)}%` }}
      />
      <span className="relative flex items-center gap-1.5">
        {free ? (
          <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground" aria-hidden="true" />
        ) : (
          <Lock className="h-3 w-3 text-muted-foreground" aria-label="Started: stays with this coder" />
        )}
        <span className="font-medium">{set.name}</span>
        <span className="text-muted-foreground tabular-nums">{setUnitsText(set)}</span>
        <SetMenu
          set={set}
          coders={actions.coders}
          onAssign={(coder) => actions.onAssign(set, coder)}
          onSplit={() => actions.onSplit(set)}
        />
      </span>
    </div>
  );
}

/** A set nobody has, as a compact chip ("set07 · 40"), to drag to a coder or assign from its menu. */
export function SetChip({ set, actions }: { set: CoderSet; actions: SetActions }) {
  return (
    <span
      draggable
      onDragStart={startDrag(set)}
      data-testid={`set-${set.name}`}
      className="inline-flex cursor-grab items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2.5 text-xs"
    >
      {set.name} <span className="text-muted-foreground tabular-nums">· {setSize(set)}</span>
      <SetMenu
        set={set}
        coders={actions.coders}
        onAssign={(coder) => actions.onAssign(set, coder)}
        onSplit={() => actions.onSplit(set)}
      />
    </span>
  );
}
