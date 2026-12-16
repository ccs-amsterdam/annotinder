import { fieldNameProblem, numberedGroups, type DivideWhich, type UnitFilter } from "@annotinder/contracts";

// The Units page's one dialog for dividing units (contracts
// divideUnits.ts): over coders (a team's coder set), groups (a crowd's
// group set) or parts (the part set).

export type DivideTarget = "coders" | "groups" | "parts";

export const DIVIDE_TITLES: Record<DivideTarget, string> = {
  coders: "Distribute units over coders",
  groups: "Make groups",
  parts: "Split into parts",
};

/** Which units: all, the selected ones, the filter's, or (a column that exists) those without a value in it. */
export type WhichChoice = "all" | "selection" | "filter" | "empty";

/** The names typed for the sets: one per line (or separated by a comma, `;` or `#`, which a name can't hold). */
export function typedNames(text: string): string[] {
  return text
    .split(/[\n,;#]+/)
    .map((n) => n.trim())
    .filter(Boolean);
}

/** The sets' names: those typed, else numbered (`part1`.., or a crowd's `g1`..). */
export function setNames(target: DivideTarget, count: number, text: string): string[] {
  const typed = typedNames(text);
  if (typed.length > 0) return typed;
  if (target === "groups") return numberedGroups(count);
  return Array.from({ length: Math.max(1, Math.floor(count)) }, (_, i) => `part${i + 1}`);
}

/** A name given twice, if any. */
export const nameTwice = (names: readonly string[]) => names.find((n, i) => names.indexOf(n) !== i);

/** The units the request divides. */
export function whichUnits(
  choice: WhichChoice,
  { selected, filter, empty }: { selected: readonly number[]; filter: UnitFilter; empty: readonly number[] },
): DivideWhich {
  if (choice === "selection") return { from: "ids", ids: [...selected] };
  if (choice === "empty") return { from: "ids", ids: [...empty] };
  if (choice === "filter") return { from: "filter", filter };
  return { from: "all" };
}

/** The choice of a new group set (its name typed). */
export const NEW_GROUP_SET = "";

/** Why a new group set can't have this name, or null. */
export function groupSetNameProblem(name: string, taken: readonly string[]): string | null {
  if (name === "") return "Name the group set";
  if (taken.includes(name)) return `There is a ${name} already: choose it above`;
  const problem = fieldNameProblem(name);
  return problem && `The group set's name: ${problem}`;
}
