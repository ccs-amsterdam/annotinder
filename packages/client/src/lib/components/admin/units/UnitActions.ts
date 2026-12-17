import { Archive, ArchiveRestore, CircleCheck, Eye, FlaskConical, ListMinus, RotateCcw, Trash2 } from "lucide-react";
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
  coded: boolean;
  deployed: boolean;
}

/** A coded or deployed unit is removed (and can be restored), another deleted. */
export const isKept = (unit: UnitRef): boolean => unit.coded || unit.deployed;

export interface UnitHandlers {
  onShow: (unit: UnitRef) => void;
  /** Makes units normal units or test units of a type. */
  onKind: (units: UnitRef[]) => void;
  /** The right answers of a check or practice unit (and the others of its kind). */
  onAnswers: (unit: UnitRef, kind: AnswerKind) => void;
  onRemoveFromSet: (set: ShownSet, units: UnitRef[]) => void;
  onReset: (units: UnitRef[]) => void;
  /** Deletes the units, or removes the coded and deployed ones. */
  onDelete: (units: UnitRef[]) => void;
  /** Puts removed units back. */
  onRestore: (units: UnitRef[]) => void;
}

/** `unit "u1"` or `3 units`. */
export const unitsText = (units: UnitRef[]) =>
  units.length === 1 ? `unit "${units[0].externalId}"` : `${units.length} units`;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const RESTORE_NOTE = "You can restore removed units.";

/** The question before deleting units, or removing the coded and deployed ones (both: how many of each). */
export function deleteQuestion(units: UnitRef[]) {
  const kept = units.filter(isKept);
  const deleted = units.length - kept.length;
  if (kept.length === 0) return { title: `Delete ${unitsText(units)}?`, confirmLabel: "Delete", destructive: true };
  const what = kept.every((u) => u.coded) ? "coded unit" : "coded or deployed unit";
  if (deleted === 0)
    return {
      title: `Remove ${unitsText(units)}?`,
      text: `Coders no longer get ${units.length === 1 ? "it" : "them"} from the next deploy; the answers stay. ${RESTORE_NOTE}`,
      confirmLabel: "Remove",
    };
  return {
    title: `Delete or remove ${units.length} units?`,
    text: `${count(deleted, "unit")} ${deleted === 1 ? "is" : "are"} deleted; ${count(kept.length, what)} ${kept.length === 1 ? "is" : "are"} removed: their answers stay. ${RESTORE_NOTE}`,
    confirmLabel: "Delete and remove",
    destructive: true,
  };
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

/** A removed unit's menu: showing it, restoring it. */
export function removedUnitActions(unit: UnitRef, on: UnitHandlers): ListAction[] {
  return [{ label: "Show", icon: Eye, onSelect: () => on.onShow(unit) }, ...selectedRemovedActions([unit], on)];
}

/** What works on selected removed units: restoring them. */
export const selectedRemovedActions = (units: UnitRef[], on: UnitHandlers): ListAction[] => [
  { label: "Restore", icon: ArchiveRestore, onSelect: () => on.onRestore(units) },
];

/** "Delete…", "Remove…" (coded or deployed units) or, for both, "Delete or remove…". */
function deleteAction(units: UnitRef[], on: UnitHandlers): ListAction {
  const kept = units.filter(isKept).length;
  const label = kept === 0 ? "Delete…" : kept === units.length ? "Remove…" : "Delete or remove…";
  return {
    label,
    icon: kept === units.length ? Archive : Trash2,
    destructive: kept < units.length,
    onSelect: () => on.onDelete(units),
  };
}

/**
 * The actions that work on several units at once: their kind, removing
 * them from the set shown, resetting their answers, deleting them (or
 * removing the coded and deployed ones).
 */
export function selectedUnitActions(units: UnitRef[], current: ShownSet | null, on: UnitHandlers): ListAction[] {
  return listActions([
    { label: "Kind…", icon: FlaskConical, onSelect: () => on.onKind(units) },
    current && {
      label: `Remove from ${current.set}`,
      icon: ListMinus,
      onSelect: () => on.onRemoveFromSet(current, units),
    },
    { label: "Reset answers…", icon: RotateCcw, onSelect: () => on.onReset(units) },
    deleteAction(units, on),
  ]);
}
