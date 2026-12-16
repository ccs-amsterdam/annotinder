import { useState } from "react";
import { fieldNameProblem, isRoleColumn, type SetGroupResponse, type UnitField } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, usePutSetGroupFromColumnMutation } from "../../../admin/queries";
import { setColumnLabel } from "../../../admin/setKinds";
import { firstChoice, setColumnChoices, unknownCodersOf } from "../../../admin/setsFromColumn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/ui/select-class";
import { HelpButton } from "../../../help/HelpButton";
import { AddUnknownCoders } from "./AddUnknownCoders";

/** The choice of a new group set (a crowd's), with its name typed. */
const NEW_GROUP_SET = "";

/**
 * Makes a set column from a unit field: each value of the field becomes a
 * set (`post`; `["pre", "post"]`; `{"pre": 1, "post": 4}` with positions),
 * replacing what the set column had. The field stays as it is. A coder set
 * names coders by email address or id: those the study doesn't have can be
 * added here.
 */
export function SetsFromColumn({
  client,
  fields,
  groups,
  crowd,
  field: firstField,
  onDone,
}: {
  client: ResearcherApi;
  fields: UnitField[];
  groups: SetGroupResponse[];
  /** A crowd's study: it can have group sets. */
  crowd: boolean;
  /** The field chosen first. */
  field?: string;
  onDone: () => void;
}) {
  const make = usePutSetGroupFromColumnMutation(client);
  const coders = useCodersQuery(client).data?.coders ?? [];
  const choices = setColumnChoices(groups, crowd);
  const [field, setField] = useState(firstField ?? fields[0]?.name ?? "");
  const [group, setGroup] = useState(firstChoice(field, choices));
  const [newName, setNewName] = useState(field);
  const chooseField = (name: string) => {
    setField(name);
    setGroup(firstChoice(name, choices));
    setNewName(name);
  };
  const target = group === NEW_GROUP_SET ? newName.trim() : group;
  const nameProblem = group === NEW_GROUP_SET ? newGroupSetProblem(target, choices) : null;
  const existing = groups.find((g) => g.name === target);
  const unknown = unknownCodersOf(make.error);

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <h3 className="flex items-center gap-1.5 font-semibold">
        Make sets from a column <HelpButton topic="sets" label="Help: sets" />
      </h3>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Column"
          className={`${selectClass} font-mono`}
          value={field}
          onChange={(e) => chooseField(e.target.value)}
        >
          {fields.map((f) => (
            <option key={f.name} value={f.name}>
              {f.name}
            </option>
          ))}
        </select>
        into
        <select
          aria-label="Set column"
          className={selectClass}
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          {choices.map((c) => (
            <option key={c} value={c}>
              {setColumnLabel(c)} {isRoleColumn(c) ? `(${c})` : ""}
            </option>
          ))}
          {crowd && <option value={NEW_GROUP_SET}>New group set…</option>}
        </select>
        {group === NEW_GROUP_SET && (
          <Input
            aria-label="Name of the group set"
            className="h-8 w-40 font-mono text-xs"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        )}
      </div>
      <p className="text-muted-foreground">
        Each value of <span className="font-mono">{field}</span> becomes a set: <code>post</code>, or several in JSON:{" "}
        <code>[&quot;pre&quot;, &quot;post&quot;]</code>, or with the unit&apos;s position in each:{" "}
        <code>{'{"pre": 1, "post": 4}'}</code>. The column stays as it is; changing the sets later doesn&apos;t change
        it.
      </p>
      {existing && existing.sets.length > 0 && (
        <p className="text-amber-600 dark:text-amber-400">
          This replaces the {existing.sets.length} sets the {setColumnLabel(target).toLowerCase()} has.
        </p>
      )}
      {nameProblem && <p className="text-destructive">{nameProblem}</p>}
      {unknown.length > 0 ? (
        <AddUnknownCoders client={client} unknown={unknown} existing={coders} />
      ) : (
        make.isError && <p className="text-destructive">{make.error.message}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => make.mutate({ group: target, column: field }, { onSuccess: onDone })}
          disabled={!field || !target || !!nameProblem || make.isPending}
        >
          {make.isPending ? "Making..." : "Make the sets"}
        </Button>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

/** Why a new group set can't have this name, or null. */
function newGroupSetProblem(name: string, taken: readonly string[]): string | null {
  if (name === "") return "Name the group set";
  if (taken.includes(name)) return `There is a ${name} already: choose it above`;
  const problem = fieldNameProblem(name);
  return problem && `The group set's name: ${problem}`;
}
