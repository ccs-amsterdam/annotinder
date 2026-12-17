import { CODER_SET, TEST_SET, type SetGroupResponse, type TestSetType } from "@annotinder/contracts";
import type { DivideTarget } from "../../../admin/divideUnits";
import type { ReactNode } from "react";
import { selectClass } from "@/components/ui/select-class";
import { chipClass } from "@/components/ui/chip-class";
import { Sparkles, Trash2, Users } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeleteSetGroupMutation } from "../../../admin/queries";
import { useConfirm } from "../../../hooks/useConfirm";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { columnInfo, setColumnLabel, TEST_SET_INFO } from "../../../admin/setKinds";
import { HelpButton } from "../../../help/HelpButton";
import { CreateSetMenu } from "./CreateSetMenu";

/** A set (value) of a set column being shown. */
export interface ShownSet {
  group: string;
  set: string;
}

/** A column with more sets than this shows them in a dropdown. */
export const MANY_SETS = 12;

const isTestSetType = (group: string, set: string): set is TestSetType => group === TEST_SET && set in TEST_SET_INFO;

/**
 * The set columns (with a role, and group sets) with their values as chips
 * (a dropdown when there are many): pick one to see its units; create or
 * delete a column.
 */
export function SetsBar({
  client,
  groups,
  allCount,
  removedCount,
  showingRemoved,
  onShowRemoved,
  current,
  setLabel,
  crowd,
  onSelect,
  onDivide,
  onTestSet,
  onFromColumn,
  onOpenCoders,
  children,
}: {
  client: ResearcherApi;
  groups: SetGroupResponse[];
  allCount: number;
  /** How many units are removed; `showingRemoved`: they are shown (`onShowRemoved`). */
  removedCount: number;
  showingRemoved: boolean;
  onShowRemoved: () => void;
  current: ShownSet | null;
  /** How a set is shown (a coder set's coders by name). */
  setLabel: (group: string, set: string) => string;
  /** A crowd's study (groups, no coder set). */
  crowd: boolean;
  onSelect: (set: ShownSet | null) => void;
  /** Opens the dialog that divides units over coders, groups or parts. */
  onDivide: (target: DivideTarget) => void;
  onTestSet: () => void;
  /** Makes sets from a column of the units. */
  onFromColumn: () => void;
  /** Opens the Coders page (the coders, their units and progress). */
  onOpenCoders: () => void;
  /** Next to "All units": the filter. */
  children?: ReactNode;
}) {
  const deleteGroup = useDeleteSetGroupMutation(client);
  const confirm = useConfirm();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chipClass(current === null && !showingRemoved)} onClick={() => onSelect(null)}>
          All units <span className="text-muted-foreground">{allCount}</span>
        </button>
        {(removedCount > 0 || showingRemoved) && (
          <button type="button" className={chipClass(showingRemoved)} onClick={onShowRemoved}>
            Removed <span className="text-muted-foreground">{removedCount}</span>
          </button>
        )}
        {children}
        <div className="ml-auto flex gap-1.5">
          <CreateSetMenu
            disabled={allCount === 0}
            crowd={crowd}
            onDivide={onDivide}
            onTestSet={onTestSet}
            onFromColumn={onFromColumn}
          />
          <HelpButton topic="sets" label="Help: sets" />
        </div>
      </div>
      {groups.map((g) => (
        <div key={g.name} className="flex items-center gap-1.5">
          <span className="w-28 truncate text-xs font-semibold" title={`${g.name}: ${columnInfo(g.name)}`}>
            {setColumnLabel(g.name)}
          </span>
          {g.name === CODER_SET && (
            <Button size="sm" variant="outline" className="h-7 shrink-0 gap-1 text-xs" onClick={onOpenCoders}>
              <Users className="h-3.5 w-3.5" /> Coders
            </Button>
          )}
          {g.sets.length > MANY_SETS ? (
            <select
              aria-label={`Sets of ${g.name}`}
              className={`${selectClass} min-w-0 flex-1 font-mono`}
              value={current?.group === g.name ? current.set : ""}
              onChange={(e) => onSelect(e.target.value ? { group: g.name, set: e.target.value } : null)}
            >
              <option value="">{g.sets.length} sets: choose one…</option>
              {g.sets.map((set) => (
                <option key={set.name} value={set.name}>
                  {setLabel(g.name, set.name)} ({set.unitIds.length})
                </option>
              ))}
            </select>
          ) : (
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">
              {g.sets.map((set) => (
                <button
                  key={set.name}
                  type="button"
                  title={isTestSetType(g.name, set.name) ? TEST_SET_INFO[set.name] : undefined}
                  className={cn(
                    chipClass(current?.group === g.name && current.set === set.name),
                    g.name === TEST_SET && "border-dashed italic",
                  )}
                  onClick={() => onSelect({ group: g.name, set: set.name })}
                >
                  {g.name === TEST_SET && <Sparkles className="mr-0.5 inline h-3 w-3 text-ember" aria-hidden="true" />}
                  <span className="font-mono">{setLabel(g.name, set.name)}</span>{" "}
                  <span className="text-muted-foreground">{set.unitIds.length}</span>
                </button>
              ))}
            </div>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            title={`Delete ${g.name} (its units stay)`}
            aria-label={`Delete column ${g.name}`}
            disabled={deleteGroup.isPending}
            onClick={async () => {
              const yes = await confirm({
                title: `Delete the ${setColumnLabel(g.name).toLowerCase()} (${g.name})?`,
                text: "Its units stay.",
                confirmLabel: "Delete",
                destructive: true,
              });
              if (!yes) return;
              deleteGroup.mutate(g.name, { onSuccess: () => current?.group === g.name && onSelect(null) });
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      {current && (
        <p className="text-xs text-muted-foreground">
          Showing the units with {setLabel(current.group, current.set)} in {current.group}, in their order.
        </p>
      )}
      {deleteGroup.isError && <p className="text-sm text-destructive">{deleteGroup.error.message}</p>}
    </div>
  );
}
