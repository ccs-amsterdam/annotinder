import { z } from "zod";

// Group sets (docs/architecture.md §6.1): a crowd's units can have several,
// each with a name of its own (`framing`, `topic`); its sets are the
// groups, made from a column of the units (sets.ts `setsFromColumn`) or
// divided (divideUnits.ts). A unit in no group of a group set is for every group
// of it. A coder gets a group in each group set at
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
