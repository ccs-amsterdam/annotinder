import { useState } from "react";
import type { GroupBalance, SetGroupResponse, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { selectClass } from "@/components/ui/select-class";
import { cn } from "cn";
import { MANY_SETS } from "../units/SetsBar";
import { AssignGroupsDialog } from "./AssignGroupsDialog";

/** A group whose coders the coders table shows. */
export interface GroupFilter {
  set: string;
  group: string;
}

/**
 * A crowd's group sets on the Coders page: each with its groups, how many
 * units and coders each has (as the Units page shows them; a dropdown when
 * there are many). Clicking a group filters the coders table. Below, the
 * (Re)assign groups dialog and, with several group sets, how coders are
 * balanced over them.
 */
export function GroupSetsPanel({
  client,
  groupSets,
  filter,
  onFilter,
  onOpenUnits,
}: {
  client: ResearcherApi;
  groupSets: SetGroupResponse[];
  filter: GroupFilter | null;
  onFilter: (filter: GroupFilter | null) => void;
  onOpenUnits: () => void;
}) {
  const coders = useCodersQuery(client).data?.coders ?? [];
  const study = useStudyQuery(client).data;
  const [assigning, setAssigning] = useState(false);
  const codersIn = (set: string, group: string) => coders.filter((c) => c.groups[set] === group).length;
  const chip = (active: boolean) =>
    cn(
      "shrink-0 rounded-full border px-2.5 py-1 text-xs whitespace-nowrap transition-colors",
      active ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border hover:border-primary/50",
    );
  /** A group's units and coders, in words. */
  const label = (set: string, group: SetGroupResponse["sets"][number]) =>
    `${group.name}: ${group.unitIds.length} unit${group.unitIds.length === 1 ? "" : "s"}, ${codersIn(set, group.name)} coders`;
  return (
    <div className="flex flex-col gap-2 pl-6">
      {groupSets.length === 0 && (
        <p className="text-xs text-muted-foreground">No groups yet: assign them to the units.</p>
      )}
      {groupSets.map((g) => (
        <div key={g.name} className="flex items-center gap-1.5">
          <span className="w-28 truncate font-mono text-xs font-semibold" title={`Group set ${g.name}`}>
            {g.name}
          </span>
          {g.sets.length > MANY_SETS ? (
            <select
              aria-label={`Groups of ${g.name}`}
              className={`${selectClass} min-w-0 flex-1 font-mono`}
              value={filter?.set === g.name ? filter.group : ""}
              onChange={(e) => onFilter(e.target.value ? { set: g.name, group: e.target.value } : null)}
            >
              <option value="">{g.sets.length} groups: show the coders of one…</option>
              {g.sets.map((s) => (
                <option key={s.name} value={s.name}>
                  {label(g.name, s)}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">
              {g.sets.map((s) => {
                const active = filter?.set === g.name && filter.group === s.name;
                return (
                  <button
                    key={s.name}
                    type="button"
                    className={chip(active)}
                    title={label(g.name, s)}
                    onClick={() => onFilter(active ? null : { set: g.name, group: s.name })}
                  >
                    <span className="font-mono">{s.name}</span>{" "}
                    <span className="text-muted-foreground">
                      {s.unitIds.length} · {codersIn(g.name, s.name)} coders
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => setAssigning(true)}>
          {groupSets.length > 0 ? "Reassign groups…" : "Assign groups…"}
        </Button>
        <HelpButton label="About groups">
          A coder gets a group in each group set at their first unit block, so coders screened out before it never take
          a place: the group with the fewest places taken first. A place counts while the coder is active or finished;
          their time to finish running out frees it. Their units are those of their group in every group set where the
          unit has a value; a unit without a value is for every group. In the design a coder&apos;s group is{" "}
          <span className="font-mono">$coder.groups.&lt;group set&gt;</span>.
        </HelpButton>
      </div>
      {groupSets.length > 1 && study && <BalanceChoice key={study.groupBalance} client={client} study={study} />}
      {assigning && (
        <AssignGroupsDialog
          client={client}
          groupSets={groupSets}
          onOpenUnits={onOpenUnits}
          onClose={() => setAssigning(false)}
        />
      )}
    </div>
  );
}

/** With several group sets: whether coders are balanced over each group set, or over the combinations of groups. */
function BalanceChoice({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  return (
    <label className="flex flex-wrap items-center gap-2 text-xs">
      Balance coders over
      <select
        aria-label="Balance coders over"
        className={selectClass}
        value={study.groupBalance}
        disabled={update.isPending}
        onChange={(e) =>
          update.mutate({ id: study.id, body: { name: study.name, groupBalance: e.target.value as GroupBalance } })
        }
      >
        <option value="each">each group set</option>
        <option value="combinations">the combinations of groups</option>
      </select>
      {update.isError && <span className="text-destructive">{update.error.message}</span>}
    </label>
  );
}
