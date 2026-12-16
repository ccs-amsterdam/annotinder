import { Loader2, UserPlus } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { codersToCreate, parseCoderEmails } from "../../../admin/parseCoders";
import { useCoderMutations } from "../../../admin/queries";
import { unknownCodersText } from "../../../admin/setsFromColumn";
import { Button } from "@/components/ui/button";

/**
 * The email addresses a column made into the coder set (or an imported
 * assignment) names that the study has no coder for: adds them as coders (without a name: they get
 * their login's). A value that isn't an address says so and adds nothing.
 * Once added, the column's values find them.
 */
export function AddUnknownCoders({
  client,
  unknown,
  existing,
  message = unknownCodersText(unknown),
}: {
  client: ResearcherApi;
  unknown: readonly string[];
  /** What is wrong (default: the coder set column's addresses). */
  message?: string;
  /** The study's coders (all kinds): their addresses are taken. */
  existing: readonly { email?: string | null }[];
}) {
  const { create } = useCoderMutations(client);
  const parsed = parseCoderEmails(unknown, existing);
  const problems = parsed.filter((p) => p.error !== null);
  const body = codersToCreate(parsed);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="text-destructive">{message}</p>
      {problems.map((p) => (
        <p key={p.line} className="text-xs text-destructive">
          {p.email}: {p.error}
        </p>
      ))}
      {create.isError && <p className="text-xs text-destructive">{create.error.message}</p>}
      <div>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={body === null || create.isPending}
          onClick={() => body && create.mutate(body)}
        >
          {create.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
          Add {unknown.length === 1 ? "this coder" : `these ${unknown.length} coders`}
        </Button>
      </div>
    </div>
  );
}
