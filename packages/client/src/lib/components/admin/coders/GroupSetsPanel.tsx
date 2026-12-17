import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { GroupBalance, SetGroupResponse, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useCodersQuery,
  useDeleteSetGroupMutation,
  useStudyQuery,
  useUpdateStudyMutation,
} from "../../../admin/queries";
import { useConfirm } from "../../../hooks/useConfirm";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { selectClass } from "@/components/ui/select-class";
import { chipClass } from "@/components/ui/chip-class";
import { MANY_SETS } from "../units/SetsBar";
import { AssignGroupsDialog } from "./AssignGroupsDialog";

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** A group whose coders the coders table shows. */
export interface GroupFilter {
  set: string;
  group: string;
}

/**
 * A crowd's group sets on the Coders page: each with its groups, how many
 * units and coders each has (as the Units page shows them; a dropdown when
 * there are many). Clicking a group filters the coders table; a group set
 * can be deleted (the server refuses while the design reads it). Below, the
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
  const remove = useDeleteGroupSet(client, filter, onFilter);
  const codersIn = (set: string, group: string) => coders.filter((c) => c.groups[set] === group).length;
  /** A group's units and coders, in words. */
  const label = (set: string, group: SetGroupResponse["sets"][number]) =>
    `${group.name}: ${count(group.unitIds.length, "unit")}, ${count(codersIn(set, group.name), "coder")}`;
  return (
    <div className="flex flex-col gap-2">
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
                    className={chipClass(active)}
                    title={label(g.name, s)}
                    onClick={() => onFilter(active ? null : { set: g.name, group: s.name })}
                  >
                    <span className="font-mono">{s.name}</span>{" "}
                    <span className="text-muted-foreground">
                      {s.unitIds.length} · {count(codersIn(g.name, s.name), "coder")}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            title={`Delete group set ${g.name}`}
            aria-label={`Delete group set ${g.name}`}
            disabled={remove.isPending}
            onClick={() => void remove.ask(g)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      {remove.error && <p className="text-xs text-destructive">{remove.error}</p>}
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

/**
 * Deleting a group set and its groups, after asking: a draft change,
 * which deploying applies. A filter on it goes.
 */
function useDeleteGroupSet(
  client: ResearcherApi,
  filter: GroupFilter | null,
  onFilter: (filter: GroupFilter | null) => void,
) {
  const mutation = useDeleteSetGroupMutation(client);
  const confirm = useConfirm();
  const ask = async (set: SetGroupResponse) => {
    const yes = await confirm({
      title: `Delete group set ${set.name}?`,
      text: `Its ${count(set.sets.length, "group")} go; the units stay. Deploying applies it.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!yes) return;
    mutation.mutate(set.name, { onSuccess: () => filter?.set === set.name && onFilter(null) });
  };
  return { ask, isPending: mutation.isPending, error: mutation.isError ? mutation.error.message : null };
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
