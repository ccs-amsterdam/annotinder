import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { unassignedText } from "../../../admin/codersTable";
import { useCodersQuery, useDistributionQuery } from "../../../admin/queries";

/**
 * Says how many units are in no coder's set (deployed, e.g. after a coder was
 * deleted, and in the draft), where coders get the units of their set (the
 * draft distribution, or a coder who is in). `children`:
 * what to do about it from this page (a button, a link).
 */
export function UnassignedNotice({ client, children }: { client: ResearcherApi; children?: ReactNode }) {
  const draftOwn = useDistributionQuery(client).data?.draft.mode === "own";
  const { unassigned, coders = [] } = useCodersQuery(client).data ?? {};
  const ownSets = draftOwn || coders.some((c) => c.distribution === "own");
  const text = unassigned ? unassignedText(unassigned, ownSets) : null;
  if (text === null) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-amber-500/50 bg-amber-500/10 p-2.5 text-sm"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{text}</span>
      {children}
    </div>
  );
}
