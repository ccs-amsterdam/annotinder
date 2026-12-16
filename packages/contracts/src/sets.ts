import { z } from "zod";
import { IdSchema, type ListItem, type UnitDataValue } from "./common.js";

// A study's sets (docs/architecture.md §6), apart from the units' data: the
// sets with a role (`coder_set`: who codes which units, `part_set`: parts
// of the study, `test_set`: test units) and a crowd's group sets
// (groups.ts), each stored as its sets (per set its units). A set is made
// from the data (a column's values, `setsFromColumn`; a selection of units)
// and then stands on its own: changing it never changes the data, and the
// design never reads it.

/** Who codes which units: the ids of the study's coders with a set. */
export const CODER_SET = "coder_set";
/** Parts of the study, e.g. `pre` and `post`: a unit loop shows one part. */
export const PART_SET = "part_set";
/** A unit's test type: overlap, practice or check. */
export const TEST_SET = "test_set";

/** The set columns: a unit can be in several of their sets. */
export const SET_COLUMNS = [CODER_SET, PART_SET] as const;
/** Every column with a role, as stored (per value its units). */
export const ROLE_COLUMNS = [...SET_COLUMNS, TEST_SET] as const;
export const RoleColumnSchema = z.enum(ROLE_COLUMNS);
export type RoleColumn = z.infer<typeof RoleColumnSchema>;

/** Whether a set column's name is one with a role. */
export const isRoleColumn = (name: string): name is RoleColumn => (ROLE_COLUMNS as readonly string[]).includes(name);

/**
 * The test sets (`test_set` values): overlap units are coded by every coder
 * (besides their own units); practice units tell coders when they are wrong;
 * check units check them silently (docs/architecture.md §6.2).
 */
export const TEST_SET_TYPES = ["overlap", "practice", "check"] as const;
export const TestSetTypeSchema = z.enum(TEST_SET_TYPES);
export type TestSetType = z.infer<typeof TestSetTypeSchema>;

