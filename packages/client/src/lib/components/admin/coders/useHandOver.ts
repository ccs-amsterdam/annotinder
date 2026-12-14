import { useMemo } from "react";
import { CODER_SET } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { alsoIn, coderCounts, giveUnits, spreadUnits, type CoderWork, type Handing } from "../../../admin/moveUnits";
import { useCoderUnitsQuery, usePutSetGroupMutation, useSetGroupsQuery } from "../../../admin/queries";

/** Where a coder's units go: spread over the other coders of the coder set, or to one coder. */
export type Receiver = { spread: true } | { spread: false; coder: string };

/**
 * Handing a coder's units to other coders, in the draft's coder set:
 * moving the units they haven't coded (spread over the others,
 * `spreadUnits`, or to one coder), or copying them, or all their units, to
 * one coder (`giveUnits`). `counts`: a coder's units, and how many they
 * haven't coded; `alsoIn`: who else has those units. `handOver` saves the draft's coder set.
 */
export function useHandOver(client: ResearcherApi) {
  const groups = useSetGroupsQuery(client).data;
  const coderUnits = useCoderUnitsQuery(client).data;
  const putGroup = usePutSetGroupMutation(client);
  const sets = useMemo(() => groups?.find((g) => g.name === CODER_SET)?.sets ?? [], [groups]);
  const work: CoderWork = useMemo(
    () =>
      new Map((coderUnits?.coders ?? []).map((c) => [c.coder, { coded: new Set(c.coded), served: new Set(c.served) }])),
    [coderUnits],
  );
  const counts = useMemo(() => new Map(coderCounts(sets, work).map((c) => [c.coder, c])), [sets, work]);

  return {
    /** The coder set and what coders coded are read. */
    ready: !!groups && !!coderUnits,
    error: putGroup.error,
    pending: putGroup.isPending,
    /** The coders of the draft's coder set besides `coder`. */
    others: (coder: string) => sets.filter((s) => s.name !== coder).map((s) => s.name),
    counts: (coder: string) => counts.get(coder) ?? { coder, units: 0, coded: 0, toCode: 0 },
    /** The other coders who also have units `coder` hasn't coded (they keep them). */
    alsoIn: (coder: string) => alsoIn(sets, coder, work),
    handOver: async (from: string, handing: Handing, to: Receiver) => {
      const next = to.spread ? spreadUnits(sets, from, work).sets : giveUnits(sets, from, to.coder, handing, work).sets;
      await putGroup.mutateAsync({ group: CODER_SET, body: { sets: next } });
    },
  };
}
