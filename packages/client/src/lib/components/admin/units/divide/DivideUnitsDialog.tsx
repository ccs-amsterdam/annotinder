import { useState } from "react";
import { conditionText, type UnitFilter } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import {
  useDivideUnitsMutation,
  useSetGroupsQuery,
  useUnitFieldsQuery,
  useUnitPageQuery,
  useUnitsQuery,
} from "../../../../admin/queries";
import { unitsWithoutValue } from "../../../../admin/setKinds";
import { DIVIDE_TITLES, whichUnits, type DivideTarget, type WhichChoice } from "../../../../admin/divideUnits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HelpButton } from "../../../../help/HelpButton";
import { ColumnsChoice } from "./ColumnsChoice";
import { WhichUnits, type WhichCounts } from "./WhichUnits";
import { useCoders, useGroups, useParts, type DivideInto } from "./targets";

/** What the dialog starts from: the Units page's selection and filter, the Coders page's selected coders. */
export interface DivideFrom {
  selected?: readonly number[];
  filter?: UnitFilter;
  coders?: readonly string[];
  /** The group set chosen first. */
  groupSet?: string;
}

/** Why nothing was divided: every unit had its coders, or (groups) all were test units, which are for every group. */
const NOTHING_TEXT: Record<DivideTarget, string> = {
  coders: "No unit could take another coder.",
  groups: "No units to divide: test units are for every group.",
  parts: "No units to divide.",
};

const STRATIFY_TEXT: Record<DivideTarget, string> = {
  coders: "Each value spreads as evenly as possible over the coders.",
  groups: "Each value spreads as evenly as possible over the groups.",
  parts: "Each part gets the same mix of these values.",
};

/** One of the targets, for this dialog (each hook is always called: hooks are never called conditionally). */
function useInto(client: ResearcherApi, target: DivideTarget, keepValues: boolean, from: DivideFrom): DivideInto {
  const groups = useSetGroupsQuery(client).data ?? [];
  const parts = useParts(groups, keepValues);
  const groupSets = useGroups(groups, keepValues, from.groupSet);
  const coders = useCoders(client, from.coders);
  return target === "parts" ? parts : target === "groups" ? groupSets : coders;
}

/** How many units each choice of "which units" takes (undefined: not offered). */
function useCounts(client: ResearcherApi, target: DivideTarget, column: string, from: DivideFrom) {
  const units = (useUnitsQuery(client).data ?? []).map((u) => u.id);
  const groups = useSetGroupsQuery(client).data ?? [];
  const filter = from.filter ?? [];
  const filtered = useUnitPageQuery(client, { offset: 0, limit: 1, filter }).data?.total;
  const hasColumn = target !== "coders" && groups.some((g) => g.name === column);
  const empty = hasColumn ? unitsWithoutValue(units, groups, column) : [];
  const counts: WhichCounts = {
    all: units.length,
    selection: from.selected?.length ? from.selected.length : undefined,
    filter: filter.length > 0 ? filtered : undefined,
    empty: hasColumn ? empty.length : undefined,
  };
  return { counts, empty };
}

/**
 * The one dialog behind "Distribute units over coders" (a team),
 * "Make groups" (a crowd) and "Split into parts" (docs/plans/
 * units-as-data.md §7): which units, optionally ordered and stratified by
 * columns, over the coders, groups or parts. The server divides them
 * (`POST /sets/:group/divide`); the units divided leave the column's other
 * sets, the rest stays.
 */
export function DivideUnitsForm({
  client,
  target,
  from = {},
  onDone,
}: {
  client: ResearcherApi;
  target: DivideTarget;
  from?: DivideFrom;
  onDone: () => void;
}) {
  const fields = (useUnitFieldsQuery(client).data ?? []).map((f) => f.name);
  const divide = useDivideUnitsMutation(client);
  const [which, setWhich] = useState<WhichChoice>(
    from.selected?.length ? "selection" : from.filter?.length ? "filter" : "all",
  );
  const [orderBy, setOrderBy] = useState<string[]>([]);
  const [stratifyBy, setStratifyBy] = useState<string[]>([]);
  const [nothing, setNothing] = useState(false);
  const into = useInto(client, target, which === "empty", from);
  const { counts, empty } = useCounts(client, target, into.column, from);
  const chosen = counts[which] ?? 0;
  const save = () =>
    divide.mutate(
      {
        group: into.column,
        body: {
          units: whichUnits(which, { selected: from.selected ?? [], filter: from.filter ?? [], empty }),
          sets: into.sets,
          orderBy,
          stratifyBy,
          perUnit: into.perUnit,
          way: into.way,
        },
      },
      { onSuccess: (result) => (result.units === 0 ? setNothing(true) : onDone()) },
    );

  return (
    <div className="flex flex-col gap-3 text-sm">
      <WhichUnits counts={counts} value={which} onChange={setWhich} />
      {which === "filter" && from.filter && (
        <p className="text-xs text-muted-foreground">{from.filter.map(conditionText).join("; ")}</p>
      )}
      {into.fields}
      <ColumnsChoice label="Order by" fields={fields} value={orderBy} onChange={setOrderBy} />
      <ColumnsChoice label="Stratify by" fields={fields} value={stratifyBy} onChange={setStratifyBy} />
      <p className="text-xs text-muted-foreground">
        {orderBy.length > 0 ? "Each set keeps the units in this order. " : "The units are shuffled. "}
        {stratifyBy.length > 0 && STRATIFY_TEXT[target]}
      </p>
      {into.problem && <p className="text-xs text-destructive">{into.problem}</p>}
      {nothing && <p className="text-xs text-destructive">{NOTHING_TEXT[target]}</p>}
      {divide.isError && <p className="text-xs text-destructive">{divide.error.message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!!into.problem || chosen === 0 || divide.isPending} onClick={save}>
          {divide.isPending ? "Dividing..." : DIVIDE_TITLES[target]}
        </Button>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <HelpButton topic="sets" label="Help: sets" />
      </div>
    </div>
  );
}

const DESCRIPTIONS: Record<DivideTarget, string> = {
  coders: "Gives the units their coders in the coder set. Units a coder has stay theirs.",
  groups: "Divides the units over a group set's groups. Test units are for every group.",
  parts: "Divides the units over the part set's values, e.g. pre and post.",
};

/** `DivideUnitsForm` in a dialog. */
export function DivideUnitsDialog({
  client,
  target,
  from,
  onClose,
}: {
  client: ResearcherApi;
  target: DivideTarget;
  from?: DivideFrom;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{DIVIDE_TITLES[target]}</DialogTitle>
          <DialogDescription>{DESCRIPTIONS[target]}</DialogDescription>
        </DialogHeader>
        <DivideUnitsForm client={client} target={target} from={from} onDone={onClose} />
      </DialogContent>
    </Dialog>
  );
}