/** A set's name: no `;` or `#`, and no spaces at its ends. */
export const SetNameSchema = z
  .string()
  .min(1)
  .max(128)
  .refine((s) => !/[;#]/.test(s) && s.trim() === s, "A set's name has no ; or #, and no spaces at its ends");

/**
 * One set of a role column (a value): its units in order. `ordered`: the order was given
 * (positions); otherwise it is the units' order.
 */
export const UnitSetSchema = z.object({
  name: SetNameSchema,
  unitIds: z.array(IdSchema),
  ordered: z.boolean().default(false),
});
export type UnitSet = z.infer<typeof UnitSetSchema>;

/** Body of `PUT /study/:studyId/sets/:column`: a role column's or a group set's sets (replacing what it had). */
export const SetGroupWriteSchema = z.object({ sets: z.array(UnitSetSchema) });
export type SetGroupWrite = z.input<typeof SetGroupWriteSchema>;

/** A column stored as sets, with its sets (`GET /study/:studyId/sets`): a role column, or a group set (groups.ts). */
export const SetGroupResponseSchema = z.object({ name: z.string(), sets: z.array(UnitSetSchema) });
export type SetGroupResponse = z.infer<typeof SetGroupResponseSchema>;

/**
 * Why sets can't be a column's, or null if they can: `test_set` has only
 * the test sets as values, and one per unit.
 */
export function roleColumnProblem(column: string, sets: readonly UnitSet[]): string | null {
  if (column !== TEST_SET) return null;
  const odd = sets.find((s) => !(TEST_SET_TYPES as readonly string[]).includes(s.name));
  if (odd) return `'${odd.name}' is not a test set (${TEST_SET_TYPES.join(", ")})`;
  const seen = new Set<number>();
  for (const set of sets)
    for (const id of set.unitIds) {
      if (seen.has(id)) return "A unit is in one test set at most";
      seen.add(id);
    }
  return null;
}

/** One set a unit's value names, with the unit's position in it if given. */
export interface SetEntry {
  set: string;
  position?: number;
}

/**
 * The sets a unit's value in a column names: a text (`post`; a number or
 * true/false as written), a list field's items, or JSON in a text: `"post"`,
 * `["pre", "post"]` (several, no order) or `{"pre": 1, "post": 4}` (with the
 * unit's position in each). Empty: in no set. An error for a value that
 * can't name sets.
 */
export function setEntriesOf(value: UnitDataValue): SetEntry[] | { error: string } {
  if (value === null) return [];
  if (Array.isArray(value)) return checkedEntries(value.map((item) => ({ set: listItemName(item) })));
  if (typeof value !== "string") return [{ set: String(value) }];
  const text = value.trim();
  if (text === "") return [];
  if (!["[", "{", '"'].includes(text[0])) return checkedEntries([{ set: text }]);
  try {
    return jsonEntries(JSON.parse(text));
  } catch {
    return { error: `${text}: not JSON` };
  }
}

const listItemName = (item: ListItem) => (typeof item === "string" ? item : (item.value ?? item.label));

/** The sets of a JSON value: a name, a list of names, or names with positions. */
function jsonEntries(json: unknown): SetEntry[] | { error: string } {
  const name = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : null);
  if (name(json) !== null) return checkedEntries([{ set: name(json)! }]);
  if (Array.isArray(json)) {
    const names = json.map(name);
    if (names.includes(null)) return { error: `${JSON.stringify(json)}: a list of names` };
    return checkedEntries(names.map((set) => ({ set: set! })));
  }
  if (json && typeof json === "object") {
    const entries = Object.entries(json);
    const bad = entries.find(([, p]) => !Number.isInteger(p) || (p as number) < 1);
    if (bad) return { error: `${JSON.stringify(json)}: a position is a whole number from 1 (${bad[0]})` };
    return checkedEntries(entries.map(([set, position]) => ({ set: set.trim(), position: position as number })));
  }
  return { error: `${JSON.stringify(json)}: not a set's name` };
}

/** The entries, if every name can be a set's and none is there twice. */
function checkedEntries(entries: SetEntry[]): SetEntry[] | { error: string } {
  const named = entries.filter((e) => e.set !== "");
  for (const { set } of named) {
    const valid = SetNameSchema.safeParse(set);
    if (!valid.success) return { error: `"${set}": ${valid.error.issues[0].message}` };
  }
  const sets = named.map((e) => e.set);
  const twice = sets.find((s, i) => sets.indexOf(s) !== i);
  return twice === undefined ? named : { error: `set ${twice} twice` };
}

/**
 * The sets a column makes (`setEntriesOf` per unit, the units in the units'
 * order): each value a set. A set is ordered when its units have positions,
 * by position (all of its units or none).
 */
export function setsFromColumn(
  values: { unitId: number; externalId: string; value: UnitDataValue }[],
): UnitSet[] | { error: string } {
  const sets = new Map<string, { unitId: number; position?: number }[]>();
  for (const { unitId, externalId, value } of values) {
    const entries = setEntriesOf(value);
    if ("error" in entries) return { error: `Unit '${externalId}': ${entries.error}` };
    for (const e of entries) {
      if (!sets.has(e.set)) sets.set(e.set, []);
      sets.get(e.set)!.push({ unitId, position: e.position });
    }
  }
  const made: UnitSet[] = [];
  for (const [name, members] of sets) {
    const placed = members.filter((m) => m.position !== undefined).length;
    if (placed > 0 && placed < members.length)
      return { error: `Set ${name}: some units have a position in it and others don't (all or none)` };
    const sorted = placed > 0 ? [...members].sort((a, b) => a.position! - b.position!) : members;
    made.push({ name, unitIds: sorted.map((m) => m.unitId), ordered: placed > 0 });
  }
  return made;
}

/** Body of `POST /study/:studyId/sets/:column/from-column`: the unit field whose values become the sets. */
export const SetsFromColumnSchema = z.object({ column: z.string().min(1).max(64) });
export type SetsFromColumn = z.infer<typeof SetsFromColumnSchema>;

/** How the study gives out units now (the deployed units and sets), for `unitAssigned`. */
export interface UnitsGivenOut {
  unitIds: readonly number[];
  groups: readonly SetGroupResponse[];
  /** Coders get the units of their coder set (the distribution `own`). */
  own: boolean;
}

/**
 * Whether a coder would get a unit now, the way the study gives out units
 * (`unit_assigned` in the data download): a unit of the study; a test unit
 * goes to everyone; with units of their own, it is in their coder set; in
 * each group set where the coder has a group, it is in that group or in
 * none of the set's groups.
 */
export function unitAssigned(
  given: UnitsGivenOut,
): (unitId: number, coder: { coder: string; groups: Readonly<Record<string, string>> }) => boolean {
  const inStudy = new Set(given.unitIds);
  const members = new Map<string, Set<number>>();
  const inAny = new Map<string, Set<number>>();
  for (const group of given.groups) {
    for (const set of group.sets) members.set(setKey(group.name, set.name), new Set(set.unitIds));
    inAny.set(group.name, new Set(group.sets.flatMap((s) => s.unitIds)));
  }
  const inSet = (group: string, set: string, unitId: number) => members.get(setKey(group, set))?.has(unitId) ?? false;
  return (unitId, coder) => {
    if (!inStudy.has(unitId)) return false;
    if (inAny.get(TEST_SET)?.has(unitId)) return true;
    if (given.own && !inSet(CODER_SET, coder.coder, unitId)) return false;
    return Object.entries(coder.groups).every(
      ([set, group]) => !inAny.get(set)?.has(unitId) || inSet(set, group, unitId),
    );
  };
}

/**
 * Divides units into `sets` sets (`s1` .. `sN`, or `names`), e.g. parts
 * or groups. Seeded, so it is reproducible; sets differ in size by at most
 * one unit.
 */
export function splitIntoSets<T>(
  units: T[],
  options: {
    sets: number;
    shuffle?: boolean;
    seed?: number;
    prefix?: string;
    /** The sets' names (instead of `prefix` and a number), at least `sets` of them. */
    names?: readonly string[];
    /** Each unit goes to this many sets (default 1, at most `sets`). */
    perUnit?: number;
  },
): { name: string; units: T[] }[] {
  const shuffled = options.shuffle === false ? [...units] : seededShuffle(units, options.seed ?? 0);
  const n = Math.max(1, options.sets);
  const perUnit = Math.min(n, Math.max(1, Math.floor(options.perUnit ?? 1)));
  const name = (p: number) => options.names?.[p] ?? `${options.prefix ?? "s"}${p + 1}`;
  if (perUnit > 1) {
    // Unit i to sets i, i+1, ... (mod n): every set gets about as many
    const out = Array.from({ length: n }, (_, p) => ({ name: name(p), units: [] as T[] }));
    shuffled.forEach((unit, i) => {
      for (let j = 0; j < perUnit; j++) out[(i + j) % n].units.push(unit);
    });
    return out;
  }
  const base = Math.floor(shuffled.length / n);
  const extra = shuffled.length % n;
  const out: { name: string; units: T[] }[] = [];
  let offset = 0;
  for (let p = 0; p < n; p++) {
    const size = base + (p < extra ? 1 : 0);
    out.push({ name: name(p), units: shuffled.slice(offset, offset + size) });
    offset += size;
  }
  return out;
}

/**
 * Divides units over named coders (`coder_set`, docs/architecture.md §6):
 * test units aside (`testUnits`, e.g. those of `test_set`), every other
 * unit to `perUnit` coders, each unit to the coders with the fewest so far.
 * Test units are no coder's own: overlap, practice and check units go to
 * everyone. With `keep`, units a coder already has (e.g. saw while coding)
 * stay theirs first, so redistributing loses nobody's work; such a unit
 * may end up with more coders than `perUnit`. Seeded: reproducible.
 * Returns the coders' sets.
 */
export function distributeUnits(
  units: number[],
  coders: string[],
  options: {
    perUnit?: number;
    /** Units that are test units already: not given to coders. */
    testUnits?: Iterable<number>;
    seed?: number;
    /** Coder -> units to keep with them. */
    keep?: ReadonlyMap<string, Iterable<number>>;
  } = {},
): { sets: { name: string; units: number[] }[]; kept: number } {
  const tests = new Set(options.testUnits ?? []);
  const rest = seededShuffle(
    units.filter((u) => !tests.has(u)),
    options.seed ?? 0,
  );
  const perUnit = Math.min(coders.length, Math.max(1, Math.floor(options.perUnit ?? 1)));
  const assigned = new Map<string, Set<number>>(coders.map((c) => [c, new Set()]));
  const coderCount = new Map<number, number>();
  const inRest = new Set(rest);
  let kept = 0;
  for (const coder of coders)
    for (const unit of options.keep?.get(coder) ?? []) {
      if (!inRest.has(unit) || assigned.get(coder)!.has(unit)) continue;
      assigned.get(coder)!.add(unit);
      coderCount.set(unit, (coderCount.get(unit) ?? 0) + 1);
      kept++;
    }
  for (const unit of rest) {
    for (let need = perUnit - (coderCount.get(unit) ?? 0); need > 0; need--) {
      let best: string | null = null;
      for (const coder of coders) {
        const mine = assigned.get(coder)!;
        if (mine.has(unit)) continue;
        if (best === null || mine.size < assigned.get(best)!.size) best = coder;
      }
      if (best === null) break;
      assigned.get(best)!.add(unit);
      coderCount.set(unit, (coderCount.get(unit) ?? 0) + 1);
    }
  }
  // Each coder's units in the shuffled order
  const order = new Map(rest.map((u, i) => [u, i]));
  const sets = coders.map((name) => ({
    name,
    units: [...assigned.get(name)!].sort((a, b) => order.get(a)! - order.get(b)!),
  }));
  return { sets, kept };
}

/** Deterministic shuffle (Mulberry32). */
export function seededShuffle<T>(array: T[], seed: number): T[] {
  const result = [...array];
  let s = seed;
  const random = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The key the server and its tables use for a set: `column/set`. */
export const setKey = (column: string, set: string) => `${column}/${set}`;

/** A name's number at its end and what comes before it (`s12`: `s`, 12); null without one. */
function trailingNumber(name: string): { prefix: string; number: number } | null {
  let start = name.length;
  while (start > 0 && name[start - 1]! >= "0" && name[start - 1]! <= "9") start--;
  return start === name.length ? null : { prefix: name.slice(0, start), number: Number(name.slice(start)) };
}

/**
 * Adds new units to a column's sets, shuffled (seeded):
 * `distribute` spreads them over the existing sets, smallest first, so the
 * sets stay about equal; `new` makes new sets the average size of the
 * existing ones, named on from the existing names (`s4`, `s5`, ... after
 * `s1` to `s3`). Ordered sets get the units at their end.
 */
export function addToSets(sets: UnitSet[], unitIds: number[], mode: "distribute" | "new", seed = 0): UnitSet[] {
  const ids = seededShuffle(unitIds, seed);
  if (ids.length === 0) return sets;
  if (mode === "distribute" && sets.length > 0) {
    const next = sets.map((s) => ({ ...s, unitIds: [...s.unitIds] }));
    for (const id of ids) next.reduce((a, b) => (b.unitIds.length < a.unitIds.length ? b : a)).unitIds.push(id);
    return next;
  }
  const average =
    sets.length > 0
      ? Math.max(1, Math.round(sets.reduce((n, s) => n + s.unitIds.length, 0) / sets.length))
      : ids.length;
  const count = Math.max(1, Math.round(ids.length / average));
  // Names on from the highest `<prefix><n>` (default `s`)
  const numbered = sets.map((s) => trailingNumber(s.name)).filter((m) => m !== null);
  const prefix = numbered[0]?.prefix ?? "s";
  let n = Math.max(0, ...numbered.filter((m) => m.prefix === prefix).map((m) => m.number));
  const names = new Set(sets.map((s) => s.name));
  const added: UnitSet[] = [];
  for (let i = 0; i < count; i++) {
    do n++;
    while (names.has(`${prefix}${n}`));
    added.push({ name: `${prefix}${n}`, unitIds: ids.filter((_, j) => j % count === i), ordered: false });
  }
  return [...sets, ...added];
}
