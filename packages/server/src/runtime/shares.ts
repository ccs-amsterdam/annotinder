import {
  ALL_UNITS_SET,
  CODER_SET,
  PART_SET,
  TEST_SET,
  divideRule,
  setKey,
  type ResolvedLoopUnits,
  type TestSetType,
  own,
} from "@annotinder/contracts";
import { Codings, queueRule, type SharedRule } from "./distribution.js";
import type { Coder, Coding } from "./types.js";
import { type LoopInfo } from "./designItems.js";
import { type Deployed } from "./deployed.js";

// Which units are a coder's in a loop (docs/architecture.md §6): pure lookups in the deployed sets.

/**
 * Divided units of one part, for the coders in one condition: they draw
 * from it while coding, counting each other's codings in every loop that
 * goes through the part. `key` names it (its leases, a row of the status).
 */
export interface Queue {
  key: string;
  rule: SharedRule;
  units: number[];
  /** The coders who share it: those with these session values (an experiment's condition), by name. */
  values: [string, string][];
  /** The loops whose codings count: those that go through its part. */
  loops: string[];
}

/**
 * A coder's units in a loop (docs/architecture.md §6): all units, or with
 * expert coders' own units those of their sets of `coder_set`; narrowed to their
 * condition (an experiment that selects units: `condition_set`) and to the
 * loop's part (`part_set`). Divided units come from queues (`queues`) in
 * the first loop the coder reaches that goes through a part; later loops
 * show the units they finished there (`fixed`). Shared by every coder with
 * the same values: `key` names it. The test units (`test_set`) come apart,
 * for everyone: overlap, practice and gold (those with a part only in that
 * part's loops).
 */
export interface Share {
  key: string;
  /** The coder's units handed out whole (in divided units: those drawn in earlier loops). */
  fixed: number[];
  /** Divided units: the queues the coder draws from in this loop. */
  queues: Queue[];
  overlap: number[];
  practice: number[];
  gold: number[];
  /** Units drawn in an earlier loop, before the coder reached this loop: not known yet. */
  pending?: boolean;
}

/** A coder's units in a loop: the loop's settings, and their share. */
export interface Route {
  units: ResolvedLoopUnits;
  share: Share;
}

/** The test units a loop can mix in, in order of precedence when several are due. */
const TEST_UNITS = [
  { set: "practice", units: (s: Share) => s.practice, settings: (u: ResolvedLoopUnits) => u.practice },
  {
    set: "overlap",
    units: (s: Share) => s.overlap,
    settings: (u: ResolvedLoopUnits) => (u.overlap?.placement === "disabled" ? undefined : u.overlap),
  },
  { set: "gold", units: (s: Share) => s.gold, settings: (u: ResolvedLoopUnits) => u.gold },
] as const;

/** The part group of units without a part, in a study with parts. */
const NO_PART = "#none";
/** The one part group of a study without parts. */
const ALL_PARTS = "#all";

/** A set's units, as of the spec. */
function unitsOf(d: Deployed, set: string): number[] {
  return d.sets.get(set) ?? [];
}

/** The study's part groups, which divided units are drawn per: each part, and the units without one. */
function partGroups(d: Deployed): string[] {
  const parts = d.groups.get(PART_SET) ?? [];
  return parts.length > 0 ? [...parts, NO_PART] : [ALL_PARTS];
}

/** The part groups a loop goes through: its part, or without one all of them. */
function loopGroups(d: Deployed, part: string | undefined): string[] {
  return part !== undefined ? [part] : partGroups(d);
}

/** The units of a part group (null: every unit). */
function groupUnits(d: Deployed, group: string): Set<number> | null {
  if (group === ALL_PARTS) return null;
  if (group !== NO_PART) return new Set(unitsOf(d, setKey(PART_SET, group)));
  const withPart = new Set((d.groups.get(PART_SET) ?? []).flatMap((p) => unitsOf(d, setKey(PART_SET, p))));
  return new Set(unitsOf(d, ALL_UNITS_SET).filter((id) => !withPart.has(id)));
}

/**
 * The units in all these sets, in order: the first ordered set's (the
 * condition's before the coder's), else the units' order.
 */
function unitsInAll(d: Deployed, sets: string[]): number[] {
  const orderedBy = sets.find((s) => d.ordered.has(s));
  const members = sets.map((s) => new Set(unitsOf(d, s)));
  return [...new Set(unitsOf(d, orderedBy ?? ALL_UNITS_SET))].filter((id) => members.every((m) => m.has(id)));
}

