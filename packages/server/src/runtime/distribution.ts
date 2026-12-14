import { own, seededShuffle, type DivideRule } from "@annotinder/contracts";

// Unit distribution: the rules, pure. The runtime loads the state they work
// on from the store for each decision (finished codings, `unit_codings`, and
// the leases of divided units, `unit_leases`), and stores the leases it hands
// out (docs/architecture.md §3).

/**
 * A queue's rule: how units are divided (contracts `divideRule`), with the
 * question coders must agree on in its part (none: `minCoders` coders).
 */
export type SharedRule = Omit<DivideRule, "agreeing"> & { agreement?: { variable: string; minAgree: number } };

/** A queue's rule, for a part whose agreement question is `variable` (if any). */
export function queueRule(rule: DivideRule, variable: string | undefined): SharedRule {
  const { agreeing, ...rest } = rule;
  return agreeing !== undefined && variable !== undefined
    ? { ...rest, agreement: { variable, minAgree: agreeing } }
    : rest;
}

/**
 * A finished coding as far as distribution cares: agreement variable ->
 * `agreementKey` of the coder's answer. Only agreement questions are kept
 * (often none), not the full answers.
 */
export type AgreementKeys = Record<string, string | null>;

/** A unit nobody finished (one map for all of them: picks and the status ask for every unit). */
const NO_CODINGS: ReadonlyMap<number, AgreementKeys> = new Map();

/**
 * Finished codings: unitId -> sessionId -> agreement keys, plus each
 * coder's finish order. A coder's codings of a unit in several loops count
 * once, with their agreement keys together.
 */
export class Codings {
  private byUnit = new Map<number, Map<number, AgreementKeys>>();
  private byCoder = new Map<number, number[]>();

  record(sessionId: number, unitId: number, keys: AgreementKeys): void {
    let unit = this.byUnit.get(unitId);
    if (!unit) this.byUnit.set(unitId, (unit = new Map()));
    if (!unit.has(sessionId)) {
      const done = this.byCoder.get(sessionId);
      if (done) done.push(unitId);
      else this.byCoder.set(sessionId, [unitId]);
    }
    unit.set(sessionId, { ...unit.get(sessionId), ...keys });
  }

  forUnit(unitId: number): ReadonlyMap<number, AgreementKeys> {
    return this.byUnit.get(unitId) ?? NO_CODINGS;
  }

  has(sessionId: number, unitId: number): boolean {
    return this.byUnit.get(unitId)?.has(sessionId) ?? false;
  }

  /** Unit ids the coder finished, in the order they finished them. */
  doneBy(sessionId: number): number[] {
    return this.byCoder.get(sessionId) ?? [];
  }
}

/**
 * A set of units, handed out either whole (every coder routed to it gets
 * every unit: their own units, the test units) or as a queue (`rule`: the
 * coders divide the units, contracts distribution.ts).
 */
export class UnitPool {
  private units: number[];
  private unitSet: Set<number>;
  /** unitId -> sessionId -> lease expiry (ms). Queues only. */
  private leases = new Map<number, Map<number, number>>();
  /** sessionId -> the units leased to them, in the order handed out. Queues only; a coder holds up to a batch. */
  private coderLeases = new Map<number, number[]>();

  constructor(
    readonly set: string,
    unitIds: number[],
    /** The queue's rule; null: fixed. */
    readonly rule: SharedRule | null,
    /** The codings it counts: a queue's (every coder's), else the coder's. */
    readonly codings: Codings,
  ) {
    this.units = unitIds;
    this.unitSet = new Set(unitIds);
  }

  /** `shared`: the coders divide the units by `rule`; `own`: every coder routed to it codes all of them. */
  get queue(): "own" | "shared" {
    return this.rule ? "shared" : "own";
  }

  get size(): number {
    return this.units.length;
  }

  get unitIds(): readonly number[] {
    return this.units;
  }

  has(unitId: number): boolean {
    return this.unitSet.has(unitId);
  }

  removeUnit(unitId: number): void {
    if (!this.unitSet.delete(unitId)) return;
    this.units = this.units.filter((id) => id !== unitId);
    for (const sessionId of this.leases.get(unitId)?.keys() ?? []) this.dropLease(sessionId, unitId);
    this.leases.delete(unitId);
  }

