import { useState } from "react";
import { TEST_SET, TEST_SET_TYPES, type SetGroupResponse } from "@annotinder/contracts";
import { setColumnChoices } from "../../../admin/setsFromColumn";
import { Button } from "@/components/ui/button";
import type { ShownSet } from "./SetsBar";
import type { SetChange } from "./useSetChange";

/** In the bar of the selected units: put them in a set (a new one, or one there is) of a set column (with a role, or a group set). */
export function PutInSet({
  ids,
  groups,
  current,
  change,
  crowd,
}: {
  /** The selected units. */
  ids: number[];
  groups: SetGroupResponse[];
  /** The set shown, if any: its column is the one chosen first. */
  current: ShownSet | null;
  change: SetChange;
  /** A crowd's study: group sets, and no coder set. */
  crowd: boolean;
}) {
  const [group, setGroup] = useState<string>(current?.group ?? groups[0]?.name ?? TEST_SET);
  const [setName, setSetName] = useState("");
  const sets = groups.find((g) => g.name === group)?.sets ?? [];
  const name = setName.trim();
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs">
      Put in set
      <input
        aria-label="Set"
        list="unitpage-sets"
        className="h-6 w-32 rounded-md border border-input bg-background px-2 font-mono text-xs"
        placeholder={group === TEST_SET ? "e.g. check" : "e.g. anna or pre"}
        value={setName}
        onChange={(e) => setSetName(e.target.value)}
      />
      <datalist id="unitpage-sets">
        {(group === TEST_SET ? TEST_SET_TYPES : sets.map((s) => s.name)).map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      of
      <select
        aria-label="Group"
        className="h-6 rounded-md border border-input bg-background px-2 font-mono text-xs"
        value={group}
        onChange={(e) => setGroup(e.target.value)}
      >
        {setColumnChoices(groups, crowd).map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <Button size="xs" className="h-6" onClick={() => change.putIn(group, name, ids)} disabled={!name || change.pending}>
        Put in
      </Button>
    </span>
  );
}