/** All test units of the study. */
function allTestUnits(d: Deployed): Set<number> {
  return new Set((d.groups.get(TEST_SET) ?? []).flatMap((type) => unitsOf(d, setKey(TEST_SET, type))));
}

/** The coder's session values a loop's units depend on: [session name, set column, value]; null while one is missing. */
function shareValues(d: Deployed, coder: Coder, info: LoopInfo): [string, string, string][] | null {
  const values: [string, string, string][] = [];
  for (const c of d.shareColumns.get(info.key) ?? []) {
    const value = own(coder.session, c.name);
    if (value === undefined) return null;
    values.push([c.name, c.column, value]);
  }
  return values;
}

/**
 * With own units, the coder's sets of `coder_set` (by name, in the order
 * they code them); null: a session without a coder. Without own units:
 * undefined.
 */
function coderSetsOf(d: Deployed, coder: Coder): string[] | null | undefined {
  if (d.spec.distribution.mode !== "own") return undefined;
  const id = own(coder.session, "coder");
  return id === undefined ? null : (d.spec.coderSets[id] ?? []);
}

/** The units in the condition's sets and in one of the coder's sets (in the order of the coder's sets), or in the condition's. */
function shareUnits(d: Deployed, conditionSets: string[], coderSets: string[] | undefined): number[] {
  if (!coderSets) return unitsInAll(d, conditionSets);
  return [...new Set(coderSets.flatMap((set) => unitsInAll(d, [...conditionSets, setKey(CODER_SET, set)])))];
}

/**
 * The share of a coder in a loop, from their session values (an
 * experiment's condition) and with own units their sets, or null while
 * a value is missing (an experiment not reached yet). Cached by key until the sets change, except units drawn in
 * earlier loops (those are the coder's own).
 */
function shareOf(d: Deployed, coder: Coder, info: LoopInfo): Share | null {
  const values = shareValues(d, coder, info);
  const coderSets = coderSetsOf(d, coder);
  if (!values || coderSets === null) return null;
  const { part } = info.units;
  const valueKey =
    [
      ...values.map(([, column, value]) => `${column}=${value}`),
      ...(coderSets ? [`${CODER_SET}=${coderSets.join(";")}`] : []),
    ].join(",") || "all";
  const groups = loopGroups(d, part);
  const reused = info.divided ? groups.filter((g) => drawnElsewhere(d, coder, info.key, g)) : [];
  // Everything the units depend on: the values, the part, and the overlap's settings (its count, how it's picked)
  const key =
    (reused.length > 0 ? `session ${coder.sessionId} in ${info.key}` : valueKey) +
    (part !== undefined ? ` | part ${part}` : "") +
    (info.units.overlap && !["spread", "rate"].includes(info.units.overlap.placement)
      ? ` | overlap ${info.units.overlap.placement}`
      : "");
  const cached = reused.length === 0 ? d.shares.get(key) : undefined;
  if (cached) return cached;

  const tests = allTestUnits(d);
  const conditionSets = values.map(([, column, value]) => setKey(column, value));
  const units = shareUnits(d, conditionSets, coderSets).filter((id) => !tests.has(id));
  const assignment = coder.assignments[info.key];
  const share: Share = {
    key,
    // Units drawn before: of those, the ones of the coder's current share (an experiment may have narrowed it since)
    fixed: !info.divided ? inGroups(d, units, groups) : inShare(assignment?.units ?? [], units),
    queues: info.divided
      ? groups.filter((g) => !reused.includes(g)).map((g) => queueOf(d, values, valueKey, g, units))
      : [],
    ...testUnitsIn(d, part),
    ...(reused.length > 0 && !assignment ? { pending: true } : {}),
  };
  if (reused.length === 0) d.shares.set(key, share);
  return share;
}

/** These units, those in the share's units. */
function inShare(fixed: number[], units: number[]): number[] {
  const share = new Set(units);
  return fixed.filter((id) => share.has(id));
}

/** The units in these part groups. */
function inGroups(d: Deployed, units: number[], groups: string[]): number[] {
  const sets = groups.map((g) => groupUnits(d, g));
  if (sets.includes(null)) return units;
  return units.filter((id) => sets.some((s) => s!.has(id)));
}

