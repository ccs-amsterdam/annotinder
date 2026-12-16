import { z } from "zod";
import { seededShuffle } from "./sets.js";
import { MAX_CODERS_PER_REQUEST } from "./coder.js";

// A team's units as the researchers assign them (distribution `own`): each
// coder's set in the draft's `coder_set`. The Coders page changes how many
// uncoded units a coder has (+n: units that can still go to them; −n: units
// they haven't coded), and the server applies the same changes
// (`POST /study/:studyId/coders/assign`). A unit never gets more coders
// than the coders per unit by it. Test units are not assigned.

/** One coder's change: `units` > 0 adds that many units, < 0 takes that many uncoded units away. */
export const CoderUnitsChangeSchema = z.object({
  coder: z.string().min(1),
  units: z
    .number()
    .int()
    .refine((n) => n !== 0, "A change of 0 units"),
});
export type CoderUnitsChange = z.infer<typeof CoderUnitsChangeSchema>;

/**
 * Body of `POST /study/:studyId/coders/assign`: per coder, units added or
 * taken away, applied together to the draft's coder set (all or nothing).
 */
export const CoderUnitsAssignSchema = z.object({
  changes: z.array(CoderUnitsChangeSchema).min(1).max(MAX_CODERS_PER_REQUEST),
});
export type CoderUnitsAssign = z.infer<typeof CoderUnitsAssignSchema>;

/** One row of an imported assignment: the unit (its id in the units), its coder's email address, and optionally its place in the coder's units. */
export const AssignmentRowSchema = z.object({
  id: z.string().min(1).max(1000),
  email: z.string().min(1).max(320),
  order: z.number().int().positive().optional(),
});
export type AssignmentRow = z.infer<typeof AssignmentRowSchema>;

/**
 * Body of `POST /study/:studyId/coders/assignments`: "Import assignments",
 * a file with `id`, `email` and optionally `order`. It replaces the
 * draft's coder set; a coder's set is ordered when their rows have an
 * order (all or none).
 */
export const AssignmentsImportSchema = z.object({ rows: z.array(AssignmentRowSchema).min(1).max(1_000_000) });
export type AssignmentsImport = z.infer<typeof AssignmentsImportSchema>;

/** What an assignment starts from. */
export interface AssignInput {
  /** The units coders can be assigned: the draft's units that aren't test units. */
  units: readonly number[];
  /** The coders (who sign in), each with the units of their set in the draft's coder set. */
  sets: ReadonlyMap<string, readonly number[]>;
  /** Per coder, the units they coded. */
  coded: ReadonlyMap<string, readonly number[]>;
  /** The most coders a unit gets by assigning. */
  perUnit: number;
  /** Which of equally good units go first (seeded: the same every time). */
  seed?: number;
}

/** A row of the Coders page's table: the units with this many coders, unassigned (none yet), assigned and done (every coder of it coded it). */
export interface AssignRow {
  coders: number;
  unassigned: number;
  assigned: number;
  done: number;
}

/** "Distribute units": the same number of new units each (`evenly`), or first to the coders with the fewest uncoded units (`fewest`). */
export type DistributeWay = "evenly" | "fewest";

/**
 * The coders' sets while they change: per unit how many coders it has,
 * kept in levels (0 to `perUnit` − 1 coders) so finding a unit for a coder
 * stays quick.
 */
export class Assignment {
  private readonly sets: Map<string, Set<number>>;
  private readonly coded: Map<string, Set<number>>;
  private readonly count = new Map<number, number>();
  /** Per number of coders below `perUnit`, the units with that many, in the seeded order. */
  private readonly levels: Set<number>[];
  private readonly order: Map<number, number>;
  readonly perUnit: number;

  constructor(input: AssignInput) {
    this.perUnit = Math.max(1, Math.floor(input.perUnit));
    const units = seededShuffle([...input.units], input.seed ?? 0);
    this.order = new Map(units.map((u, i) => [u, i]));
    this.sets = new Map([...input.sets].map(([coder, ids]) => [coder, new Set(ids)]));
    this.coded = new Map([...input.coded].map(([coder, ids]) => [coder, new Set(ids)]));
    for (const unit of units) this.count.set(unit, 0);
    for (const ids of this.sets.values())
      for (const unit of ids) if (this.count.has(unit)) this.count.set(unit, this.count.get(unit)! + 1);
    this.levels = Array.from({ length: this.perUnit }, () => new Set<number>());
    for (const unit of units) this.levels[this.count.get(unit)!]?.add(unit);
  }

  /** The coders, in the order given. */
  get coders(): string[] {
    return [...this.sets.keys()];
  }

  /** The units in the coder's set they haven't coded (test units aside). */
  uncoded(coder: string): number {
    let n = 0;
    for (const unit of this.sets.get(coder) ?? []) if (this.count.has(unit) && !this.isCoded(coder, unit)) n++;
    return n;
  }

  /** How many units can still go to the coder: not theirs yet, with fewer coders than `perUnit`. */
  room(coder: string): number {
    const mine = this.sets.get(coder);
    if (!mine) return 0;
    let n = 0;
    for (const level of this.levels) for (const unit of level) if (!mine.has(unit)) n++;
    return n;
  }

  /** Whether a unit can still go to the coder (`room` > 0, without counting them all). */
  canAdd(coder: string): boolean {
    return this.nextFor(coder) !== undefined;
  }

