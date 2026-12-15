import { coderGroups, groupValueName, own, type GroupBalance } from "@annotinder/contracts";
import type { Coder } from "./types.js";
import type { Deployed } from "./deployed.js";
import { leastUsed, takesPlace } from "./experiments.js";
import type { GroupedCoder } from "./store.js";

// A crowd's groups (contracts groups.ts): a coder gets a group in each group
// set at their first unit block, so coders screened out before it never
// take a place. Kept as the session's values (`groups.<set>`), fixed once
// given: they select the coder's units and are `$coder.groups` in the design.

/**
 * Gives the coder a group in each group set they have none in yet, under
 * the study's lock on groups: the group their other sessions have, else
 * balanced over the coders who take a place (active or finished; time to
 * finish running out frees it), by each group set or by the combinations
 * of groups (`groupBalance`).
 */
export async function assignGroups(d: Deployed, coder: Coder): Promise<void> {
  const missing = missingSets(d, coder.session);
  if (missing.length === 0) return;
  const values = await d.store.locked("groups", async (store) => {
    const grouped = await store.groupedCoders();
    const mine = grouped.filter((c) => sameCoder(c.session, coder.session));
    const kept: Record<string, string> = Object.assign({}, ...mine.map((c) => coderGroups(c.session)));
    const open = missing.filter((set) => kept[set] === undefined);
    const others = grouped.filter((c) => !sameCoder(c.session, coder.session) && takesPlace(d, c));
    const drawn = balancedGroups(
      open.map((set) => [set, d.groups.get(set) ?? []]),
      places(others),
      d.spec.groupBalance,
      d.options.random,
    );
    const stored: Record<string, string> = {};
    for (const set of missing) {
      const group = kept[set] ?? drawn[set];
      if (group !== undefined)
        stored[groupValueName(set)] = await store.setSessionValue(coder.sessionId, groupValueName(set), group);
    }
    return stored;
  });
  coder.session = { ...coder.session, ...values };
}

/** The group sets a session has no group in yet. */
const missingSets = (d: Deployed, session: Record<string, string>) =>
  d.groupSets.filter((set) => own(session, groupValueName(set)) === undefined);

/** Whether two sessions are of one coder (`$session.coder`). */
const sameCoder = (a: Record<string, string>, b: Record<string, string>) =>
  b.coder !== undefined && a.coder === b.coder;

/** The places taken: each coder's groups once (of their sessions, the first). */
function places(sessions: GroupedCoder[]): Record<string, string>[] {
  const byCoder = new Map<string, Record<string, string>>();
  sessions.forEach((c, i) => {
    const id = c.session.coder ?? `#${i}`;
    if (!byCoder.has(id)) byCoder.set(id, coderGroups(c.session));
  });
  return [...byCoder.values()];
}

/**
 * The groups for a new coder (group set -> group): in each group set the
 * group with the fewest places taken (`each`), or the combination of groups
 * with the fewest (`combinations`); ties at random. `places`: the groups of
 * the coders who take a place.
 */
export function balancedGroups(
  sets: [string, string[]][],
  places: Record<string, string>[],
  balance: GroupBalance,
  random: () => number,
): Record<string, string> {
  const usable = sets.filter(([, groups]) => groups.length > 0);
  if (balance === "each" || usable.length < 2) {
    return Object.fromEntries(
      usable.map(([set, groups]) => [set, leastUsed(groups, (g) => places.filter((p) => p[set] === g).length, random)]),
    );
  }
  const combinations = combine(usable);
  const key = (groups: Record<string, string>) => JSON.stringify(usable.map(([set]) => groups[set] ?? null));
  const counts = new Map<string, number>();
  for (const place of places) counts.set(key(place), (counts.get(key(place)) ?? 0) + 1);
  const keys = combinations.map(key);
  const chosen = leastUsed(keys, (k) => counts.get(k) ?? 0, random);
  return combinations[keys.indexOf(chosen)]!;
}

/** Every combination of one group per group set. */
function combine(sets: [string, string[]][]): Record<string, string>[] {
  return sets.reduce<Record<string, string>[]>(
    (combos, [set, groups]) => combos.flatMap((c) => groups.map((g) => ({ ...c, [set]: g }))),
    [{}],
  );
}
