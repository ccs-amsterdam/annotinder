import type { CoderResponse, CoderSet } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { useCoderSetMutations, useCoderSetsQuery } from "../../../../admin/queries";
import type { SetActions } from "./SetBox";

/**
 * The sets of `coder_set` with their coders, and what the boxes do with
 * them: give a set to a coder (live; a set dropped where it is stays), or
 * split off what its coder hasn't got yet.
 */
export function useSetBoxes(client: ResearcherApi, experts: readonly CoderResponse[]) {
  const sets = useCoderSetsQuery(client).data ?? [];
  const { assign, split } = useCoderSetMutations(client);
  const byName = new Map(sets.map((s) => [s.name, s]));
  const assignTo = (set: CoderSet, coder: string | null) => {
    if (set.coder === coder || set.started) return;
    assign.mutate({ name: set.name, coder });
  };
  const actions: SetActions = {
    coders: experts,
    onAssign: assignTo,
    onSplit: (set) => split.mutate(set.name),
  };
  return {
    sets,
    actions,
    /** A dropped set (by name) goes to this coder, or to nobody. */
    drop: (name: string, coder: string | null) => {
      const set = byName.get(name);
      if (set) assignTo(set, coder);
    },
    error: assign.error ?? split.error,
  };
}