  /** Takes up to `n` uncoded units from the coder, those with the most coders first; returns how many it took. */
  remove(coder: string, n: number): number {
    const mine = this.sets.get(coder);
    if (!mine) return 0;
    const uncoded = [...mine].filter((u) => this.count.has(u) && !this.isCoded(coder, u));
    uncoded.sort((a, b) => this.count.get(b)! - this.count.get(a)! || this.order.get(b)! - this.order.get(a)!);
    const taken = uncoded.slice(0, Math.max(0, n));
    for (const unit of taken) {
      mine.delete(unit);
      this.move(unit, -1);
    }
    return taken.length;
  }

  /**
   * Applies the changes: first every coder's units taken away, then units
   * added, one per coder in turn, so coders share the units that are
   * left. Returns the coders whose change didn't fit whole (unknown coders
   * too).
   */
  apply(changes: readonly CoderUnitsChange[]): string[] {
    const short = new Set<string>();
    for (const { coder, units } of changes) {
      if (!this.sets.has(coder)) short.add(coder);
      else if (units < 0 && this.remove(coder, -units) < -units) short.add(coder);
    }
    const left = new Map(changes.filter((c) => c.units > 0 && this.sets.has(c.coder)).map((c) => [c.coder, c.units]));
    while (left.size > 0) {
      for (const [coder, n] of left) {
        if (!this.addOne(coder)) {
          short.add(coder);
          left.delete(coder);
        } else if (n === 1) left.delete(coder);
        else left.set(coder, n - 1);
      }
    }
    return [...short];
  }

  /**
   * "Distribute units over coders": each of these units, in the order
   * given, to the coders (of `coders`) it still needs, up to `perUnit`.
   * With `stratum` (per unit, e.g. its values in some columns) a unit goes
   * to the coder with the fewest units of its stratum from this
   * distribution, then (and without it, only) the way chosen
   * (`DistributeWay`). Test units and units a coder has already are
   * skipped. Returns how many units each coder got.
   */
  distribute(
    units: readonly number[],
    coders: readonly string[],
    way: DistributeWay,
    stratum?: (unit: number) => string,
  ): Map<string, number> {
    const got = new Map(coders.filter((c) => this.sets.has(c)).map((c) => [c, 0]));
    const uncoded = new Map([...got.keys()].map((c) => [c, this.uncoded(c)]));
    const inStratum = new Map<string, number>();
    const key = (coder: string, unit: number) => `${coder}\n${stratum?.(unit) ?? ""}`;
    const score = (coder: string, unit: number) => [
      stratum ? (inStratum.get(key(coder, unit)) ?? 0) : 0,
      way === "evenly" ? got.get(coder)! : uncoded.get(coder)!,
    ];
    for (const unit of units) {
      if (!this.count.has(unit)) continue;
      while (this.count.get(unit)! < this.perUnit) {
        const coder = best(
          [...got.keys()].filter((c) => !this.sets.get(c)!.has(unit)),
          (c) => score(c, unit),
        );
        if (coder === undefined) break;
        this.sets.get(coder)!.add(unit);
        this.move(unit, 1);
        got.set(coder, got.get(coder)! + 1);
        uncoded.set(coder, uncoded.get(coder)! + 1);
        inStratum.set(key(coder, unit), (inStratum.get(key(coder, unit)) ?? 0) + 1);
      }
    }
    return got;
  }

  /** The coders' sets, as the coder set's sets (named by coder id; units in the sets' order). */
  coderSets(): { name: string; unitIds: number[] }[] {
    return [...this.sets].map(([name, ids]) => ({ name, unitIds: [...ids] }));
  }

  /** The table's rows (`AssignRow`): 0 coders to `perUnit`, or more where units have more. */
  rows(): AssignRow[] {
    const most = Math.max(this.perUnit, ...this.count.values());
    const rows: AssignRow[] = Array.from({ length: most + 1 }, (_, coders) => ({
      coders,
      unassigned: 0,
      assigned: 0,
      done: 0,
    }));
    const doneBy = new Map<number, number>();
    for (const [coder, ids] of this.sets)
      for (const unit of ids)
        if (this.count.has(unit) && this.isCoded(coder, unit)) doneBy.set(unit, (doneBy.get(unit) ?? 0) + 1);
    for (const [unit, n] of this.count) {
      const row = rows[n]!;
      if (n === 0) row.unassigned++;
      else if ((doneBy.get(unit) ?? 0) === n) row.done++;
      else row.assigned++;
    }
    return rows;
  }

  private isCoded(coder: string, unit: number): boolean {
    return this.coded.get(coder)?.has(unit) ?? false;
  }

  /** The first unit with the fewest coders that can go to the coder. */
  private nextFor(coder: string): number | undefined {
    const mine = this.sets.get(coder);
    if (!mine) return undefined;
    for (const level of this.levels) for (const unit of level) if (!mine.has(unit)) return unit;
    return undefined;
  }

  private addOne(coder: string): boolean {
    const unit = this.nextFor(coder);
    if (unit === undefined) return false;
    this.sets.get(coder)!.add(unit);
    this.move(unit, 1);
    return true;
  }

  /** A unit got a coder more (`by` 1) or less (−1): it moves to its new level. */
  private move(unit: number, by: 1 | -1): void {
    const before = this.count.get(unit)!;
    this.count.set(unit, before + by);
    this.levels[before]?.delete(unit);
    this.levels[before + by]?.add(unit);
  }
}

/** Of these coders, the one with the lowest score (compared number by number; the first of equals). */
function best(coders: readonly string[], score: (coder: string) => number[]): string | undefined {
  let found: string | undefined;
  let lowest: number[] = [];
  for (const coder of coders) {
    const s = score(coder);
    if (found === undefined || lower(s, lowest)) [found, lowest] = [coder, s];
  }
  return found;
}

const lower = (a: number[], b: number[]) => {
  const i = a.findIndex((x, j) => x !== b[j]);
  return i >= 0 && a[i]! < b[i]!;
};
