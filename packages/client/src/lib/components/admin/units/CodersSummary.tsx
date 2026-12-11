import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { signedInCoders } from "../../../admin/join";
import { useCodersQuery, useDistributionQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";

/**
 * With a set per coder: the coders who can have one in a line, with the
 * way to the Coders page (where they are added, changed and followed).
 */
export function CodersSummary({ client, onOpenCoders }: { client: ResearcherApi; onOpenCoders: () => void }) {
  const ownSets = useDistributionQuery(client).data?.draft.mode === "own";
  const coders = useCodersQuery(client).data?.coders;
  if (!ownSets || !coders) return null;
  const signedIn = signedInCoders(coders);
  const withUnits = signedIn.filter((c) => (c.assignedDraft ?? 0) > 0).length;
  return (
    <p className="text-xs text-muted-foreground">
      {signedIn.length} coder{signedIn.length === 1 ? "" : "s"} who sign{signedIn.length === 1 ? "s" : ""} in,{" "}
      {withUnits} with units in the draft.{" "}
      <Button variant="link" className="h-auto p-0 text-xs" onClick={onOpenCoders}>
        Coders
      </Button>
    </p>
  );
}
