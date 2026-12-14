import { describe, expect, it } from "vitest";
import { seededShuffle } from "@annotinder/contracts";
import {
  Codings,
  UnitPool,
  pickNext,
  randomOrder,
  type TestUnitPlacement,
  type SharedRule,
} from "../runtime/distribution.js";

const answer = (code: string) => ({ v: code });
/** A queue's rule, with the defaults of contracts `divideRule`. */
const shared = (rule: Partial<SharedRule> = {}): SharedRule => ({
  minCoders: 1,
  agreement: undefined,
  maxCoders: undefined,
  batchSize: undefined,
  leaseSeconds: 900,
  ...rule,
});

function setup() {
  const codings = new Codings();
  const pool = (unitIds: number[], rule: SharedRule | null = null, name = "set") =>
    new UnitPool(name, unitIds, rule, codings);
  /** Simulates a coder getting and finishing their next unit. */
  const codeNext = (
    main: UnitPool,
    sessionId: number,
    opts: {
      overlap?: TestUnitPlacement;
      order?: "sequential" | "random";
      maxUnits?: number;
      minUnits?: number;
      code?: string;
      now?: number;
    } = {},
  ) => {
    const now = opts.now ?? 0;
    const mains = [{ pool: main, maxUnits: opts.maxUnits, minUnits: opts.minUnits }];
    const next = pickNext(mains, opts.overlap ? [opts.overlap] : [], sessionId, codings, {
      order: opts.order ?? "sequential",
      seed: 0,
      now,
    });
    if (!next) return null;
    next.pool.take(sessionId, next.unitId, now);
    codings.record(sessionId, next.unitId, answer(opts.code ?? "x"));
    return next.unitId;
  };
  /** Every unit a coder gets, in order. */
  const codeAll = (main: UnitPool, sessionId: number, opts: Parameters<typeof codeNext>[2] = {}) => {
    const ids: number[] = [];
    for (let id = codeNext(main, sessionId, opts); id !== null; id = codeNext(main, sessionId, opts)) ids.push(id);
    return ids;
  };
  return { codings, pool, codeNext, codeAll };
}

describe("fixed pools", () => {
  it("give every coder every unit, in order", () => {
    const { pool, codeAll } = setup();
    const main = pool([1, 2, 3]);
    expect(codeAll(main, 1)).toEqual([1, 2, 3]);
    expect(codeAll(main, 2)).toEqual([1, 2, 3]);
  });

  it("shuffle per coder in random order, deterministically", () => {
    const ids = Array.from({ length: 20 }, (_, i) => i + 1);
    const run = (sessionId: number) => {
      const { pool, codeAll } = setup();
      return codeAll(pool(ids), sessionId, { order: "random" });
    };
    const order = run(1);
    expect(run(1)).toEqual(order);
    expect([...order].sort((x, y) => x - y)).toEqual(ids);
    expect(order).not.toEqual(ids);
  });
});

