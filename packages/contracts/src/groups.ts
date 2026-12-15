import { z } from "zod";
import { SetNameSchema, splitIntoSets, type UnitSet } from "./sets.js";

// Group sets (docs/architecture.md §6.1): a crowd's units can have several,
// each a unit column of type `group` with a name of its own (`framing`,
// `topic`); its values are the groups, a unit's cell names its groups
// (`a`, `a;b`, `a#3` with a position). A unit without a value in a group
// set is for every group of it. A coder gets a group in each group set at
// their first unit block, and their units are those that match their group
// in every group set where the unit has a value. The design reads a coder's
// group as `$coder.groups.<set>` (references.ts); random groups are a
// design variable and never select units.

/**
 * How coders are spread over the groups with several group sets: the
 * group of each set with the fewest places taken (`each`), or the
 * combination of groups with the fewest (`combinations`).
 */
export const GroupBalanceSchema = z.enum(["each", "combinations"]);
export type GroupBalance = z.infer<typeof GroupBalanceSchema>;

/** The session value a coder's group in a group set is kept under: `groups.<set>`. */
export const groupValueName = (set: string) => `groups.${set}`;

const GROUP_PREFIX = "groups.";

/** A coder's groups by group set, from their session values (`groupValueName`). */
export function coderGroups(session: Readonly<Record<string, string>>): Record<string, string> {
  const groups: Record<string, string> = {};
  for (const [name, value] of Object.entries(session))
    if (name.startsWith(GROUP_PREFIX)) groups[name.slice(GROUP_PREFIX.length)] = value;
  return groups;
}

/** The names `count` groups get when only their number is given: `g1` .. `gN`. */
export const numberedGroups = (count: number): string[] =>
  Array.from({ length: Math.max(1, Math.floor(count)) }, (_, i) => `g${i + 1}`);

/** Group names as written in a list (commas or new lines between them): each once, valid as a set's name. */
export function parseGroupNames(text: string): { names: string[] } | { error: string } {
  const names = [
    ...new Set(
      text
        .split(/[,\n]/)
        .map((n) => n.trim())
        .filter((n) => n !== ""),
    ),
  ];
  const bad = names.find((n) => !SetNameSchema.safeParse(n).success);
  if (bad !== undefined) return { error: `"${bad}": a group's name has no ; or #` };
  return names.length > 0 ? { names } : { error: "Name at least one group" };
}

/**
 * The units divided into groups at random (seeded): every unit in
 * `perUnit` groups (default 1), the groups about equal in size.
 */
export function divideIntoGroups(
  unitIds: number[],
  options: { names: readonly string[]; perUnit?: number; seed?: number },
): UnitSet[] {
  return splitIntoSets(unitIds, {
    sets: options.names.length,
    names: options.names,
    perUnit: options.perUnit,
    seed: options.seed,
  }).map((s) => ({ name: s.name, unitIds: s.units, ordered: false }));
}
