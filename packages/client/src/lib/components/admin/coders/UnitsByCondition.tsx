import { useState } from "react";
import { CONDITION_SET, splitIntoSets, type DesignVersion, type TopLevelItem } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useCreateDesignVersionMutation,
  usePutSetGroupMutation,
  useSetGroupsQuery,
  useUnitsQuery,
  useUpdateDesignVersionMutation,
} from "../../../admin/queries";
import { unitsConditions, withUnitsCondition } from "../../../design/conditionExperiment";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * "Coders see units based on their assigned condition": ticked when
 * Random groups in the design give their groups the units of condition sets. Clicking it never ticks it: it
 * says where the condition is set, or how to make one, with a helper that
 * makes it right away.
 */
export function UnitsByCondition({ client, latest }: { client: ResearcherApi; latest: DesignVersion | null }) {
  const [open, setOpen] = useState(false);
  const conditions = unitsConditions(latest?.items ?? []);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={conditions.length > 0}
          onChange={() => {}}
          onClick={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
        />
        Coders see units based on their assigned condition
      </label>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Units by condition</DialogTitle>
              <DialogDescription>Each coder gets a condition, and only the units of that condition.</DialogDescription>
            </DialogHeader>
            {conditions.length > 0 ? (
              <ConditionSet names={conditions} />
            ) : (
              <MakeCondition client={client} latest={latest} onDone={() => setOpen(false)} />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** Where a study's condition is set. */
function ConditionSet({ names }: { names: string[] }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>
        Random groups <span className="font-mono">{names.join(", ")}</span> in the design (Questions page) put each
        coder in a group (a condition).
      </p>
      <p>
        The units of each condition are in the <span className="font-mono">{CONDITION_SET}</span> on the Units page. To
        stop, remove the Random groups from the design, or the condition sets their groups get.
      </p>
      <HelpButton
        topic="experimental-conditions#giving-each-condition-its-own-units"
        label="Help: units by condition"
      />
    </div>
  );
}

/** How to make units by condition, and a helper that does it: a condition set, and an experiment in the design. */
function MakeCondition({
  client,
  latest,
  onDone,
}: {
  client: ResearcherApi;
  latest: DesignVersion | null;
  onDone: () => void;
}) {
  const groups = useSetGroupsQuery(client).data ?? [];
  const units = useUnitsQuery(client).data ?? [];
  const existing = groups.find((g) => g.name === CONDITION_SET);
  const [text, setText] = useState("control\ntreatment");
  const names = [
    ...new Set(
      text
        .split(/[\n,]/)
        .map((n) => n.trim())
        .filter(Boolean),
    ),
  ];
  const make = useMakeCondition(client, latest);
  const ready = existing ? true : names.length >= 2 && units.length > 0;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p>Two things make it:</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          A <span className="font-mono">{CONDITION_SET}</span> on the Units page: which units belong to which condition.
        </li>
        <li>
          Random groups at the start of the design that put each coder in a group, each group linked to its condition
          set.
        </li>
      </ol>
      {existing ? (
        <p>
          The study has a {CONDITION_SET} ({existing.sets.map((s) => s.name).join(", ")}). Make the Random groups now?
        </p>
      ) : (
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Make them now: the conditions, one per line (the units are split over them at random)
          <textarea
            className="min-h-16 rounded-md border border-input bg-background p-2 font-mono text-xs font-normal"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}
      {make.error && <p className="text-xs text-destructive">{make.error.message}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!ready || make.isPending}
          onClick={() =>
            make
              .run(
                existing ? null : names,
                units.map((u) => u.id),
                existing ? existing.sets.map((s) => s.name) : names,
              )
              .then(onDone, () => {})
          }
        >
          Make them
        </Button>
      </div>
      <HelpButton
        topic="experimental-conditions#giving-each-condition-its-own-units"
        label="Help: units by condition"
      />
    </div>
  );
}

/** Makes units by condition: the condition set (unless `names` is null: kept), then the experiment in the draft design. */
function useMakeCondition(client: ResearcherApi, latest: DesignVersion | null) {
  const putGroup = usePutSetGroupMutation(client);
  const create = useCreateDesignVersionMutation(client);
  const update = useUpdateDesignVersionMutation(client);
  const run = async (names: string[] | null, unitIds: number[], sets: string[]) => {
    if (names) {
      const split = splitIntoSets(unitIds, { sets: names.length, shuffle: true, seed: Date.now() % 1_000_000 });
      const sets = split.map((s, i) => ({ name: names[i]!, unitIds: s.units, ordered: false }));
      await putGroup.mutateAsync({ group: CONDITION_SET, body: { sets } });
    }
    const items = withUnitsCondition((latest?.items ?? []) as TopLevelItem[], sets);
    if (latest && !latest.immutable)
      await update.mutateAsync({ id: latest.id, body: { items, revision: latest.revision } });
    else
      await create.mutateAsync({
        items,
        ...(latest ? { session: latest.session, public: latest.public, units: latest.units } : {}),
      });
  };
  const error = putGroup.error ?? create.error ?? update.error;
  return { run, error, isPending: putGroup.isPending || create.isPending || update.isPending };
}
