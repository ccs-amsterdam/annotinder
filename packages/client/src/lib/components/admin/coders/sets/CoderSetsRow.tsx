import { coderLabel, type CoderResponse, type CoderSet } from "@annotinder/contracts";
import { setsOfCoder, unassignedSets } from "../../../../admin/coderSetBoxes";
import { DropZone } from "./DropZone";
import { SetBox, SetChip, type SetActions } from "./SetBox";

/** A coder's sets, in the order they code them; a set dropped here becomes theirs. */
export function CoderSetsRow({
  coder,
  sets,
  actions,
  onDrop,
}: {
  coder: CoderResponse;
  sets: readonly CoderSet[];
  actions: SetActions;
  onDrop: (set: string) => void;
}) {
  const mine = setsOfCoder(coder, sets);
  return (
    <DropZone label={`Sets of ${coderLabel(coder)}`} onDrop={onDrop} className="flex flex-wrap gap-1.5 p-1">
      {mine.length === 0 ? (
        <span className="px-1 py-0.5 text-xs text-muted-foreground">No sets: drop one here.</span>
      ) : (
        mine.map((s) => <SetBox key={s.name} set={s} actions={actions} />)
      )}
    </DropZone>
  );
}

/** The sets nobody has, as chips; a set dropped here goes back to them (if nobody started it). */
export function UnassignedSets({
  sets,
  actions,
  onDrop,
}: {
  sets: readonly CoderSet[];
  actions: SetActions;
  onDrop: (set: string) => void;
}) {
  const free = unassignedSets(sets);
  return (
    <DropZone label="Sets without a coder" onDrop={onDrop} className="flex flex-col gap-1.5 border border-dashed p-2">
      <span className="text-xs font-medium text-muted-foreground">
        Sets without a coder{free.length > 0 ? ` (${free.length})` : ""}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {free.length === 0 ? (
          <span className="text-xs text-muted-foreground">None. Drop a set here to take it back from its coder.</span>
        ) : (
          free.map((s) => <SetChip key={s.name} set={s} actions={actions} />)
        )}
      </div>
    </DropZone>
  );
}
