import { useState } from "react";
import { isEmail } from "@annotinder/contracts";
import { Loader2, UserPlus } from "lucide-react";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { codersToCreate, parseCoderIds } from "../../../../admin/parseCoders";
import { useCoderMutations } from "../../../../admin/queries";
import { unknownCodersText } from "../../../../admin/uploadUnits";
import { Button } from "@/components/ui/button";

/**
 * The coders a file's coder_set names that the study doesn't have: adds
 * them as expert coders, without an address or with their id as address
 * ("these are email addresses", as in Add coders). Ids that can't be
 * coders, or are taken, say why and add nothing.
 */
export function AddUnknownCoders({
  client,
  unknown,
  existing,
}: {
  client: ResearcherApi;
  unknown: readonly string[];
  /** The study's coders (all kinds): their ids and addresses are taken. */
  existing: readonly { coder: string; email: string | null }[];
}) {
  const { create } = useCoderMutations(client);
  const allEmails = unknown.every((id) => isEmail(id));
  const [idIsEmail, setIdIsEmail] = useState(false);
  const parsed = parseCoderIds(unknown, { idIsEmail: idIsEmail && allEmails, existing });
  const problems = parsed.filter((p) => p.error !== null);
  const body = codersToCreate(parsed);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="text-destructive">{unknownCodersText(unknown)}</p>
      {problems.map((p) => (
        <p key={p.line} className="text-xs text-destructive">
          {p.coder}: {p.error}
        </p>
      ))}
      {allEmails && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={idIsEmail}
            onChange={(e) => setIdIsEmail(e.target.checked)}
          />
          <span>
            These are email addresses
            <span className="block text-muted-foreground">
              Each address becomes the coder&apos;s id and the address they sign in with.
            </span>
          </span>
        </label>
      )}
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
