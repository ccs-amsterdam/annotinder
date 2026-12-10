import { CircleAlert } from "lucide-react";
import { coderInviteChecks, coderLabel, deployIssueText, listedCoders, type Invite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useSetCoders } from "../../../admin/queries";

/**
 * What an invitation asks of the coders with a coder set, as the
 * server checks it when the units are deployed (contracts
 * `coderInviteChecks`): coders without an email address (deploying is
 * refused), naming those coders.
 */
export function InviteChecks({ client, invite }: { client: ResearcherApi; invite: Invite }) {
  const coders = useSetCoders(client);
  if (!coders) return null;
  const byId = new Map(coders.map((c) => [c.coder, c]));
  const assigned = coders.map((c) => ({ coder: c.coder, known: true, email: c.email ?? null }));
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
      {issues.map((issue) => (
        <li key={issue.code} className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <span>
            {deployIssueText(issue)} {named(issue.coders)}
          </span>
        </li>
      ))}
    </ul>
  );
}