  /**
   * The unit this coder should get next, if any. The coder sees the units
   * in the set order (a queue's is random, `randomOrder`), or (`shuffle`,
   * random loops) in their own random order; among equally good units the
   * first in that order wins. A queue hands out by `queueBest`. Has no
   * side effects; call `take` for the unit actually handed out.
   */
  best(
    sessionId: number,
    now: number,
    shuffle: Shuffle | null,
    { reach = "slots" }: { reach?: Reach } = {},
  ): number | undefined {
    const order = shuffle ? seededShuffle(this.units, shuffle.coder) : this.units;
    if (!this.rule) return order.find((id) => !this.codings.has(sessionId, id));
    if (reach !== "slots") return this.bestPastSlots(sessionId, order, now, reach);
    const queueOrder = shuffle ? seededShuffle(this.units, shuffle.loop) : this.units;
    return this.queueBest(sessionId, queueOrder, order, now, this.rule.batchSize);
  }

  /**
   * A queue's order, among the units this coder may still take (contracts
   * `DivideSchema`):
   * 1. a unit in the window that needs coders, the least coded first;
   * 2. none in the window: the first unit past it that needs coders;
   * 3. none that needs coders: any unit below `maxCoders` (finished and
   *    leased), the least coded first, counting leases.
   * The window is the first `size` units in the queue's order that need
   * coders (`needsCoders`; all of them without a size), the same for every
   * coder. Leases count, so a unit whose lease runs out needs coders again
   * and is back in the window.
   */
  private queueBest(
    sessionId: number,
    queueOrder: readonly number[],
    order: readonly number[],
    now: number,
    size: number | undefined,
  ): number | undefined {
    const canStart = (id: number) => !this.codings.has(sessionId, id) && this.needsCoders(id, now);
    const window = new Set(this.firstNeeding(queueOrder, size ?? Infinity, now));
    return (
      this.leastCoded(order, (id) => window.has(id) && canStart(id)) ??
      queueOrder.find((id) => !window.has(id) && canStart(id)) ??
      this.leastCoded(
        order,
        (id) => !this.codings.has(sessionId, id) && this.belowMax(id, now),
        (id) => this.activeLeases(id, now),
      )
    );
  }

  /** The first `size` units in `order` that need coders. */
  private firstNeeding(order: readonly number[], size: number, now: number): number[] {
    const found: number[] = [];
    for (const id of order) {
      if (found.length === size) break;
      if (this.needsCoders(id, now)) found.push(id);
    }
    return found;
  }

  /** Whether the unit needs more coders than it has and is reserved for (`openSlots`). */
  private needsCoders(unitId: number, now: number): boolean {
    return this.openSlots(unitId, now) > 0;
  }

  /**
   * Whether the unit can take an extra coder, past the coders it needs:
   * finished and leased below `maxCoders`. Not with `until` (a unit whose
   * coders agree is done), nor without `maxCoders` (the least coders are
   * also the most).
   */
  private belowMax(unitId: number, now: number): boolean {
    const { maxCoders, agreement } = this.rule!;
    if (maxCoders === undefined || agreement) return false;
    return this.codings.forUnit(unitId).size + this.activeLeases(unitId, now) < maxCoders;
  }

  /**
   * Of the units in `order` that pass `allowed`, the least coded; ties go to
   * the first in `order`. `extra` adds to a unit's count.
   */
  private leastCoded(
    order: readonly number[],
    allowed: (id: number) => boolean,
    extra: (id: number) => number = () => 0,
  ): number | undefined {
    let found: number | undefined;
    let lowest = Infinity;
    for (const id of order) {
      if (!allowed(id)) continue;
      const score = this.codings.forUnit(id).size + extra(id);
      if (score < lowest) {
        found = id;
        lowest = score;
        // Nothing beats a unit nobody has yet.
        if (score === 0) break;
      }
    }
    return found;
  }

  /** Past the open slots (`Reach`): least coded first, counting leases, so coders spread over the units. */
  private bestPastSlots(
    sessionId: number,
    order: readonly number[],
    now: number,
    reach: Exclude<Reach, "slots">,
  ): number | undefined {
    const agreement = this.rule?.agreement;
    const reachable = (id: number) =>
      !this.codings.has(sessionId, id) &&
      !(reach === "full"
        ? this.isFull(id) || this.overLeased(id, this.activeLeases(id, now))
        : agreement && this.topAgreement(id) >= agreement.minAgree);
    return this.leastCoded(order, reachable, (id) => this.activeLeases(id, now));
  }

