import { useState } from "react";
import {
  TEST_SET,
  divideIntoGroups,
  fieldNameProblem,
  numberedGroups,
  parseGroupNames,
  type SetGroupResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDeleteSetGroupMutation,
  usePutSetGroupMutation,
  useSetGroupsQuery,
  useUnitsQuery,
} from "../../../admin/queries";
import { unitsWithoutValue } from "../../../admin/setKinds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** A new group set's name, or the one chosen. */
const NEW = "";

/**
 * (Re)assign groups: import them with the units (a column of type group
 * set in a CSV, on the Units page), or divide the units into groups at
 * random here: by a list of group names or a number of groups, and how
 * many groups each unit is in. Test units are for every group. Saving
 * replaces the group set's groups; a group set can also be removed.
 */
export function AssignGroupsDialog({
  client,
  groupSets,
  onOpenUnits,
  onClose,
}: {
  client: ResearcherApi;
  groupSets: SetGroupResponse[];
  onOpenUnits: () => void;
  onClose: () => void;
}) {
  const [way, setWay] = useState<"import" | "divide">("divide");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{groupSets.length > 0 ? "Reassign groups" : "Assign groups"}</DialogTitle>
          <DialogDescription>Each group of a group set gets its own units; a coder gets one group.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="How" className="flex flex-col gap-1 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="assign-way" checked={way === "divide"} onChange={() => setWay("divide")} />
            Divide the units into groups at random
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="assign-way" checked={way === "import"} onChange={() => setWay("import")} />
            Import them with the units
          </label>
        </div>
        {way === "import" ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              Upload a CSV on the Units page with a column per group set, of type <i>group set</i>: each unit&apos;s
              groups (<span className="font-mono">a</span> or <span className="font-mono">a;b</span>; empty: for every
              group). A column named like a group set replaces its groups.
            </p>
            <Button
              className="self-start"
              variant="outline"
              onClick={() => {
                onClose();
                onOpenUnits();
              }}
            >
              Open Units
            </Button>
          </div>
        ) : (
          <DivideForm client={client} groupSets={groupSets} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Dividing the units into a group set's groups at random. */
function DivideForm({
  client,
  groupSets,
  onDone,
}: {
  client: ResearcherApi;
  groupSets: SetGroupResponse[];
  onDone: () => void;
}) {
  const units = useUnitsQuery(client).data ?? [];
  const groups = useSetGroupsQuery(client).data ?? [];
  const put = usePutSetGroupMutation(client);
  const remove = useDeleteSetGroupMutation(client);
  const [chosen, setChosen] = useState(groupSets[0]?.name ?? NEW);
  const [newName, setNewName] = useState(groupSets.length > 0 ? "" : "group");
  const [by, setBy] = useState<"names" | "count">("names");
  const [namesText, setNamesText] = useState("");
  const [count, setCount] = useState(2);
  const [perUnit, setPerUnit] = useState(1);
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000));

  const name = chosen === NEW ? newName.trim() : chosen;
  const nameProblem = chosen === NEW ? fieldNameProblem(name) : null;
  const parsed = by === "names" ? parseGroupNames(namesText) : { names: numberedGroups(count) };
  const names = "names" in parsed ? parsed.names : [];
  // Test units are for every group: they get none
  const divided = unitsWithoutValue(
    units.map((u) => u.id),
    groups.filter((g) => g.name === TEST_SET),
    TEST_SET,
  );
  const sets = divideIntoGroups(divided, { names, perUnit, seed });
  const error = nameProblem ? `The group set's name: ${nameProblem}` : "error" in parsed ? parsed.error : null;
  const save = () => put.mutate({ group: name, body: { sets } }, { onSuccess: onDone });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Group set
        <select
          className="h-8 rounded-md border border-input bg-background px-2 font-mono text-xs font-normal"
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
        >
          {groupSets.map((g) => (
            <option key={g.name} value={g.name}>
              {g.name} (replace its groups)
            </option>
          ))}
          <option value={NEW}>A new group set…</option>
        </select>
      </label>
      {chosen === NEW && (
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Its name (as in $coder.groups.name)
          <Input
            className="h-8 w-48 font-mono text-xs font-normal"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </label>
      )}
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2">
          <input type="radio" name="groups-by" checked={by === "names"} onChange={() => setBy("names")} />
          The groups&apos; names
        </label>
        {by === "names" && (
          <textarea
            aria-label="The groups' names"
            className="ml-6 min-h-16 rounded-md border border-input bg-background px-2 py-1 font-mono text-sm"
            placeholder={"positive\nnegative"}
            value={namesText}
            onChange={(e) => setNamesText(e.target.value)}
          />
        )}
        <label className="flex items-center gap-2">
          <input type="radio" name="groups-by" checked={by === "count"} onChange={() => setBy("count")} />A number of
          groups
          {by === "count" && (
            <Input
              type="number"
              min={1}
              aria-label="Number of groups"
              className="h-8 w-20 text-xs"
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
            />
          )}
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs">
        Groups per unit
        <Input
          type="number"
          min={1}
          max={Math.max(1, names.length)}
          aria-label="Groups per unit"
          className="h-8 w-20 text-xs"
          value={perUnit}
          onChange={(e) => setPerUnit(Math.max(1, Number(e.target.value)))}
        />
      </label>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Makes {sets.map((s) => `${s.name} (${s.unitIds.length})`).join(", ")}, at random. Test units are for every
          group.
        </p>
      )}
      {(put.error ?? remove.error) && (
        <p className="text-xs text-destructive">{(put.error ?? remove.error)!.message}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!!error || divided.length === 0 || put.isPending} onClick={save}>
          {chosen === NEW ? "Make the groups" : "Replace the groups"}
        </Button>
        {chosen !== NEW && (
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() => remove.mutate(chosen, { onSuccess: onDone })}
          >
            Remove group set {chosen}
          </Button>
        )}
      </div>
    </div>
  );
}
