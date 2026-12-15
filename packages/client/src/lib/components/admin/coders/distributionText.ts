import type { DeploymentStatus, Divide } from "@annotinder/contracts";

const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;
const has = (n: number) => (n === 1 ? "has" : "have");

/**
 * A queue's progress in words, by finished codings: "120 of 400 units have
 * at least 2 coders; 30 of them have 3, the most. 12 other units stopped."
 * The status counts stopped units as complete and full: here they are
 * named apart.
 */
export function queueProgressText(q: DeploymentStatus["sources"][number], divide: Divide): string {
  const max = divide.codersPerUnit?.max;
  const min = divide.codersPerUnit?.min ?? 1;
  const stopped = q.stoppedUnits;
  const complete = q.completeUnits - stopped;
  const full = q.fullUnits - stopped;
  const most = max !== undefined && max > min ? `; ${full} of them ${has(full)} ${max}, the most` : "";
  const others = stopped > 0 ? ` ${stopped} other unit${stopped === 1 ? "" : "s"} stopped.` : "";
  return `${complete} of ${q.totalUnits} units ${has(complete)} at least ${coders(min)}${most}.${others}`;
}
