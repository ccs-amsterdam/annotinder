import { TEST_SET, type RoleColumn, type SetGroupResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { usePutSetGroupMutation } from "../../../admin/queries";
import type { ShownSet } from "./SetsBar";

/** Putting units in a set, and removing them from one. */
export function useSetChange(client: ResearcherApi, groups: SetGroupResponse[]) {
  const putGroup = usePutSetGroupMutation(client);

  /** The group's sets with `change` applied to one set (made if new). */
  const changed = (groupName: RoleColumn, name: string, ids: number[], change: (old: number[]) => number[]) => {
    // A unit is in one test set: putting it in one takes it out of the others
    const existing = (groups.find((g) => g.name === groupName)?.sets ?? []).map((s) =>
      groupName === TEST_SET && s.name !== name ? { ...s, unitIds: s.unitIds.filter((id) => !ids.includes(id)) } : s,
    );
    const next = existing.some((s) => s.name === name)
      ? existing.map((s) => (s.name === name ? { ...s, unitIds: change(s.unitIds) } : s))
      : [...existing, { name, unitIds: change([]), ordered: false }];
    return next.filter((s) => s.unitIds.length > 0);
  };

  return {
    putIn: (group: RoleColumn, name: string, ids: number[]) =>
      putGroup.mutate({
        group,
        body: { sets: changed(group, name, ids, (old) => [...old, ...ids.filter((id) => !old.includes(id))]) },
      }),
    removeFrom: (set: ShownSet, ids: number[], onSuccess: () => void) =>
      putGroup.mutate(
        {
          group: set.group,
          body: { sets: changed(set.group, set.set, ids, (old) => old.filter((id) => !ids.includes(id))) },
        },
        { onSuccess },
      ),
    pending: putGroup.isPending,
    error: putGroup.error,
  };
}

export type SetChange = ReturnType<typeof useSetChange>;
