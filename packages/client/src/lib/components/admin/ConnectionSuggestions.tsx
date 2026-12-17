import type { Connection } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { useConnectionsQuery } from "../../admin/queries";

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

/**
 * Suggestions while typing an address (Add coders, a study's team): people
 * the user did team studies with, by name and address, marked as known.
 */
export function ConnectionSuggestions({
  client,
  query,
  taken,
  onPick,
}: {
  client: ResearcherApi;
  query: string;
  taken: readonly string[];
  onPick: (person: KnownPerson) => void;
}) {
  const matches = knownMatches(useConnectionsQuery(client).data ?? [], query, taken);
  if (matches.length === 0) return null;
  return (
    <ul aria-label="People you know" className="flex flex-col rounded-md border border-border text-xs">
      {matches.map((c) => (
        <li key={c.userId}>
          <button
            type="button"
            className="flex w-full cursor-pointer items-baseline gap-2 px-2 py-1 text-left hover:bg-muted"
            onClick={() => onPick(c)}
          >
            <span className="font-medium">{c.name ?? c.email}</span>
            {c.name && <span className="text-muted-foreground">{c.email}</span>}
            <span className="ml-auto rounded-full bg-muted px-1.5 text-muted-foreground">known</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