/** The test units of a loop with this part: those of the part, and those without a part. */
function testUnitsIn(d: Deployed, part: string | undefined): Pick<Share, "overlap" | "practice" | "gold"> {
  const inPart = new Set(part !== undefined ? unitsOf(d, setKey(PART_SET, part)) : []);
  const withPart = new Set(
    part !== undefined ? (d.groups.get(PART_SET) ?? []).flatMap((p) => unitsOf(d, setKey(PART_SET, p))) : [],
  );
  const tests = (type: string) =>
    unitsOf(d, setKey(TEST_SET, type)).filter((id) => part === undefined || inPart.has(id) || !withPart.has(id));
  return { overlap: tests("overlap"), practice: tests("practice"), gold: tests("gold") };
}

/** Whether the coder drew a part group's units in another loop. */
function drawnElsewhere(d: Deployed, coder: Coder, loop: string, group: string): boolean {
  return drawingLoop(d, coder, loop, group) !== undefined;
}

/**
 * The loop besides `loop` where the coder drew a part group's units
 * (`LoopAssignment.drawn`). A loop they entered before the units were
 * divided drew nothing yet: it counts as drawing the groups it is the first
 * loop through (as it would have), so later loops show its units.
 */
function drawingLoop(d: Deployed, coder: Coder, loop: string, group: string): string | undefined {
  const first = firstLoopThrough(d, group);
  return Object.entries(coder.assignments).find(
    ([key, a]) => key !== loop && (a.drawn ? a.drawn.includes(group) : key === first),
  )?.[0];
}

/** The first loop (in design order) with coding units that goes through a part group. */
function firstLoopThrough(d: Deployed, group: string): string | undefined {
  return loopsThrough(d, group)[0]?.key;
}

/** The loops with coding units that go through a part group, in design order. */
function loopsThrough(d: Deployed, group: string): LoopInfo[] {
  return [...d.loops.values()].filter((l) => l.units.own && (l.units.part === undefined || l.units.part === group));
}

/**
 * The queue of a part group for coders with these values (a condition):
 * its units, its rule with the agreement question of the first loop that
 * goes through the part, and the loops whose codings count.
 */
function queueOf(
  d: Deployed,
  values: [string, string, string][],
  valueKey: string,
  group: string,
  units: number[],
): Queue {
  const part = group === ALL_PARTS ? "" : group === NO_PART ? " | no part" : ` | part ${group}`;
  const key = `${valueKey}${part} | divided`;
  const cached = d.queues.get(key);
  if (cached) return cached;
  const loops = loopsThrough(d, group);
  const divide = d.spec.distribution.mode === "divided" ? d.spec.distribution.divide : {};
  const queue: Queue = {
    key,
    rule: queueRule(divideRule(divide), loops[0]?.agreement[0]),
    units: inGroups(d, units, [group]),
    values: values.map(([name, , value]) => [name, value]),
    loops: loops.map((l) => l.key),
  };
  d.queues.set(key, queue);
  return queue;
}

/**
 * The units the coder drew in earlier loops, for the part groups a loop
 * goes through that were drawn there (from their codings: the ones they
 * finished, in that order), and the part groups this loop draws. Fixed when
 * the coder reaches the loop (picking.ts `enterLoop`).
 */
export function drawnUnits(
  d: Deployed,
  coder: Coder,
  info: LoopInfo,
  codings: Coding[],
): { drawn: string[]; units: number[] } {
  // A loop with only test units draws nothing
  if (!info.units.own) return { drawn: [], units: [] };
  const groups = loopGroups(d, info.units.part);
  const tests = allTestUnits(d);
  const units: number[] = [];
  const drawn: string[] = [];
  for (const group of groups) {
    const loop = drawingLoop(d, coder, info.key, group);
    if (!loop) {
      drawn.push(group);
      continue;
    }
    const inGroup = groupUnits(d, group);
    for (const c of codings) {
      if (c.loop === loop && !tests.has(c.unitId) && (!inGroup || inGroup.has(c.unitId)) && !units.includes(c.unitId))
        units.push(c.unitId);
    }
  }
  return { drawn, units };
}

/**
 * A queue's codings: in the loops that go through its part, of coders with
 * its values (`Coding.session`, listed with them).
 */
