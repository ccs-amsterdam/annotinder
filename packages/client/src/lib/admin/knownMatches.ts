import type { Connection } from "@annotinder/contracts";

/** A connection whose address the user may see: one to suggest. */
export type KnownPerson = Connection & { email: string };

/** The user's connections whose address they may see and that match `query` (name or address), not in `taken`. */
export function knownMatches(
  connections: readonly Connection[],
  query: string,
  taken: readonly string[],
): KnownPerson[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const exclude = new Set(taken.map((t) => t.toLowerCase()));
  return connections
    .filter((c): c is KnownPerson => c.email !== null && !exclude.has(c.email.toLowerCase()))
    .filter((c) => c.email.toLowerCase().includes(q) || !!c.name?.toLowerCase().includes(q))
    .slice(0, 5);
}
