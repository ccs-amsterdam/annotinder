import { useMemo, useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { coderLabel, type Assignment, type CoderResponse, type DistributeWay } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDistributionQuery } from "../../../admin/queries";
import { distributed, withChange, type AssignData } from "../../../admin/teamUnits";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CodersSection, type CoderExtras } from "./CodersSection";
import { UncodedCell } from "./UncodedCell";
import { useAssignData, useDefaultMax, usePreview, type AssignDraft } from "./useAssignDraft";

/**
 * A team's coders list (docs/client.md §7, "Coders"): with "I assign
 * them", each coder's uncoded units with − and + (a draft until Save) and
 * "Distribute units"; with units divided automatically, each coder's most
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
      above: (selected) => <AssignBar data={data} preview={preview} draft={draft} selected={selected} />,
    };
  }, [data, preview, draft]);
  return <CodersSection client={client} extras={extras} />;
}

/** Above the coders: "Distribute units over the selected coders", and while there are changes, Save and Revert. */
function AssignBar({
  data,
  preview,
  draft,
  selected,
}: {
  data: AssignData;
  preview: Assignment;
  draft: AssignDraft;
  selected: CoderResponse[];
}) {
  const coders = selected.length > 0 ? selected.map((c) => c.coder) : data.coders;
  const distribute = (way: DistributeWay) => draft.setChanges(distributed(data, draft.changes, coders, way));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <DistributeButton
        count={selected.length > 0 ? `${selected.length}` : "all"}
        disabled={!coders.some((c) => preview.canAdd(c))}
        onDistribute={distribute}
      />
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
    </div>
  );
}

const WAYS: { way: DistributeWay; label: string; text: string }[] = [
  { way: "evenly", label: "Divide evenly", text: "Each coder gets as many new units as the others." },
  {
    way: "fewest",
    label: "Fewest uncoded first",
    text: "Units go first to the coders with the fewest uncoded units left.",
  },
];

/** "Distribute units over the selected coders (n)": every unit that can still take a coder, the way chosen in its popover. */
function DistributeButton({
  count,
  disabled,
  onDistribute,
}: {
  count: string;
  disabled: boolean;
  onDistribute: (way: DistributeWay) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="xs" variant="outline" disabled={disabled}>
          Distribute units over the selected coders ({count})
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="How to distribute units" className="flex w-72 flex-col gap-1 text-sm">
        {WAYS.map(({ way, label, text }) => (
          <button
            key={way}
            type="button"
            className="flex flex-col items-start rounded-md p-2 text-left hover:bg-muted"
            onClick={() => {
              onDistribute(way);
              setOpen(false);
            }}
          >
            <span className="font-medium">{label}</span>
            <span className="text-xs text-muted-foreground">{text}</span>
          </button>
        ))}
        <p className="px-2 pt-1 text-xs text-muted-foreground">
          Each unit keeps to the coders per unit. The changes are a draft until you save them.
        </p>
      </PopoverContent>
    </Popover>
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