  /** Leases as stored (also expired ones: an expired lease is still the coder's own unit, `heldLease`). */
  loadLeases(leases: { sessionId: number; unitId: number; expires: number }[]): void {
    for (const { sessionId, unitId, expires } of leases) {
      if (!this.unitSet.has(unitId)) continue;
      let unitLeases = this.leases.get(unitId);
      if (!unitLeases) this.leases.set(unitId, (unitLeases = new Map()));
      unitLeases.set(sessionId, expires);
      this.addLease(sessionId, unitId);
    }
  }

  /** Marks a unit as handed out to this coder (leases it, in a queue; a lease held already is renewed). */
  take(sessionId: number, unitId: number, now: number): void {
    if (!this.rule) return;
    let unitLeases = this.leases.get(unitId);
    if (!unitLeases) this.leases.set(unitId, (unitLeases = new Map()));
    unitLeases.set(sessionId, now + this.rule.leaseSeconds * 1000);
    this.addLease(sessionId, unitId);
  }

  /**
   * The first unit leased to this coder that they haven't finished and that
   * isn't full (`isFull`), if any. A unit others gave the coders it needs
   * meanwhile stays theirs while it is below `maxCoders`. Leases of full
   * units are dropped on the way.
   */
  heldLease(sessionId: number): number | undefined {
    for (const unitId of [...(this.coderLeases.get(sessionId) ?? [])]) {
      if (!this.codings.has(sessionId, unitId) && !this.isFull(unitId)) return unitId;
      this.dropLease(sessionId, unitId);
      this.leases.get(unitId)?.delete(sessionId);
    }
    return undefined;
  }

  private addLease(sessionId: number, unitId: number): void {
    const held = this.coderLeases.get(sessionId) ?? [];
    if (!held.includes(unitId)) this.coderLeases.set(sessionId, [...held, unitId]);
  }

  private dropLease(sessionId: number, unitId: number): void {
    const held = (this.coderLeases.get(sessionId) ?? []).filter((id) => id !== unitId);
    if (held.length > 0) this.coderLeases.set(sessionId, held);
    else this.coderLeases.delete(sessionId);
  }

  /**
   * Whether no coder can get the unit any more, apart from a coder below
   * `minUnits` (`Reach`): finished codings reached `maxCoders`, coders agree (`until`),
   * or, without `maxCoders`, enough coders coded it. Leases don't count.
   */
  isFull(unitId: number): boolean {
    if (!this.rule) return false;
    const { maxCoders, agreement } = this.rule;
    const done = this.codings.forUnit(unitId).size;
    if (maxCoders !== undefined && done >= maxCoders) return true;
    if (agreement) return this.topAgreement(unitId) >= agreement.minAgree;
    return maxCoders === undefined && this.hasCoders(unitId);
  }

  /** Whether the unit has the coders it needs: `minCoders` finished it, or enough agreeing ones (`until`). Leases don't count. */
  hasCoders(unitId: number): boolean {
    if (!this.rule) return false;
    const { minCoders, agreement } = this.rule;
    if (this.codings.forUnit(unitId).size < minCoders) return false;
    return !agreement || this.topAgreement(unitId) >= agreement.minAgree;
  }

  status(now: number, routedCoders: number[]) {
    let completeUnits = 0;
    let fullUnits = 0;
    let startedUnits = 0;
    let leasedUnits = 0;
    let codings = 0;
    for (const unitId of this.units) {
      const coded = this.codings.forUnit(unitId);
      codings += coded.size;
      if (coded.size > 0) startedUnits++;
      if (this.activeLeases(unitId, now) > 0) leasedUnits++;
      const complete = this.rule
        ? this.hasCoders(unitId)
        : routedCoders.length > 0 && routedCoders.every((c) => coded.has(c));
      if (complete) completeUnits++;
      if (this.rule ? this.isFull(unitId) : complete) fullUnits++;
    }
    return {
      queue: this.queue,
      totalUnits: this.units.length,
      completeUnits,
      fullUnits,
      startedUnits,
      leasedUnits,
      codings,
    };
  }

