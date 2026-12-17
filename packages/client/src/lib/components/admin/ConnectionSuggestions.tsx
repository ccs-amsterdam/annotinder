import type { ResearcherApi } from "../../api/httpResearcherApi";
import { knownMatches, type KnownPerson } from "../../admin/knownMatches";
import { useConnectionsQuery } from "../../admin/queries";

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
