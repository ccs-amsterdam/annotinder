import { PART_SET, type DesignIssue, type SetGroupResponse, type LoopUnits } from "@annotinder/contracts";
import { cn } from "cn";
import { InfoTip } from "@/components/ui/info-tip";
import { IssueList } from "../IssueList";
import { shareSummary, type LoopUnitsContext } from "../../../design/assignment";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { MakeSetColumnButton } from "../units/SplitIntoSets";
import { labelClass } from "./helpers";
import { selectClass } from "@/components/ui/select-class";

// A unit loop's units (contracts `LoopUnitsSchema`): which of the coder's
// units it shows, one part of the study (`part_set`) or all. Which units a
// coder has is the Coders page's (the study's distribution); the test
// units are SpecialUnits.tsx's.

/** A loop's units: a summary of the coder's units, and the part. */
export function UnitsEditor({
  units: settings,
  groups,
  context,
  issues,
  client,
  onChange,
}: {
  units: LoopUnits;
  context: LoopUnitsContext;
  groups: SetGroupResponse[];
  issues: DesignIssue[];
  /** To make a part set (absent: not offered). */
  client?: ResearcherApi;
  onChange: (units: LoopUnits) => void;
}) {
  const setPart = (part: string | undefined) => {
    const next = { ...settings, part };
    if (part === undefined) delete next.part;
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs">{shareSummary(context, settings.part)}</p>
      <PartEditor groups={groups} part={settings.part} client={client} onChange={setPart} />
      <IssueList issues={issues} />
    </div>
  );
}

/**
 * A loop's part (`units.part`): one value of the units' `part_set`; none,
 * all units. Without a part set, an offer to make one.
 */
function PartEditor({
  groups,
  part,
  client,
  onChange,
}: {
  groups: SetGroupResponse[];
  part: string | undefined;
  client?: ResearcherApi;
  onChange: (part: string | undefined) => void;
}) {
  const parts = groups.find((g) => g.name === PART_SET);
  const known = part === undefined || parts?.sets.some((s) => s.name === part);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={labelClass}>
        <span className="flex items-center gap-1">
          Part
          <InfoTip label="About parts">
            Code only one part of the units in these unit questions: those with this value in the units&apos;{" "}
            <span className="font-mono">part_set</span> (e.g. <span className="font-mono">pre</span> and{" "}
            <span className="font-mono">post</span>, unit questions for each). Test units without a part are in all unit
            questions.
          </InfoTip>
        </span>
        <select
          aria-label="Part"
          className={cn(selectClass, "w-fit font-normal", !known && "border-destructive")}
          value={part ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
        >
          <option value="">All units</option>
          {part !== undefined && !known && <option value={part}>{part} (not in part_set)</option>}
          {(parts?.sets ?? []).map((s) => (
            <option key={s.name} value={s.name}>
              {s.name} ({s.unitIds.length})
            </option>
          ))}
        </select>
      </label>
      {!parts && client && (
        <MakeSetColumnButton client={client} column={PART_SET} groups={groups}>
          Make a part set…
        </MakeSetColumnButton>
      )}
      {!parts && (
        <span className="pb-2 text-[11px] text-muted-foreground">The units have no part set (part_set) yet.</span>
      )}
    </div>
  );
}
