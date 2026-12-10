import { CODER_SET, TEST_SET, type SetGroupResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { keysToIds, type CoderLine } from "../../../admin/coderLines";
import type { CoderSetPlan } from "../../../admin/coderSet";
import { useCoderMutations, useDeleteSetGroupMutation, usePutSetGroupMutation } from "../../../admin/queries";

/**
 * Saving the "A set per coder" form: the new coders first, then the coder
 * set (by coder id), then the test set when it changed.
 */
export function useSaveSetPerCoder(client: ResearcherApi, groups: readonly SetGroupResponse[]) {
  const { create } = useCoderMutations(client);
  const putGroup = usePutSetGroupMutation(client);
  const deleteGroup = useDeleteSetGroupMutation(client);
  const hasTests = groups.some((g) => g.name === TEST_SET);
  return {
    saving: create.isPending || putGroup.isPending || deleteGroup.isPending,
    error: create.error ?? putGroup.error ?? deleteGroup.error,
    save: async (lines: readonly CoderLine[], plan: CoderSetPlan) => {
      try {
        const fresh = lines.filter((l) => l.coder === null);
        const made =
          fresh.length > 0
            ? (
                await create.mutateAsync({
                  coders: fresh.map((l) => ({ email: l.email, ...(l.name ? { name: l.name } : {}) })),
                })
              ).coders
            : [];
        const toId = keysToIds(made);
        const sets = plan.sets.map((s) => ({ ...s, name: toId(s.name) }));
        await putGroup.mutateAsync({ group: CODER_SET, body: { sets } });
        if (plan.testSets && plan.testSets.length > 0)
          await putGroup.mutateAsync({ group: TEST_SET, body: { sets: plan.testSets } });
        else if (plan.testSets && hasTests) await deleteGroup.mutateAsync(TEST_SET);
        return true;
      } catch {
        // Shown in the form (the mutation's error)
        return false;
      }
    },
  };
}
