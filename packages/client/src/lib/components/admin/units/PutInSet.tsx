import { useState } from "react";
import { ROLE_COLUMNS, TEST_SET, isRoleColumn, type SetGroupResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import type { ShownSet } from "./SetsBar";
import type { SetChange } from "./useSetChange";

/** In the bar of the selected units: put them in a set (a new one, or one there is) of a set column (with a role, or a group set). */
export function PutInSet({
  ids,
  groups,
  current,
  change,
}: {
  /** The selected units. */
  ids: number[];
  groups: SetGroupResponse[];
  /** The set shown, if any: its column is the one chosen first. */
  current: ShownSet | null;
  change: SetChange;
}) {
  const [group, setGroup] = useState<string>(current?.group ?? groups[0]?.name ?? TEST_SET);
  const [setName, setSetName] = useState("");
  const sets = groups.find((g) => g.name === group)?.sets ?? [];
  const name = setName.trim();
  return (
    <span className="flex items-center gap-1.5 text-xs">
      Put in set
      <input
        aria-label="Set"
        list="unitpage-sets"
        className="h-7 w-32 rounded-md border border-input bg-background px-2 font-mono text-xs"
        placeholder={group === TEST_SET ? "e.g. check" : "e.g. anna or pre"}
        value={setName}
        onChange={(e) => setSetName(e.target.value)}
      />
      <datalist id="unitpage-sets">
        {(group === TEST_SET ? ["overlap", "practice", "check"] : sets.map((s) => s.name)).map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      of
      <select
        aria-label="Group"
        className="h-7 rounded-md border border-input bg-background px-2 font-mono text-xs"
        value={group}
        onChange={(e) => setGroup(e.target.value)}
      >
        {[...ROLE_COLUMNS, ...groups.map((g) => g.name).filter((name) => !isRoleColumn(name))].map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <Button size="xs" onClick={() => change.putIn(group, name, ids)} disabled={!name || change.pending}>
        Put in
      </Button>
    </span>
  );
}
