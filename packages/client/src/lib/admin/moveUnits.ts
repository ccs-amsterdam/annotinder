import type { UnitSet } from "@annotinder/contracts";

// Moving a coder's units to the other coders of the coder set (a row action
// on the Coders page). A coder keeps the units they coded; of the rest, the
// units they were never sent go first (a unit they were sent may be on their
// screen), from the end of their list. A unit can be in several coders'
// sets (`anna;bob`): moving acts on one coder's set, and the others keep it.

/** Per coder: the units they coded, and the ones they were sent but didn't code (contracts `CoderUnits`). */
export type CoderWork = Map<string, { coded: Set<number>; served: Set<number> }>;

/** A coder's units in the coder set, coded or still to code. */
interface CoderCount {
  coder: string;
  units: number;
  coded: number;
  toCode: number;
}

export function coderCounts(sets: readonly UnitSet[], work: CoderWork): CoderCount[] {
  return sets.map((s) => {
    const coded = s.unitIds.filter((id) => work.get(s.name)?.coded.has(id)).length;
    return { coder: s.name, units: s.unitIds.length, coded, toCode: s.unitIds.length - coded };
  });
}

/** The units `from` can give away, the first to move first: never sent before sent, last in their list first. */
function movable(set: UnitSet, work: CoderWork): number[] {
  const own = work.get(set.name);
  const open = set.unitIds.filter((id) => !own?.coded.has(id)).reverse();
  return [...open.filter((id) => !own?.served.has(id)), ...open.filter((id) => own?.served.has(id))];
}

/** Whether `coder` can take the unit: they don't have it yet (several coders can share a unit). */
const canTake = (set: UnitSet, id: number) => !set.unitIds.includes(id);

/**
 * Hands out all of `from`'s units they haven't coded to the other coders,
 * one at a time to whoever has the fewest left to code (and doesn't have the
 * unit yet). `from` keeps the units they coded; without any, they leave the
 * coder set. Units nobody can take stay with `from`.
 */
export function spreadUnits(
  sets: readonly UnitSet[],
  from: string,
  work: CoderWork,
): { sets: UnitSet[]; moved: number } {
  const source = sets.find((s) => s.name === from);
  const others = sets.filter((s) => s.name !== from).map((s) => ({ ...s, unitIds: [...s.unitIds] }));
  if (!source) return { sets: [...sets], moved: 0 };
  const left = new Map(others.map((s) => [s.name, coderCounts([s], work)[0].toCode]));
  const kept: number[] = [];
  for (const id of movable(source, work)) {
    const takers = others.filter((s) => canTake(s, id));
    if (takers.length === 0) {
      kept.push(id);
      continue;
    }
    const taker = takers.reduce((a, b) => (left.get(b.name)! < left.get(a.name)! ? b : a));
    taker.unitIds.push(id);
    left.set(taker.name, left.get(taker.name)! + 1);
  }
  const coded = source.unitIds.filter((id) => work.get(from)?.coded.has(id));
  const remaining = source.unitIds.filter((id) => coded.includes(id) || kept.includes(id));
  const moved = source.unitIds.length - remaining.length;
  return {
    sets: sets.flatMap((s) =>
      s.name === from
        ? remaining.length > 0
          ? [{ ...s, unitIds: remaining }]
          : []
        : [others.find((o) => o.name === s.name)!],
    ),
    moved,
  };
}

/**
 * The other coders who also have units `from` hasn't coded (the units a
 * move takes from them), with how many: they keep them.
 */
export function alsoIn(sets: readonly UnitSet[], from: string, work: CoderWork): { coder: string; units: number }[] {
  const source = sets.find((s) => s.name === from);
  if (!source) return [];
  const coded = work.get(from)?.coded;
  const open = new Set(source.unitIds.filter((id) => !coded?.has(id)));
  return sets.flatMap((s) => {
    const units = s.name === from ? 0 : s.unitIds.filter((id) => open.has(id)).length;
    return units > 0 ? [{ coder: s.name, units }] : [];
  });
}

/** What to give another coder: move or copy, the units they haven't coded or all. */
export type Handing = "move" | "copy uncoded" | "copy all";

/**
 * Gives `from`'s units to one coder, `to` (a new one: not in the coder set
 * yet), added at the end of their list in `from`'s order (units they have
 * already stay where they are). Moving takes the units `from` hasn't coded
 * away from them (also those `to` has already) (without units left, they leave the coder set); copying
 * keeps them. Answers stay with whoever gave them.
 */
export function giveUnits(
  sets: readonly UnitSet[],
  from: string,
  to: string,
  handing: Handing,
  work: CoderWork,
): { sets: UnitSet[]; given: number } {
  const source = sets.find((s) => s.name === from);
  if (!source || from === to) return { sets: [...sets], given: 0 };
  const coded = work.get(from)?.coded;
  const units = handing === "copy all" ? source.unitIds : source.unitIds.filter((id) => !coded?.has(id));
  const target = sets.find((s) => s.name === to) ?? { name: to, unitIds: [], ordered: source.ordered };
  const given = units.filter((id) => !target.unitIds.includes(id));
  // Moving takes all of them, also those `to` has already
  const taken = new Set(handing === "move" ? units : []);
  const nextTarget = { ...target, unitIds: [...target.unitIds, ...given], ordered: target.ordered || source.ordered };
  const next = sets.flatMap((s) => {
    if (s.name === to) return [nextTarget];
    if (s.name !== from) return [s];
    const left = s.unitIds.filter((id) => !taken.has(id));
    return left.length > 0 ? [{ ...s, unitIds: left }] : [];
  });
  return { sets: sets.some((s) => s.name === to) ? next : [...next, nextTarget], given: given.length };
}
