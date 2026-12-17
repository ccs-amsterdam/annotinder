import { useState } from "react";
import type { Connection } from "@annotinder/contracts";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { chipClass } from "@/components/ui/chip-class";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useConnectionsQuery } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { ConnectionRow } from "./ConnectionRow";

/**
 * Connections (`/research/connections`, from the account menu): the people
 * the user did team studies with, with the user's own private tags. A name
 * and address show only while the other person lets them be seen
 * (docs/coder-identity.md "Connections").
 */
export function ConnectionsPage({ client, onBack }: { client: ResearcherApi; onBack: () => void }) {
  const query = useConnectionsQuery(client);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const connections = query.data ?? [];
  const tags = [...new Set(connections.flatMap((c) => c.tags))].sort();
  const shown = connections.filter((c) => matches(c, search) && (!tag || c.tags.includes(tag)));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="h-4 w-4" /> All studies
        </Button>
        <h1 className="flex items-center gap-1.5 text-2xl font-bold tracking-tight">
          Connections{" "}
          <HelpButton topic="working-together#connections" label="Help: connections">
            People you did team studies with. Your tags are for you only.
          </HelpButton>
        </h1>
      </div>
      <Input
        type="search"
        placeholder="Search"
        aria-label="Search connections"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Filter by tag">
          {tags.map((t) => (
            <button key={t} type="button" className={chipClass(tag === t)} onClick={() => setTag(tag === t ? null : t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {query.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : connections.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No connections yet. You get one with each coder who joins your team studies, and with the other researchers.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {shown.map((c) => (
            <ConnectionRow key={c.userId} client={client} connection={c} />
          ))}
        </ul>
      )}
    </div>
  );
}

function matches(c: Connection, search: string): boolean {
  const s = search.trim().toLowerCase();
  if (!s) return true;
  return [c.name, c.email, String(c.userId), ...c.tags].some((v) => v?.toLowerCase().includes(s));
}