describe("overlap", () => {
  it("comes before or after the coder's own units", () => {
    const { pool, codeAll } = setup();
    const main = pool([1, 2, 3]);
    const overlap = pool([10, 11], null, "overlap");
    expect(codeAll(main, 1, { overlap: { pool: overlap, placement: "before" } })).toEqual([10, 11, 1, 2, 3]);
    expect(codeAll(main, 2, { overlap: { pool: overlap, placement: "after" } })).toEqual([1, 2, 3, 10, 11]);
  });

  it("is spread evenly through the coder's own units", () => {
    const { pool, codeAll } = setup();
    const overlap = pool([10, 11], null, "overlap");
    expect(codeAll(pool([1, 2, 3, 4, 5, 6, 7]), 1, { overlap: { pool: overlap, placement: "spread" } })).toEqual([
      1, 2, 10, 3, 4, 5, 11, 6, 7,
    ]);
  });

  it("spreads over maxUnits in a shared queue, and comes at the end if the coder gets fewer units", () => {
    const { pool, codeAll } = setup();
    const overlap = { pool: pool([10], null, "overlap"), placement: "spread" as const };
    // maxUnits 4: the overlap unit goes in the middle; maxUnits caps only the coder's own units.
    expect(codeAll(pool([1, 2, 3, 4, 5, 6], shared({ maxCoders: 1 })), 1, { overlap, maxUnits: 4 })).toEqual([
      1, 2, 10, 3, 4,
    ]);
    // Only one unit left in the queue: the overlap unit comes after it.
    const { pool: pool2, codeAll: codeAll2 } = setup();
    const overlap2 = { pool: pool2([10], null, "overlap"), placement: "spread" as const };
    expect(codeAll2(pool2([1], shared({ maxCoders: 1 })), 1, { overlap: overlap2, maxUnits: 4 })).toEqual([1, 10]);
  });

  it("comes at a rate: about one in `every`, never more than 2 x every apart, the same per coder on every request", () => {
    const own = Array.from({ length: 60 }, (_, i) => i + 1);
    const special = [101, 102, 103, 104, 105];
    const run = (sessionId: number, rest: "end" | "drop") => {
      const { pool, codeAll } = setup();
      return codeAll(pool(own), sessionId, {
        overlap: { pool: pool(special, null, "overlap"), placement: "rate", every: 10, rest },
      });
    };
    const a = run(1, "end");
    expect(a).toEqual(run(1, "end")); // deterministic per coder
    expect(a.filter((id) => id > 100)).toEqual(special); // all of them, in order
    // Gaps of own units before each test unit: at least 1, at most 2 x every
    let gap = 0;
    for (const id of a) {
      if (id > 100) {
        expect(gap).toBeGreaterThanOrEqual(1);
        expect(gap).toBeLessThanOrEqual(20);
        gap = 0;
      } else gap++;
    }
    // Another coder gets another schedule
    expect(run(2, "end")).not.toEqual(a);
    // Few own units: the rest comes at the end, or is dropped
    const { pool, codeAll } = setup();
    const short = codeAll(pool([1, 2]), 1, {
      overlap: { pool: pool(special, null, "overlap"), placement: "rate", every: 10, rest: "end" },
    });
    expect(short.filter((id) => id > 100)).toEqual(special);
    expect(short.filter((id) => id <= 100)).toEqual([1, 2]);
    const s2 = setup();
    const dropped = s2.codeAll(s2.pool([1, 2]), 1, {
      overlap: { pool: s2.pool(special, null, "overlap"), placement: "rate", every: 10, rest: "drop" },
    });
    expect(dropped.filter((id) => id > 100).length).toBeLessThan(special.length);
    expect(dropped.filter((id) => id <= 100)).toEqual([1, 2]);
  });

  it("skips units the coder already did in their own set", () => {
    const { pool, codeAll } = setup();
    expect(codeAll(pool([1, 2]), 1, { overlap: { pool: pool([2, 3], null, "overlap"), placement: "after" } })).toEqual([
      1, 2, 3,
    ]);
  });
});