  /**
   * Past others' leases, a unit takes one coder more than `maxCoders` at
   * most (finished and leased): when the queue runs out, every coder still
   * asking would otherwise lease the same last units.
   */
  private overLeased(unitId: number, leased: number): boolean {
    const maxCoders = this.rule?.maxCoders;
    return maxCoders !== undefined && this.codings.forUnit(unitId).size + leased > maxCoders;
  }

  private activeLeases(unitId: number, now: number): number {
    const unitLeases = this.leases.get(unitId);
    if (!unitLeases) return 0;
    let n = 0;
    for (const [sessionId, expires] of unitLeases) {
      // A lease ends when it expires or when its coder finished the unit.
      if (expires > now && !this.codings.has(sessionId, unitId)) n++;
      else unitLeases.delete(sessionId);
    }
    return n;
  }

  private topAgreement(unitId: number): number {
    const variable = this.rule?.agreement?.variable;
    if (!variable) return 0;
    const counts = new Map<string, number>();
    let top = 0;
    for (const keys of this.codings.forUnit(unitId).values()) {
      const key = own(keys, variable);
      if (key === null || key === undefined) continue;
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      top = Math.max(top, n);
    }
    return top;
  }

  /** How many more coders the unit needs right now: below `minCoders` (or agreement), within `maxCoders`, leases counted. */
  private openSlots(unitId: number, now: number): number {
    if (!this.rule) return 0;
    const { minCoders, maxCoders, agreement } = this.rule;
    const done = this.codings.forUnit(unitId).size;
    const needed = Math.max(minCoders - done, agreement ? agreement.minAgree - this.topAgreement(unitId) : 0);
    const cap = maxCoders === undefined ? Infinity : maxCoders - done;
    return Math.min(needed, cap) - this.activeLeases(unitId, now);
  }
}

/** The seeds of a random loop's orders: the loop's (the same for every coder) and the coder's own. */
export interface Shuffle {
  loop: number;
  coder: number;
}

/**
 * A queue's units in a random order that stays: each unit's place follows
 * from its id and the seed, so the order is the same after a restart, and
 * units added later fall in at random without moving the others.
 */
export function randomOrder(unitIds: readonly number[], seed: number): number[] {
  const place = new Map(unitIds.map((id) => [id, seededRandom(hashString(`${seed}:${id}`))()]));
  return [...unitIds].sort((a, b) => place.get(a)! - place.get(b)! || a - b);
}

/**
 * How far a coder may reach in a queue. `slots`: the queue's order
 * (`queueBest`): units that need more coders than they have or are
 * reserved for, then units below `maxCoders` (the normal case). `full`:
 * once there are none, any unit that isn't full (`isFull`), past other
 * coders' leases up to one coder more than `maxCoders`, so a coder only gets
 * nothing when every unit is full or taken. `pastMax`: a coder below `minUnits` also goes past
 * `maxCoders`: any unit coders don't agree on yet (`until`), or any unit
 * at all (without `until`).
 */
export type Reach = "slots" | "full" | "pastMax";

/** Where a loop's test units (overlap, practice, gold) go among the coder's own units (contracts `ResolvedPlacement`). */
export interface TestUnitPlacement {
  pool: UnitPool;
  placement: "before" | "after" | "spread" | "rate";
  /** `rate`: about one test unit per `every` own units. */
  every?: number;
  /** `rate`: test units left when the own units run out: at the `end`, or `drop` them. */
  rest?: "end" | "drop";
}

/** A small seeded random generator (mulberry32): the same sequence for the same seed. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A string as a number, for seeds. */
function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * At a rate: after how many own units the `index`-th test unit (0-based)
 * is due. After each own unit, the chance of a test unit is 1/`every`;
 * never more than 2 x `every` own units apart. Seeded per coder and pool,
 * so the schedule is the same on every request.
 */
function rateDue(index: number, every: number, seed: number): number {
  const random = seededRandom(seed);
  let position = 0;
  for (let i = 0; i <= index; i++) {
    let gap = 1;
    while (gap < 2 * every && random() >= 1 / every) gap++;
    position += gap;
  }
  return position;
}

/** A pool of the coder's own units (not test units), with the most and fewest units a coder gets from it. */
export interface MainPool {
  pool: UnitPool;
  maxUnits?: number;
  minUnits?: number;
}

