import { useState } from "react";
import { MAX_OWN_CODERS_PER_UNIT, ownCodersPerUnit, TEST_SET_TYPES, type AssignRow } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDistributionMutation, useDistributionQuery } from "../../../admin/queries";
import { TestSetDialog } from "../units/TestSetDialog";
import { TEST_LABELS } from "../../../admin/setKinds";
import type { AssignData } from "../../../admin/teamUnits";
import { testUnitCounts } from "../../../admin/testUnits";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAssignData, usePreview, type AssignDraft } from "./useAssignDraft";

/**
 * "I assign them", at the top of a team's Coders page (docs/client.md §7,
 * "Coders"): the units per number of coders (with the page's changes), the
 * coders per unit, and the test units. The coders list below changes who
 * has which units. Without units, it says to upload them.
 */
export function AssignPanel({
  client,
  draft,
  onOpenUnits,
}: {
  client: ResearcherApi;
  draft: AssignDraft;
  onOpenUnits: () => void;
}) {
  const data = useAssignData(client);
  const preview = usePreview(data, draft.changes);
  if (!data || !preview) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data.unitIds.length === 0)
    return (
      <p data-guide="assign-units" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        To assign units to coders, the study needs units first.{" "}
        <button type="button" className="text-primary underline" onClick={onOpenUnits}>
          Upload units on the Units page
        </button>
      </p>
    );
  return (
    <section
      aria-label="Assigned units"
      data-guide="assign-units"
      className="flex flex-col gap-3 rounded-lg border border-border p-4 text-sm"
    >
      <UnitsTable rows={preview.rows()} changed={draft.dirty} />
      <CodersPerUnit client={client} />
      <TestUnitsLine client={client} data={data} />
    </section>
  );
}

/** One row per number of coders a unit has: how many units are unassigned, assigned and done. */
function UnitsTable({ rows, changed }: { rows: AssignRow[]; changed: boolean }) {
  return (
    <table className="w-full max-w-md text-sm tabular-nums">
      <caption className="pb-1 text-left text-xs text-muted-foreground">
        Units by their number of coders{changed ? ", with your changes" : ""}
      </caption>
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="p-1 text-left font-medium">
            Coders
          </th>
          <th scope="col" className="p-1 text-right font-medium">
            Unassigned
          </th>
          <th scope="col" className="p-1 text-right font-medium">
            Assigned
          </th>
          <th scope="col" className="p-1 text-right font-medium">
            Done
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.coders} className="border-b last:border-0">
            <th scope="row" className="p-1 text-left font-normal">
              {row.coders}
            </th>
            <td className="p-1 text-right">{row.coders === 0 ? row.unassigned : "–"}</td>
            <td className="p-1 text-right">{row.coders === 0 ? "–" : row.assigned}</td>
            <td className="p-1 text-right">{row.coders === 0 ? "–" : row.done}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The coders per unit: the most coders the page assigns a unit to, saved into the draft distribution. */
function CodersPerUnit({ client }: { client: ResearcherApi }) {
  const draft = useDistributionQuery(client).data?.draft;
  const saved = draft ? ownCodersPerUnit(draft) : 1;
  const save = useDistributionMutation(client);
  const [text, setText] = useState<string | null>(null);
  const value = text ?? String(saved);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= MAX_OWN_CODERS_PER_UNIT;
  const submit = () =>
    valid && save.mutate({ distribution: { mode: "own", codersPerUnit: n } }, { onSuccess: () => setText(null) });
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex items-center gap-2 font-medium">
        Coders per unit
        <Input
          type="number"
          min={1}
          max={MAX_OWN_CODERS_PER_UNIT}
          className="h-8 w-20"
          value={value}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <HelpButton label="Help: coders per unit">
        The most coders you assign a unit to. 1: no overlap between coders. Adding units to a coder, and distributing
        them, keeps to it.
      </HelpButton>
      {value !== String(saved) && (
        <Button type="submit" size="xs" disabled={!valid || save.isPending}>
          Save
        </Button>
      )}
      {save.isError && <span className="text-xs text-destructive">{save.error.message}</span>}
    </form>
  );
}

/**
 * The test units per kind: every coder gets them, besides their own units.
 * "Assign test units" (none yet) or "Reassign test units" opens the dialog
 * that makes them; a unit's kind also changes in its menu on the Units page.
 */
function TestUnitsLine({ client, data }: { client: ResearcherApi; data: AssignData }) {
  const [open, setOpen] = useState(false);
  const counts = testUnitCounts(data.groups);
  const kinds = TEST_SET_TYPES.filter((t) => counts[t] > 0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-xs text-muted-foreground">
        Test units:{" "}
        {kinds.length === 0 ? "none" : kinds.map((t) => `${TEST_LABELS[t].toLowerCase()} ${counts[t]}`).join(", ")}.
        Every coder gets them, besides their own units.
      </p>
      <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
        {kinds.length === 0 ? "Assign test units" : "Reassign test units"}
      </Button>
      <HelpButton topic="special-units" label="Help: test units">
        Test units are for all coders, not the coders per unit. A unit that stops being a test unit keeps the coders who
        coded it, also past the coders per unit.
      </HelpButton>
      {open && <TestSetDialog client={client} groups={[...data.groups]} onDone={() => setOpen(false)} />}
    </div>
  );
}
