import { CircleAlert } from "lucide-react";
import { CODER_SET, coderLabel, coderSetChecks, deployIssueText, listedCoders } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, useDistributionQuery, useSetGroupsQuery } from "../../../admin/queries";
import { columnValues } from "../../../design/assignment";

/**
 * What a set per coder asks of the coders of the draft's coder set, as the
 * server checks it when the units are deployed (contracts
 * `coderSetChecks`): coders linked to no account yet (a warning), naming
 * those coders. Nothing when coders get units another way.
 */
export function CoderSetChecks({ client }: { client: ResearcherApi }) {
  const ownSets = useDistributionQuery(client).data?.draft.mode === "own";
  const groups = useSetGroupsQuery(client).data;
  const coders = useCodersQuery(client).data?.coders;
  if (!ownSets || !groups || !coders) return null;
  const byId = new Map(coders.map((c) => [c.coder, c]));
  const assigned = columnValues(groups, CODER_SET).map((coder) => {
    const account = byId.get(coder)?.account;
    return { coder, linked: account ? account !== "none" : undefined };
  });
  const issues = coderSetChecks(assigned);
  if (issues.length === 0) return null;
  // The researcher's own screen: the coders by name (the issues have their ids)
  const named = (ids: string[] = []) => {
    const found = ids.flatMap((id) => {
      const c = byId.get(id);
      return c ? [coderLabel(c)] : [];
    });
    return found.length > 0 ? `Which: ${listedCoders(found)}.` : "";
  };
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {issues.map((issue) => (
        <li key={issue.code} className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {deployIssueText(issue)} {named(issue.coders)}
          </span>
        </li>
      ))}
    </ul>
  );
}