describe("shared queues", () => {
  it("stop handing out a unit once minCoders finished it", () => {
    const { pool, codeNext } = setup();
    const main = pool([1, 2], shared({ minCoders: 2 }));
    expect(codeNext(main, 1)).toBe(1);
    expect(codeNext(main, 2)).toBe(2); // least-coded first
    expect(codeNext(main, 3)).toBe(1);
    expect(main.hasCoders(1)).toBe(true);
  });

  it("respect maxUnits per coder", () => {
    const { pool, codeAll } = setup();
    expect(codeAll(pool([1, 2, 3, 4], shared({ minCoders: 2 })), 1, { maxUnits: 3 })).toEqual([1, 2, 3]);
  });

  it("count leases against open slots; past them only when no unit has a free slot, until full", () => {
    const { codings, pool } = setup();
    const p = pool([1, 2], shared({ leaseSeconds: 10 }));
    const next = (coder: number, now: number) => {
      const n = pickNext([{ pool: p }], [], coder, codings, { order: "sequential", seed: 0, now });
      if (n) p.take(coder, n.unitId, now);
      return n?.unitId ?? null;
    };
    expect(next(1, 0)).toBe(1);
    expect(next(2, 0)).toBe(2);
    // Both reserved, neither coded: coder 3 isn't left without work
    expect(next(3, 0)).toBe(1);
    // Once both are coded (one coder each, no maxCoders), they are full
    codings.record(1, 1, answer("x"));
    codings.record(2, 2, answer("x"));
    expect(next(4, 0)).toBeNull();
  });

  it("past others' leases, a unit takes at most one coder more than maxCoders", () => {
    const { codings, pool } = setup();
    const p = pool([1], shared({ minCoders: 2, maxCoders: 2 }));
    const next = (coder: number) => {
      const n = pickNext([{ pool: p }], [], coder, codings, { order: "sequential", seed: 0, now: 0 });
      if (n) p.take(coder, n.unitId, 0);
      return n?.unitId ?? null;
    };
    expect([next(1), next(2), next(3)]).toEqual([1, 1, 1]);
    // The queue ran out: the next coders don't all lease the last unit
    expect(next(4)).toBeNull();
  });

  it("resume a coder's own lease", () => {
    const { codings, pool } = setup();
    const p = pool([1, 2], shared());
    const first = pickNext([{ pool: p }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })!;
    p.take(1, first.unitId, 0);
    expect(pickNext([{ pool: p }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })?.unitId).toBe(
      first.unitId,
    );
  });

  it("keep coding until enough coders agree, up to maxCoders", () => {
    const { pool, codeNext } = setup();
    const main = pool(
      [1, 2],
      shared({ minCoders: 2, maxCoders: 3, agreement: { variable: "v", minAgree: 2 }, batchSize: 1 }),
    );
    expect(codeNext(main, 1, { code: "yes" })).toBe(1);
    expect(codeNext(main, 2, { code: "no" })).toBe(1);
    expect(main.hasCoders(1)).toBe(false);
    expect(codeNext(main, 3, { code: "yes" })).toBe(1);
    expect(main.hasCoders(1)).toBe(true);
    expect(codeNext(main, 4)).toBe(2);

    const { pool: pool2, codeNext: codeNext2 } = setup();
    const gaveUp = pool2([1], shared({ minCoders: 2, maxCoders: 2, agreement: { variable: "v", minAgree: 2 } }));
    codeNext2(gaveUp, 1, { code: "a" });
    codeNext2(gaveUp, 2, { code: "b" });
    expect(gaveUp.isFull(1)).toBe(true);
  });

  it("random prefers the least-coded unit", () => {
    const { pool, codings } = setup();
    codings.record(9, 1, answer("x"));
    const p = pool([1, 2], shared({ minCoders: 3 }));
    expect(pickNext([{ pool: p }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })?.unitId).toBe(2);
  });

  it("a queue's random order stays: the same for the same units, and units added fall in without moving the others", () => {
    const ids = Array.from({ length: 50 }, (_, i) => i + 1);
    const order = randomOrder(ids, 7);
    expect(order).not.toEqual(ids);
    expect([...order].sort((a, b) => a - b)).toEqual(ids);
    expect(randomOrder([...ids].reverse(), 7)).toEqual(order);
    expect(randomOrder(ids, 8)).not.toEqual(order);
    const more = randomOrder([...ids, 51, 52, 53], 7);
    expect(more.filter((id) => id <= 50)).toEqual(order);
  });

  it("batch hands out a rolling window of units that aren't done, least coded first", () => {
    const { pool, codeNext } = setup();
    // Two coders per unit, batches of 2: unit 3 waits until unit 1 is done
    const main = pool([1, 2, 3, 4], shared({ minCoders: 2, batchSize: 2 }));
    expect([codeNext(main, 1), codeNext(main, 2), codeNext(main, 3)]).toEqual([1, 2, 1]);
    // Unit 1 is done and makes room: the window is 2 and 3, and 3 is the least coded
    expect([codeNext(main, 4), codeNext(main, 5)]).toEqual([3, 2]);
    // Unit 2 is done: the window is 3 and 4
    expect([codeNext(main, 6), codeNext(main, 7), codeNext(main, 8)]).toEqual([4, 3, 4]);
    expect([1, 2, 3, 4].every((id) => main.hasCoders(id))).toBe(true);
  });

  it("batch gives a coder who can start nothing in the window the first unit past it", () => {
    const { pool, codeNext } = setup();
    const main = pool([1, 2, 3, 4], shared({ minCoders: 3, batchSize: 2 }));
    expect([codeNext(main, 1), codeNext(main, 1)]).toEqual([1, 2]);
    // Coder 1 coded the whole window: unit 3 next, while coder 2 stays in the window
    expect(codeNext(main, 1)).toBe(3);
    expect(codeNext(main, 2)).toBe(1);
  });

  it("batch shares one window among the coders of a random loop", () => {
    const { codings, pool } = setup();
    const ids = [1, 2, 3, 4, 5, 6, 7, 8];
    const main = pool(ids, shared({ minCoders: 2, batchSize: 2 }));
    const loopOrder = seededShuffle(ids, 0);
    const leased = new Map<number, number>();
    // Coders take a unit each without finishing it: each gets one of the first two in the loop's order that
    // still need a coder (leases count), whatever their own order
    for (const sessionId of [1, 2, 3, 4, 5, 6]) {
      const window = loopOrder.filter((id) => (leased.get(id) ?? 0) < 2).slice(0, 2);
      const next = pickNext([{ pool: main }], [], sessionId, codings, { order: "random", seed: 0, now: 0 })!;
      expect(window).toContain(next.unitId);
      main.take(sessionId, next.unitId, 0);
      leased.set(next.unitId, (leased.get(next.unitId) ?? 0) + 1);
    }
    expect(Math.max(...leased.values())).toBe(2);
  });

  it("hand out units up to maxCoders past others' leases, least coded first, and past maxCoders below minUnits", () => {
    const { codings, pool, codeAll } = setup();
    // One coder per unit is enough, at most 1: full once coded
    const main = pool([1, 2, 3], shared({ maxCoders: 1 }));
    expect(codeAll(main, 1, { maxUnits: 2 })).toEqual([1, 2]);
    expect(codeAll(main, 2)).toEqual([3]);
    // Below minUnits, past maxCoders: the least coded (all equal), in order
    expect(codeAll(main, 3, { minUnits: 2 })).toEqual([1, 2]);

    // One coder needed, up to 2: past the first coder only when no unit needs one
    const two = pool([4, 5, 6], shared({ minCoders: 1, maxCoders: 2 }));
    codings.record(7, 4, answer("x"));
    codings.record(8, 4, answer("x")); // unit 4 full
    codings.record(7, 5, answer("x")); // unit 5 enough, not full
    two.take(9, 6, 0); // unit 6 reserved
    const next = () =>
      pickNext([{ pool: two }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })?.unitId ?? null;
    // Unit 5 (1 coding) and 6 (1 lease) equally loaded: the first
    expect(next()).toBe(5);

    // Agreement: past maxCoders below minUnits only where coders don't agree yet
    const agree = pool([10, 11], shared({ minCoders: 2, maxCoders: 2, agreement: { variable: "v", minAgree: 2 } }));
    codings.record(7, 10, answer("a"));
    codings.record(8, 10, answer("a")); // agreed
    codings.record(7, 11, answer("a"));
    codings.record(8, 11, answer("b")); // full without agreement
    const pick = (minUnits?: number) =>
      pickNext([{ pool: agree, minUnits }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })?.unitId ?? null;
    expect(pick()).toBeNull();
    expect(pick(1)).toBe(11);
  });

  it("order: the window's units below min first, least coded first, then past the window, then up to max", () => {
    const { codings, pool, codeNext } = setup();
    const main = pool([1, 2, 3, 4], shared({ minCoders: 2, maxCoders: 3, batchSize: 2 }));
    codings.record(9, 1, answer("x"));
    // The window is units 1 and 2: 2 is the least coded
    expect(codeNext(main, 1)).toBe(2);
    // Coder 1 coded 2; 1 is in the window
    expect(codeNext(main, 1)).toBe(1);
    // Unit 1 has its 2 coders: the window is 2 and 3, and coder 1 coded 2: unit 3
    expect(codeNext(main, 1)).toBe(3);
    // Coder 1 has no unit in the window (2, 3) left: the next unit below min past it
    expect(codeNext(main, 1)).toBe(4);
    for (const sessionId of [2, 3, 4]) codeNext(main, sessionId);
    expect([1, 2, 3, 4].map((id) => codings.forUnit(id).size)).toEqual([2, 2, 2, 2]);
    // Every unit has min: the second round, up to max, the least coded first
    expect([codeNext(main, 5), codeNext(main, 5), codeNext(main, 6)]).toEqual([1, 2, 3]);
    expect([codeNext(main, 7), codeNext(main, 8)]).toEqual([4, null]);
    expect([1, 2, 3, 4].every((id) => main.isFull(id))).toBe(true);
  });

  it("order: without max, min is also the limit; with until, a unit whose coders agree is done", () => {
    const { pool, codeNext } = setup();
    const main = pool([1, 2], shared({ minCoders: 1 }));
    expect([codeNext(main, 1), codeNext(main, 2), codeNext(main, 3)]).toEqual([1, 2, null]);
    const agree = pool([3], shared({ minCoders: 2, maxCoders: 4, agreement: { variable: "v", minAgree: 2 } }));
    expect([codeNext(agree, 1, { code: "a" }), codeNext(agree, 2, { code: "a" })]).toEqual([3, 3]);
    expect(codeNext(agree, 3)).toBeNull();
  });

  it("order: an empty batch size is one window of all units: every unit once before any gets a second", () => {
    const { pool, codeNext } = setup();
    const main = pool([1, 2, 3], shared({ minCoders: 2, maxCoders: 2 }));
    expect([1, 2, 3, 4, 5, 6].map((sessionId) => codeNext(main, sessionId))).toEqual([1, 2, 3, 1, 2, 3]);
  });

  it("order: a unit whose lease runs out needs coders again and is back in the window, first", () => {
    const { codings, pool } = setup();
    const main = pool([1, 2, 3], shared({ minCoders: 1, batchSize: 1, leaseSeconds: 10 }));
    const next = (sessionId: number, now: number) => {
      const n = pickNext([{ pool: main }], [], sessionId, codings, { order: "sequential", seed: 0, now });
      if (n) main.take(sessionId, n.unitId, now);
      return n?.unitId ?? null;
    };
    expect(next(1, 0)).toBe(1);
    // Unit 1 is leased: it has its one coder, so the window is unit 2
    expect(next(2, 5_000)).toBe(2);
    // Coder 1 left without finishing: after 10 seconds unit 1 is back, before unit 3
    expect(next(3, 12_000)).toBe(1);
    expect(next(4, 12_000)).toBe(3);
  });

  it("order: a coder keeps a unit leased in the second round, also once others gave it its min", () => {
    const { codings, pool } = setup();
    const main = pool([1], shared({ minCoders: 1, maxCoders: 3 }));
    codings.record(9, 1, answer("x"));
    const first = pickNext([{ pool: main }], [], 1, codings, { order: "sequential", seed: 0, now: 0 })!;
    main.take(1, first.unitId, 0);
    codings.record(8, 1, answer("x"));
    expect(main.heldLease(1)).toBe(1);
    codings.record(7, 1, answer("x"));
    // Full: the lease goes
    expect(main.heldLease(1)).toBeUndefined();
  });

  it("with an overlap: one coder per unit plus a shared reliability set", () => {
    const { pool, codeAll } = setup();
    const main = pool([1, 2, 3, 4], shared({ maxCoders: 1 }), "pool");
    const overlap = { pool: pool([10], null, "overlap"), placement: "after" as const };
    expect(codeAll(main, 1, { overlap, maxUnits: 3 })).toEqual([1, 2, 3, 10]);
    expect(codeAll(main, 2, { overlap })).toEqual([4, 10]);
  });
});
