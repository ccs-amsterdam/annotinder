import { loopTitle, type DeploymentStatus } from "@annotinder/contracts";
import { UnitPool, type Codings } from "./distribution.js";
import { codingsOf, type Deployed } from "./deployed.js";
import { poolUnits, queueCodings, routeOf, type Queue } from "./shares.js";
import type { Coding, Lease } from "./types.js";
import { loadStops, type UnitStops } from "./stops.js";

// A study's progress, for its researchers.

/** One row of the status, while it is gathered: a source's units and the coders routed to it. */
interface Row {
  loop: string;
  set: string;
  rule: UnitPool["rule"];
  unitIds: Set<number>;
  /** The shares added (coders with the same share have the same units: added once). */
  shares: Set<string>;
  coders: Set<number>;
  queue?: Queue;
  /** Test units (they ignore stop items). */
  test: boolean;
}

/**
 * Progress per source: per loop its shares and test units, and per queue
 * of divided units (under the first loop where a coder draws from it), from
 * every coder's codings, routing and leases.
 */
export async function deploymentStatus(d: Deployed): Promise<DeploymentStatus> {
  const now = d.options.now();
  const [rows, allCoders, leases, stops] = await Promise.all([
    d.store.listCodings({ withSession: true }),
    d.store.listCoders(),
    d.store.listLeases({}),
    loadStops(d),
  ]);
  const found = new Map<string, Row>();
  for (const [loop, info] of d.loops) {
    for (const coder of allCoders) {
      const route = coder.assignments[loop] ? routeOf(d, coder, info) : null;
      if (!route) continue;
      for (const pool of poolUnits(route)) {
        // Units drawn in earlier loops are each coder's own: one row for all of them
        const set = pool.set.replace(/^session \d+ in \S+/, "drawn in an earlier unit block");
        const key = pool.queue ? `queue ${pool.queue.key}` : `${loop}/${set}/${JSON.stringify(pool.rule)}`;
        let row = found.get(key);
        if (!row) {
          row = {
            loop,
            set,
            rule: pool.rule,
            unitIds: new Set(),
            shares: new Set(),
            coders: new Set(),
            queue: pool.queue,
            test: pool.test ?? false,
          };
          found.set(key, row);
        }
        row.coders.add(coder.sessionId);
        if (row.shares.has(pool.set)) continue;
        row.shares.add(pool.set);
        for (const id of pool.unitIds) row.unitIds.add(id);
      }
    }
  }
  return {
    deploymentId: d.id,
    version: d.spec.version,
    active: d.spec.active,
    coders: allCoders.length,
    sources: sourceRows(d, [...found.values()], { rows, leases, stops }, now),
  };
}

/** The status rows: a source's units counted once per loop (shares overlap: `a;b`, test units), in the first row that has them. */
function sourceRows(
  d: Deployed,
  found: Row[],
  { rows, leases, stops }: { rows: Coding[]; leases: Lease[]; stops: UnitStops | null },
  now: number,
): DeploymentStatus["sources"] {
  const listed = new Map<string, Set<number>>();
  const loopCodings = new Map<string, Codings>();
  return found.map((row) => {
    let codings: Codings;
    if (row.queue) codings = queueCodings(rows, row.queue);
    else {
      codings = loopCodings.get(row.loop) ?? codingsOf(rows.filter((r) => r.loop === row.loop));
      loopCodings.set(row.loop, codings);
    }
    const inLoop = listed.get(row.loop) ?? new Set<number>();
    listed.set(row.loop, inLoop);
    const unitIds = row.queue ? [...row.unitIds] : [...row.unitIds].filter((id) => !inLoop.has(id));
    if (!row.queue) for (const id of unitIds) inLoop.add(id);
    const pool = new UnitPool(row.set, unitIds, row.rule, codings);
    pool.loadLeases(
      leases.filter((l) => l.set === row.set).map((l) => ({ ...l, expires: new Date(l.expires).getTime() })),
    );
    const info = d.loops.get(row.loop)!;
    // A queue's coders are one group; elsewhere a unit counts as stopped for any group
    const session = row.queue ? Object.fromEntries(row.queue.values) : null;
    const stopped = (id: number) => !row.test && !!stops?.stoppedIn(row.loop, id, session);
    return {
      loop: row.loop,
      title: loopTitle(info.loop),
      set: row.set,
      ...pool.status(now, [...row.coders], stopped),
      coders: row.coders.size,
    };
  });
}
