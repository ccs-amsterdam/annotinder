import { useMemo, useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { coderLabel, type Assignment, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDistributionQuery } from "../../../admin/queries";
import { withChange, type AssignData } from "../../../admin/teamUnits";
import { Button } from "@/components/ui/button";
import { DivideUnitsDialog } from "../units/divide/DivideUnitsDialog";
import { ImportAssignmentsDialog } from "./ImportAssignmentsDialog";
import { CodersSection, type CoderExtras } from "./CodersSection";
import { UncodedCell } from "./UncodedCell";
import { useAssignData, useDefaultMax, usePreview, type AssignDraft } from "./useAssignDraft";

/**
 * A team's coders list (docs/client.md §7, "Coders"): with "I assign
 * them", each coder's uncoded units with − and + (a draft until Save),
 * "Distribute units" (the Units page's dialog, over the selected coders)
 * and "Import assignments…"; with units divided automatically, each coder's most
 * units and "Set a custom max".
 */
export function TeamCodersSection({ client, draft }: { client: ResearcherApi; draft: AssignDraft }) {
  const mode = useDistributionQuery(client).data?.draft.mode;
  if (mode === "own") return <AssigningCoders client={client} draft={draft} />;
  if (mode === "divided") return <DividedCoders client={client} />;
  return <CodersSection client={client} />;
}

/** "I assign them": the uncoded units per coder, with the page's changes. */
function AssigningCoders({ client, draft }: { client: ResearcherApi; draft: AssignDraft }) {
  const data = useAssignData(client);
  const preview = usePreview(data, draft.changes);
  const extras = useMemo((): CoderExtras | undefined => {
    if (!data || !preview) return undefined;
    const change = (coder: string, by: number) => draft.setChanges(withChange(draft.changes, coder, by));
    return {
      columns: ["uncoded"],
      cells: {
        uncoded: (c) => (
          <UncodedCell
            coder={c.coder}
            label={coderLabel(c)}
            preview={preview}
            change={draft.changes.get(c.coder) ?? 0}
            onChange={(by) => change(c.coder, by)}
          />
        ),
      },
      sortValues: { uncoded: (c) => preview.uncoded(c.coder) },
      above: (selected) => (
        <AssignBar client={client} data={data} preview={preview} draft={draft} selected={selected} />
      ),
    };
  }, [client, data, preview, draft]);
  return <CodersSection client={client} extras={extras} />;
}

/**
 * Above the coders: "Distribute units over the selected coders" (the
 * Units page's dialog; not while the page has unsaved changes), "Import
 * assignments…", and while there are changes, Save and Revert.
 */
function AssignBar({
  client,
  data,
  preview,
  draft,
  selected,
}: {
  client: ResearcherApi;
  data: AssignData;
  preview: Assignment;
  draft: AssignDraft;
  selected: CoderResponse[];
}) {
  const [open, setOpen] = useState<"distribute" | "import" | null>(null);
  const coders = selected.length > 0 ? selected.map((c) => c.coder) : data.coders;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button
        size="xs"
        variant="outline"
        disabled={draft.dirty || !coders.some((c) => preview.canAdd(c))}
        title={draft.dirty ? "Save or revert your changes first" : undefined}
        onClick={() => setOpen("distribute")}
      >
        Distribute units over the selected coders ({selected.length > 0 ? selected.length : "all"})
      </Button>
      <Button size="xs" variant="outline" disabled={draft.dirty} onClick={() => setOpen("import")}>
        Import assignments…
      </Button>
      {draft.dirty && (
        <span role="status" className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">
            Changes for {draft.changes.size} coder{draft.changes.size === 1 ? "" : "s"}, not saved
          </span>
          <Button size="xs" disabled={draft.saving} onClick={() => void draft.save().catch(() => {})}>
            {draft.saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save
          </Button>
          <Button size="xs" variant="ghost" disabled={draft.saving} onClick={draft.revert}>
            Revert
          </Button>
        </span>
      )}
      {draft.error && <span className="text-xs text-destructive">{draft.error.message}</span>}
      {open === "distribute" && (
        <DivideUnitsDialog
          client={client}
          target="coders"
          from={{ coders: selected.map((c) => c.coder) }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "import" && <ImportAssignmentsDialog client={client} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Units divided automatically: each coder's most units (their own, or the default), and "Set a custom max". */
function DividedCoders({ client }: { client: ResearcherApi }) {
  const fallback = useDefaultMax(client);
  const extras = useMemo(
    (): CoderExtras => ({
      columns: ["maxUnits"],
      cells: {
        units: (c) => <span className="tabular-nums">{c.done}</span>,
        maxUnits: (c) =>
          c.maxUnits !== null ? (
            <span className="font-medium tabular-nums">{c.maxUnits}</span>
          ) : (
            <span className="text-muted-foreground tabular-nums" title="The default">
              {fallback ?? "no limit"}
            </span>
          ),
      },
      sortValues: { units: (c) => c.done, maxUnits: (c) => c.maxUnits ?? fallback ?? null },
      actions: (coders, open) => [
        { label: "Set a custom max…", icon: Gauge, onSelect: () => open("maxUnits", coders) },
      ],
    }),
    [fallback],
  );
  return <CodersSection client={client} extras={extras} />;
}
