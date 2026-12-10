import { Rocket } from "lucide-react";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { usePendingParts } from "../../admin/pendingParts";
import { Button } from "@/components/ui/button";

/**
 * Everything is a draft until deployed (docs/architecture.md §8.4): when a
 * deployed study's drafts differ from what coders get, says what differs,
 * with the way to the Deploy page.
 */
export function PendingDeployBar({ client, onOpenDeploy }: { client: ResearcherApi; onOpenDeploy: () => void }) {
  const parts = usePendingParts(client);
  if (parts.length === 0) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-sm"
    >
      <span>
        <strong>Not deployed yet:</strong> {parts.join("; ")}.
      </span>
      <Button size="sm" className="ml-auto h-7" onClick={onOpenDeploy}>
        <Rocket className="mr-1.5 h-4 w-4" /> Review and deploy
      </Button>
    </div>
  );
}
