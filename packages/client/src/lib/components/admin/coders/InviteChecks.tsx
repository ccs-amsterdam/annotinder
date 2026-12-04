import { AlertTriangle, CircleAlert } from "lucide-react";
import {
  CODER_SET,
  coderInviteChecks,
  coderLabel,
  deployIssueText,
  listedCoders,
  type Invite,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, useSetGroupsQuery } from "../../../admin/queries";
import { columnValues } from "../../../design/assignment";

/**
 * What an invitation asks of the coders of the draft's coder set, as the
 * server checks it when the units are deployed (contracts
 * `coderInviteChecks`): coders without an email address where they sign in
 * (deploying is refused), and names that look like email addresses where
 * coders pick their name (a warning), naming those coders.
 */
export function InviteChecks({ client, invite }: { client: ResearcherApi; invite: Invite }) {
  const groups = useSetGroupsQuery(client).data;
  const coders = useCodersQuery(client).data?.coders;
  // Nothing to say before both are known: a coder not read yet would count as one without an address
  if (!groups || !coders) return null;
  const byId = new Map(coders.map((c) => [c.coder, c]));
  const assigned = columnValues(groups, CODER_SET).map((coder) => {
    const found = byId.get(coder);
    return { coder, known: found !== undefined, name: found?.name ?? coder, email: found?.email ?? null };
  });
  const issues = coderInviteChecks(invite, assigned);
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
      {issues.map((issue) =>
        issue.severity === "error" ? (
          <li key={issue.code} className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <span>
              {deployIssueText(issue)} {named(issue.coders)}
            </span>
          </li>
        ) : (
          <li key={issue.code} className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {deployIssueText(issue)} {named(issue.coders)}
            </span>
          </li>
        ),
      )}
    </ul>
  );
}
