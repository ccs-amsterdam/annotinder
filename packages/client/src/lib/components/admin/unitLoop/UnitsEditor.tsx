import { PART_SET, type DesignIssue, type SetGroupResponse, type LoopUnits } from "@annotinder/contracts";
import { cn } from "cn";
import { HelpButton } from "../../../help/HelpButton";
import { IssueList } from "../IssueList";
import { shareSummary, type LoopUnitsContext } from "../../../design/assignment";
import { unitKindCounts } from "../../../design/unitKinds";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { MakeSetColumnButton } from "../units/SplitIntoSets";
import { useOpenUnits } from "../designEditor/openUnits";
import { labelClass } from "./helpers";
import { UnitKinds, type ChecksContext } from "./UnitKinds";
import { selectClass } from "@/components/ui/select-class";

// A unit block's units (contracts `LoopUnitsSchema`): which of the coder's
// units it shows, by kind (normal units and the test units of `test_set`,
// UnitKinds.tsx), and one part of the study (`part_set`) or all. Which
// units a coder has is the study's (Settings, how coders get units).

/** A unit block's units: whose they are, the kinds there are, and the part; without units, the way to them. */
export function UnitsEditor({
  units: settings,
  groups,
  context,
  checks,
  issues,
  client,
  onChange,
}: {
  units: LoopUnits;
  context: LoopUnitsContext;
  groups: SetGroupResponse[];
  checks: ChecksContext;
  issues: DesignIssue[];
  /** To make a part set (absent: not offered). */
  client?: ResearcherApi;
  onChange: (units: LoopUnits) => void;
}) {
  if (context.unitCount === 0) return <NoUnits />;
  const setPart = (part: string | undefined) => {
    const next = { ...settings, part };
    if (part === undefined) delete next.part;
    onChange(next);
  };
  const counts = unitKindCounts({ count: context.unitCount ?? 0, groups }, settings.part);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs">{shareSummary(context, settings.part)}</p>
      <UnitKinds units={settings} counts={counts} checks={checks} onChange={onChange} />
      <PartEditor groups={groups} part={settings.part} client={client} onChange={setPart} />
      <IssueList issues={issues} />
    </div>
  );
}

/** The study has no units yet: the block can wait for them (the deploy checks that it has some). */
function NoUnits() {
  const openUnits = useOpenUnits();
  return (
    <p className="text-xs text-muted-foreground">
      No units yet.{" "}
      {openUnits ? (
        <button type="button" className="cursor-pointer text-primary underline" onClick={openUnits}>
          Add them on the Units page
        </button>
      ) : (
        "Add them on the Units page"
      )}
      ; this block shows them once they are there.
    </p>
  );
}

/**
 * A block's part (`units.part`): one value of the units' `part_set`; none,
 * all units. Without a part set it is off, with an offer to make one.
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
          <HelpButton label="About parts">
            Code only one part of the units in this block: those with this value in the units&apos;{" "}
            <span className="font-mono">part_set</span> (e.g. <span className="font-mono">pre</span> and{" "}
            <span className="font-mono">post</span>, a unit block for each). Test units without a part are in every unit
            block.
          </HelpButton>
        </span>
        <select
          aria-label="Part"
          className={cn(selectClass, "w-fit font-normal", !known && "border-destructive")}
          value={part ?? ""}
          disabled={!parts && part === undefined}
          title={!parts && part === undefined ? "The units have no parts (part_set)" : undefined}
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
      {!parts && <span className="pb-2 text-[11px] text-muted-foreground">The units have no parts (part_set).</span>}
    </div>
  );
}