export function queueCodings(rows: Coding[], queue: Queue): Codings {
  const codings = new Codings();
  for (const row of rows) {
    if (!queue.loops.includes(row.loop)) continue;
    if (!queue.values.every(([name, value]) => own(row.session ?? {}, name) === value)) continue;
    codings.record(row.sessionId, row.unitId, row.agreement);
  }
  return codings;
}

/** A route's test units (docs/architecture.md §6.2): its practice, overlap and gold units, for those the loop places. */
export function testUnits(route: Route): {
  set: string;
  type: TestSetType;
  units: number[];
  placement: "first" | "last" | "spread" | "rate";
  every?: number;
  rest?: "end" | "drop";
}[] {
  return TEST_UNITS.flatMap(({ set, units, settings }) => {
    const s = settings(route.units);
    if (!s || s.placement === "disabled") return [];
    const list = units(route.share);
    return list.length > 0
      ? [
          {
            set: `${route.share.key}/${set}`,
            type: set,
            units: list,
            placement: s.placement,
            every: s.every,
            rest: s.rest,
          },
        ]
      : [];
  });
}

/** The units of one test unit type of a route (empty if it doesn't place it). */
export function testUnitsOf(route: Route, set: string): number[] {
  return testUnits(route).find((s) => s.set === `${route.share.key}/${set}`)?.units ?? [];
}

/** The coder's units handed out whole in a route, without the test units. */
export function fixedUnits(route: Route): number[] {
  return route.units.own ? route.share.fixed : [];
}

/** The queues a coder draws from in a route. */
export function routeQueues(route: Route): Queue[] {
  return route.units.own ? route.share.queues : [];
}

/** All units of a route (own, queues' and test units). */
export function routeUnits(route: Route | null): Set<number> {
  if (!route) return new Set();
  return new Set([
    ...fixedUnits(route),
    ...routeQueues(route).flatMap((q) => q.units),
    ...testUnits(route).flatMap((s) => s.units),
  ]);
}

/** How many units the coder will get in a loop, if that doesn't depend on other coders. */
export function expectedUnits(d: Deployed, route: Route | null): number | null {
  if (!route || route.share.pending) return null;
  const { distribution } = d.spec;
  const max = distribution.mode === "divided" ? distribution.divide.unitsPerCoder?.max : undefined;
  let count = fixedUnits(route).length;
  for (const queue of routeQueues(route)) {
    if (max === undefined) return null;
    count += Math.min(max, queue.units.length);
  }
  return count + testUnits(route).reduce((n, s) => n + s.units.length, 0);
}

/** How many units the coder has in the loops they reached, where that doesn't depend on other coders. */
export function reachedUnits(d: Deployed, coder: Coder): number {
  let total = 0;
  for (const info of d.loops.values()) {
    if (coder.assignments[info.key]) total += expectedUnits(d, routeOf(d, coder, info)) ?? 0;
  }
  return total;
}

/**
 * The coder's units changed since they last loaded the session (the
 * researcher gave them units, or took some away): the client asks for the
 * session again to see them (`SubmitUnitResponse.unitsChanged`).
 */
export function unitsChanged(d: Deployed, coder: Coder): boolean {
  return coder.knownUnits !== null && reachedUnits(d, coder) !== coder.knownUnits;
}

/** What a route's pools hold, without building them: the coder's own units first, then the test units. */
export function poolUnits(route: Route): { set: string; rule: SharedRule | null; unitIds: number[]; queue?: Queue }[] {
  const fixed = fixedUnits(route);
  return [
    ...(fixed.length > 0 || route.share.queues.length === 0
      ? [{ set: route.share.key, rule: null, unitIds: fixed }]
      : []),
    ...routeQueues(route).map((queue) => ({ set: queue.key, rule: queue.rule, unitIds: queue.units, queue })),
    ...testUnits(route).map((s) => ({ set: s.set, rule: null, unitIds: s.units })),
  ];
}

/**
 * A coder's units in a loop: their share, from their session values (null
 * while one of them has no value). Nothing is stored for this but which
 * divided units they drew where (`LoopAssignment`): a coder's units follow
 * from the session (docs/architecture.md §6), and the units a coder coded
 * stay theirs (`loopUnit`, `submitUnit`).
 */
export function routeOf(d: Deployed, coder: Coder, info: LoopInfo): Route | null {
  const share = shareOf(d, coder, info);
  return share ? { units: info.units, share } : null;
}