/**
 * Picks the next unit for a coder in one unit_loop, from their own units
 * (`mains`, in turn: units drawn earlier, then the queues) and the test
 * units mixed in (`extras`: practice, overlap, gold, in that order of
 * precedence). `codings`: the coder's codings in this loop. Returns null
 * when the coder is done with the loop. A pool's `maxUnits` caps the units
 * a coder gets from it (not the test units). Without open slots in any
 * pool, a coder gets any unit that isn't full; below `minUnits`, also
 * units past `maxCoders` (`Reach`).
 *
 * `before` extras come first; `after` ones once the own units are done;
 * `spread` ones evenly among the units the coder is expected to get
 * (`maxUnits`, else the size of the pool). Test units left when the own
 * units run out come at the end.
 */
export function pickNext(
  mains: MainPool[],
  extras: TestUnitPlacement[],
  sessionId: number,
  codings: Codings,
  options: { order: "sequential" | "random"; seed: number; now: number },
): { pool: UnitPool; unitId: number } | null {
  // Resume a unit leased to this coder (they reloaded, or went back and forth).
  for (const { pool } of mains) {
    const held = pool.heldLease(sessionId);
    if (held !== undefined) return { pool, unitId: held };
  }
  const done = codings.doneBy(sessionId);
  const isOwn = (id: number) => !extras.some((e) => e.pool.has(id));
  const doneIn = (pool: UnitPool) => done.filter((id) => pool.has(id) && isOwn(id)).length;
  const doneOwn = done.filter(isOwn).length;
  const shuffle = options.order === "random" ? { loop: options.seed, coder: options.seed + sessionId } : null;
  const own = pickOwn(mains, doneIn, sessionId, options.now, shuffle);
  const expected = mains.reduce((n, m) => n + (m.maxUnits ?? m.pool.size), 0);
  let fallback: { pool: UnitPool; unitId: number } | null = null;
  for (const extra of extras) {
    const unitId = extra.pool.best(sessionId, options.now, shuffle);
    if (unitId === undefined) continue;
    // At a rate with `drop`: what is left when the own units run out isn't coded.
    const dropRest = extra.placement === "rate" && extra.rest === "drop";
    if (!dropRest) fallback ??= { pool: extra.pool, unitId };
    if ((own === null && !dropRest) || extra.placement === "before") return { pool: extra.pool, unitId };
    const doneExtra = done.filter((id) => extra.pool.has(id)).length;
    if (extra.placement === "rate" && own !== null) {
      const seed = hashString(`${options.seed}/${sessionId}/${extra.pool.set}`);
      if (doneOwn >= rateDue(doneExtra, extra.every ?? 10, seed)) return { pool: extra.pool, unitId };
    }
    if (extra.placement === "spread") {
      // The N own units are cut into M + 1 equal parts, and test unit j
      // (0-based) follows part j, i.e. comes after round((j + 1) * N / (M + 1)) own units.
      const due = Math.round(((doneExtra + 1) * expected) / (extra.pool.size + 1));
      if (doneOwn >= due) return { pool: extra.pool, unitId };
    }
  }
  return own ?? fallback;
}

/**
 * The coder's next own unit: the first pool with an open slot (`Reach`),
 * else the first with a unit that isn't full, else one past `maxCoders` in
 * a pool where the coder is below `minUnits`. Pools where the coder reached
 * `maxUnits` are skipped.
 */
function pickOwn(
  mains: MainPool[],
  doneIn: (pool: UnitPool) => number,
  sessionId: number,
  now: number,
  shuffle: Shuffle | null,
): { pool: UnitPool; unitId: number } | null {
  const open = mains.filter((m) => m.maxUnits === undefined || doneIn(m.pool) < m.maxUnits);
  for (const reach of ["slots", "full"] as const) {
    for (const { pool } of open) {
      const unitId = pool.best(sessionId, now, shuffle, { reach });
      if (unitId !== undefined) return { pool, unitId };
    }
  }
  for (const { pool, minUnits } of open) {
    if (minUnits === undefined || doneIn(pool) >= minUnits) continue;
    const unitId = pool.best(sessionId, now, shuffle, { reach: "pastMax" });
    if (unitId !== undefined) return { pool, unitId };
  }
  return null;
}
