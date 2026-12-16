import { CircleCheck, Eye, FlaskConical, ListMinus, RotateCcw, Trash2 } from "lucide-react";
import type { UnitKind } from "../../../design/unitKinds";
import { listActions, type ListAction } from "../../lists/listAction";
import type { ShownSet } from "./SetsBar";
import type { AnswerKind } from "./AnswerKeyDialog";

// What researchers do with units (docs/client.md, "Lists"): one unit from
// its row's menu, or the selected units from the bar above the table.

/** A unit as its actions need it. */
export interface UnitRef {
  id: number;
  externalId: string;
  /** Coded units can't be deleted. */
  coded: boolean;
}

export interface UnitHandlers {
  onShow: (unit: UnitRef) => void;
  /** Makes units normal units or test units of a type. */
  onKind: (units: UnitRef[]) => void;
  /** The right answers of a check or practice unit (and the others of its kind). */
  onAnswers: (unit: UnitRef, kind: AnswerKind) => void;
  onRemoveFromSet: (set: ShownSet, units: UnitRef[]) => void;
  onReset: (units: UnitRef[]) => void;
  /** Units that aren't coded (`coded`: how many of the chosen ones are, and stay). */
  onDelete: (units: UnitRef[], coded: number) => void;
}

/** A unit's menu: showing it, a check or practice unit's right answers, and what also works on several units. */
export function unitActions(unit: UnitRef, kind: UnitKind, current: ShownSet | null, on: UnitHandlers): ListAction[] {
  return listActions([
    { label: "Show", icon: Eye, onSelect: () => on.onShow(unit) },
    (kind === "check" || kind === "practice") && {
      label: "Right answers…",
      icon: CircleCheck,
      onSelect: () => on.onAnswers(unit, kind),
    },
    ...selectedUnitActions([unit], current, on),
  ]);
}

/**
 * The actions that work on several units at once: their kind, removing
 * them from the set shown, resetting their answers, deleting those that
 * aren't coded.
 */
export function selectedUnitActions(units: UnitRef[], current: ShownSet | null, on: UnitHandlers): ListAction[] {
  const uncoded = units.filter((u) => !u.coded);
  return listActions([
    { label: "Kind…", icon: FlaskConical, onSelect: () => on.onKind(units) },
    current && {
      label: `Remove from ${current.set}`,
      icon: ListMinus,
      onSelect: () => on.onRemoveFromSet(current, units),
    },
    { label: "Reset answers…", icon: RotateCcw, onSelect: () => on.onReset(units) },
    {
      label: "Delete…",
      icon: Trash2,
      destructive: true,
      disabled: uncoded.length === 0,
      onSelect: () => on.onDelete(uncoded, units.length - uncoded.length),
    },
  ]);
}
