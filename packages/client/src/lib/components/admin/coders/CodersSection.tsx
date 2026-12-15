import { useMemo, useState, type ReactNode } from "react";
import { UserPlus } from "lucide-react";
import { type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  coderColumns,
  DEFAULT_CODER_SORT,
  sortCoders,
  type CoderColumn,
  type CoderSort,
  type SortValues,
} from "../../../admin/codersTable";
import { signedInCoders } from "../../../admin/studyKind";
import { useCoderDeletionMutations, useCoderMutations, useCodersQuery, useStudyQuery } from "../../../admin/queries";
import { coderNames } from "../../../admin/coderNames";
import { Button } from "@/components/ui/button";
import { SelectionBar } from "../../lists/SelectionBar";
import { useSelection } from "../../lists/useSelection";
import type { ListAction } from "../../lists/listAction";
import { AddCodersDialog } from "./AddCodersDialog";
import { BlockCodersDialog } from "./BlockCodersDialog";
import { coderActions, selectedActions, type CodersDialog, type OneCoderDialog } from "./CoderActions";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { CoderSessionsDialog } from "./CoderSessions";
import { CodersTable, type CoderCells } from "./CodersTable";
import { deletionTarget } from "./deletionTarget";
import { EditCoderDialog } from "./EditCoderDialog";
import { HandOverDialog } from "./HandOverDialog";
import { MaxUnitsDialog } from "./MaxUnitsDialog";
import { UnassignedNotice } from "./UnassignedNotice";
import type { GroupFilter } from "./GroupSetsPanel";
import { useHandOver } from "./useHandOver";

/** What is open on top of the page. */
type Open =
  | { dialog: "add" }
  | { dialog: OneCoderDialog; coder: CoderResponse }
  | { dialog: CodersDialog; coders: CoderResponse[] }
  | null;

/**
 * What a team's way adds to the coders table (TeamCoders.tsx): columns
 * (after Coded), their cells and values to sort by, what goes above the
 * table for the selected coders (none selected: all), and actions for the
 * selected coders and in each row's menu.
 */
export interface CoderExtras {
  columns: CoderColumn[];
  cells: CoderCells;
  sortValues: SortValues;
  above?: (selected: CoderResponse[]) => ReactNode;
  actions?: (coders: CoderResponse[], open: (dialog: CodersDialog, coders: CoderResponse[]) => void) => ListAction[];
}

/** The study's coders (a crowd's of one group, with `filter`), with "Add coders" (a team) and their dialogs. */
export function CodersSection({
  client,
  extras,
  filter = null,
  onClearFilter,
}: {
  client: ResearcherApi;
  extras?: CoderExtras;
  filter?: GroupFilter | null;
  onClearFilter?: () => void;
}) {
  const team = useStudyQuery(client).data?.kind === "team";
  const codersQuery = useCodersQuery(client);
  const all = codersQuery.data?.coders ?? [];
  const shown = filter ? all.filter((c) => c.groups[filter.set] === filter.group) : all;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <section data-guide="coders-table" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">The coders</h3>
        {team && (
          <Button
            data-guide="add-coders"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => setOpen({ dialog: "add" })}
          >
            <UserPlus className="h-3.5 w-3.5" /> Add coders
          </Button>
        )}
      </header>
      <UnassignedNotice client={client} />
      {filter && (
        <p className="text-sm">
          The coders in group <span className="font-mono">{filter.group}</span> of{" "}
          <span className="font-mono">{filter.set}</span> ({shown.length}) ·{" "}
          <button type="button" onClick={onClearFilter} className="text-primary hover:underline">
            Show all coders
          </button>
        </p>
      )}
      {codersQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading coders…</p>
      ) : all.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {team
            ? "No coders yet. Add coders by email address: they sign in with it."
            : "No coders yet. Coders appear here when they open the study's link."}
        </p>
      ) : (
        <SortedCoders client={client} coders={shown} extras={extras} onOpen={setOpen} />
      )}
      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "give" && (
        <HandOverDialog client={client} coder={open.coder} coders={signedInCoders(all)} onClose={close} />
      )}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "sessions" && <CoderSessionsDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "block" && <BlockCodersDialog client={client} coders={open.coders} onClose={close} />}
      {open?.dialog === "maxUnits" && <MaxUnitsDialog client={client} coders={open.coders} onClose={close} />}
      <DeleteCoders client={client} coders={open?.dialog === "delete" ? open.coders : null} onClose={close} />
    </section>
  );
}

/**
 * The coders as a sortable table (docs/client.md, "Lists"): each row's
 * menu, and the selected coders' actions in the bar above it.
 */
function SortedCoders({
  client,
  coders,
  extras,
  onOpen,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  extras?: CoderExtras;
  onOpen: (open: Open) => void;
}) {
  const [sort, setSort] = useState<CoderSort>(DEFAULT_CODER_SORT);
  const { counts } = useHandOver(client);
  const { change } = useCoderMutations(client);
  const sorted = useMemo(() => sortCoders(coders, sort, extras?.sortValues), [coders, sort, extras?.sortValues]);
  const ids = useMemo(() => sorted.map((c) => c.coder), [sorted]);
  const selection = useSelection(ids);
  const on = {
    onOne: (dialog: OneCoderDialog, coder: CoderResponse) => onOpen({ dialog, coder }),
    onMany: (dialog: CodersDialog, chosen: CoderResponse[]) => onOpen({ dialog, coders: chosen }),
    onUnblock: (chosen: CoderResponse[]) => change.mutate({ coders: chosen.map((c) => c.coder), blocked: false }),
  };
  const more = (chosen: CoderResponse[]) => extras?.actions?.(chosen, on.onMany) ?? [];
  const selected = sorted.filter((c) => selection.isSelected(c.coder));
  return (
    <>
      {extras?.above?.(selected)}
      <SelectionBar
        count={selected.length}
        actions={selectedActions(selected, on, more(selected))}
        onClear={selection.clear}
      />
      <CodersTable
        coders={sorted}
        columns={coderColumns(coders, extras?.columns)}
        sort={sort}
        onSort={setSort}
        selection={selection}
        actions={(coder) => coderActions(coder, counts(coder.coder).units, on, more([coder]))}
        cells={extras?.cells}
      />
      {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
    </>
  );
}

/** Deleting coders for good, after confirming. */
function DeleteCoders({
  client,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coders: CoderResponse[] | null;
  onClose: () => void;
}) {
  const { remove } = useCoderDeletionMutations(client);
  const ids = coders?.map((c) => c.coder) ?? [];
  const select = { coders: ids };
  return (
    <ConfirmDeleteDialog
      target={coders ? deletionTarget(select, ids, coderNames(coders)) : null}
      busy={remove.isPending}
      error={remove.error instanceof Error ? remove.error.message : null}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      onConfirm={(kept) => remove.mutate({ ...select, ...kept }, { onSuccess: onClose })}
    />
  );
}
