import { useState } from "react";
import { TEST_SET, TEST_SET_TYPES, type SetGroupResponse, type TestSetType } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCoderUnitsQuery, usePutSetGroupMutation, useUnitsQuery } from "../../../admin/queries";
import { TEST_LABELS, TEST_SET_INFO } from "../../../admin/setKinds";
import { pickTestUnits, unitCoderCounts } from "../../../admin/testUnits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * "Assign test units" (docs/architecture.md §6): makes the units'
 * `test_set`, this many units of each type, the units with the most
 * coders first (`pickTestUnits`). An existing test set is overwritten,
 * after asking; its units that become normal units keep their coders.
 */
export function TestSetDialog({
  client,
  groups,
  onDone,
}: {
  client: ResearcherApi;
  groups: SetGroupResponse[];
  onDone: () => void;
}) {
  const unitIds = (useUnitsQuery(client).data ?? []).map((u) => u.id);
  const coderUnits = useCoderUnitsQuery(client).data;
  const putGroup = usePutSetGroupMutation(client);
  const existing = groups.find((g) => g.name === TEST_SET);
  const [counts, setCounts] = useState<Record<TestSetType, number>>(
    () =>
      Object.fromEntries(
        TEST_SET_TYPES.map((t) => [t, existing?.sets.find((s) => s.name === t)?.unitIds.length ?? 0]),
      ) as Record<TestSetType, number>,
  );
  const [confirming, setConfirming] = useState(false);
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const total = TEST_SET_TYPES.reduce((n, t) => n + counts[t], 0);
  const problem =
    unitIds.length === 0
      ? "The study has no units yet: upload them first."
      : !coderUnits
        ? "Loading…"
        : total === 0
          ? "Give a number of units for at least one type."
          : total >= unitIds.length
            ? `There are ${unitIds.length} units: leave some for coding.`
            : null;

  const save = () => {
    const sets = pickTestUnits(unitIds, unitCoderCounts(groups, coderUnits!), counts, seed);
    putGroup.mutate({ group: TEST_SET, body: { sets } }, { onSuccess: onDone });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onDone()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? "Reassign test units" : "Assign test units"}</DialogTitle>
          <DialogDescription>
            Takes the units with the most coders (equals at random) of the {unitIds.length} units, as the units&apos;
            test set (<span className="font-mono">test_set</span>). Every coder gets them, besides their own units. To
            choose which units, change a unit&apos;s kind in its menu on the Units page.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          {TEST_SET_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-2 text-xs" title={TEST_SET_INFO[type]}>
              <span className="w-32 font-semibold">{TEST_LABELS[type]}</span>
              <Input
                type="number"
                aria-label={TEST_LABELS[type]}
                min={0}
                className="h-8 w-20 text-xs"
                value={counts[type]}
                onChange={(e) => setCounts({ ...counts, [type]: Math.max(0, Math.floor(Number(e.target.value))) })}
              />
              units
            </label>
          ))}
          <p className="text-xs text-muted-foreground">
            Practice units come in the order taken (<span className="font-mono">practice#1</span>, …). Practice and gold
            units need their right answers (<span className="font-mono">answer_&lt;question&gt;</span>): upload them
            with the units, or write them in the Units settings of the unit block.
          </p>
          {existing && (
            <p className="text-xs text-muted-foreground">
              Units that stop being test units keep the coders who coded them.
            </p>
          )}
          {problem && <p className="text-xs text-destructive">{problem}</p>}
          {putGroup.isError && <p className="text-xs text-destructive">{putGroup.error.message}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onDone}>
              Cancel
            </Button>
            {confirming && existing && (
              <span className="mr-auto self-center text-xs text-amber-700 dark:text-amber-400">
                The test set exists ({existing.sets.map((s) => `${s.unitIds.length} ${s.name}`).join(", ")}): overwrite
                it?
              </span>
            )}
            <Button
              disabled={problem !== null || putGroup.isPending}
              onClick={() => (existing && !confirming ? setConfirming(true) : save())}
            >
              {putGroup.isPending ? "Assigning…" : confirming && existing ? "Overwrite" : "Assign test units"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
