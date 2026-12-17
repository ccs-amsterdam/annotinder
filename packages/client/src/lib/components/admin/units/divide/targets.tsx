import { useState, type ReactNode } from "react";
import {
  CODER_SET,
  PART_SET,
  ownCodersPerUnit,
  type DistributeWay,
  type SetGroupResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { useCodersQuery, useDistributionQuery } from "../../../../admin/queries";
import { signedInCoders } from "../../../../admin/studyKind";
import { groupSetNames } from "../../../../admin/setKinds";
import { NEW_GROUP_SET, groupSetNameProblem, nameTwice, setNames, typedNames } from "../../../../admin/divideUnits";
import { GroupSetChoice } from "./GroupSetChoice";
import { SetNamesFields } from "./SetNamesFields";

/** What the dialog divides the units over: a column's sets (or coders), its own fields, and what is wrong. */
export interface DivideInto {
  column: string;
  sets: string[];
  perUnit?: number;
  way?: DistributeWay;
  problem: string | null;
  fields: ReactNode;
}

const columnOf = (groups: readonly SetGroupResponse[], name: string) => groups.find((g) => g.name === name);

/**
 * The sets' names: typed, or (dividing units without a value in a column
 * that exists) its values, or numbered. `fixed`: not by their number.
 */
function namesOf(target: "parts" | "groups", count: number, text: string, keep: SetGroupResponse | undefined) {
  const typed = typedNames(text).length > 0;
  if (!typed && keep && keep.sets.length > 0) return { names: keep.sets.map((s) => s.name), fixed: true };
  return { names: setNames(target, count, text), fixed: typed };
}

/** "Split into parts": the part set's values, by number or name. */
export function useParts(groups: readonly SetGroupResponse[], keepValues: boolean): DivideInto {
  const [count, setCount] = useState(2);
  const [text, setText] = useState("");
  const existing = columnOf(groups, PART_SET);
  const { names: sets, fixed } = namesOf("parts", count, text, keepValues ? existing : undefined);
  const twice = nameTwice(sets);
  return {
    column: PART_SET,
    sets,
    problem: twice ? `${twice} is listed twice` : null,
    fields: (
      <SetNamesFields
        what="parts"
        count={sets.length}
        countFixed={fixed}
        onCountChange={setCount}
        namesText={text}
        onNamesTextChange={setText}
        placeholder={"pre\npost"}
      />
    ),
  };
}

/** "Make groups": a crowd's group set (one there is, or a new one), its groups, and groups per unit. */
export function useGroups(groups: readonly SetGroupResponse[], keepValues: boolean, first?: string): DivideInto {
  const groupSets = groupSetNames(groups);
  const [chosen, setChosen] = useState(first ?? groupSets[0] ?? NEW_GROUP_SET);
  const [newName, setNewName] = useState(groupSets.length > 0 ? "" : "group");
  const [count, setCount] = useState(2);
  const [text, setText] = useState("");
  const [perUnit, setPerUnit] = useState(1);
  const column = chosen === NEW_GROUP_SET ? newName.trim() : chosen;
  const { names: sets, fixed } = namesOf("groups", count, text, keepValues ? columnOf(groups, column) : undefined);
  const twice = nameTwice(sets);
  const nameProblem = chosen === NEW_GROUP_SET ? groupSetNameProblem(column, groupSets) : null;
  return {
    column,
    sets,
    perUnit,
    problem: nameProblem ?? (twice ? `${twice} is listed twice` : null),
    fields: (
      <>
        <GroupSetChoice
          groupSets={groupSets}
          chosen={chosen}
          onChosenChange={setChosen}
          newName={newName}
          onNewNameChange={setNewName}
        />
        <SetNamesFields
          what="groups"
          count={sets.length}
          countFixed={fixed}
          onCountChange={setCount}
          namesText={text}
          onNamesTextChange={setText}
          placeholder={"positive\nnegative"}
          perUnit={perUnit}
          onPerUnitChange={setPerUnit}
        />
      </>
    ),
  };
}

const WAYS: { way: DistributeWay; label: string; text: string }[] = [
  { way: "evenly", label: "Divide evenly", text: "Each coder gets as many new units as the others." },
  { way: "fewest", label: "Fewest uncoded first", text: "Units go first to the coders with the fewest uncoded units." },
];

/**
 * "Distribute units over coders": a team's coders who sign in (or those
 * given), the way, never past the setup's max coders per unit. Only while the draft
 * says the researchers assign the units.
 */
export function useCoders(client: ResearcherApi, given?: readonly string[]): DivideInto {
  const [way, setWay] = useState<DistributeWay>("evenly");
  const all = signedInCoders(useCodersQuery(client).data?.coders ?? []).map((c) => c.coder);
  const draft = useDistributionQuery(client).data?.draft;
  const coders = given && given.length > 0 ? [...given] : all;
  const perUnit = draft ? ownCodersPerUnit(draft) : 1;
  const problem =
    draft && draft.mode !== "own"
      ? "Units are divided automatically: choose “I assign them” on the Coders page first."
      : coders.length === 0
        ? "Add coders on the Coders page first."
        : null;
  return {
    column: CODER_SET,
    sets: coders,
    way,
    problem,
    fields: (
      <fieldset className="flex flex-col gap-1 text-xs">
        <legend className="mb-1 font-semibold">
          Over {given && given.length > 0 ? "the selected" : "all"} {coders.length} coder
          {coders.length === 1 ? "" : "s"}, up to {perUnit} coders per unit (setup)
        </legend>
        {WAYS.map((w) => (
          <label key={w.way} className="flex items-start gap-2">
            <input
              type="radio"
              name="distribute-way"
              className="mt-0.5"
              checked={way === w.way}
              onChange={() => setWay(w.way)}
            />
            <span>
              {w.label}
              <span className="block text-muted-foreground">{w.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
    ),
  };
}
