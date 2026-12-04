import { useState } from "react";
import { isEmail } from "@annotinder/contracts";
import { Loader2, UserPlus } from "lucide-react";
import type { ResearcherApi } from "../../../../api/httpResearcherApi";
import { codersToCreate, parseCoderNames } from "../../../../admin/parseCoders";
import { useCoderMutations } from "../../../../admin/queries";
import { unknownCodersText } from "../../../../admin/uploadUnits";
import { Button } from "@/components/ui/button";

/**
 * The coders a file's coder_set names that the study doesn't have: adds
 * them as expert coders by name, without an address; or ("these are email
 * addresses", as in Add coders) with the value as address and a shortened
 * form of it as name. Values that can't be names, or are taken, say why and
 * add nothing. Once added, the file's values find them (by address or name).
 */
export function AddUnknownCoders({
  client,
  unknown,
  existing,
}: {
  client: ResearcherApi;
  unknown: readonly string[];
  /** The study's coders (all kinds): their names and addresses are taken. */
  existing: readonly { name?: string | null; email?: string | null }[];
}) {
  const { create } = useCoderMutations(client);
  const allEmails = unknown.every((id) => isEmail(id));
  const [emailsOnly, setEmailsOnly] = useState(false);
  const parsed = parseCoderNames(unknown, { emailsOnly: emailsOnly && allEmails, existing });
  const problems = parsed.filter((p) => p.error !== null);
  const body = codersToCreate(parsed);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="text-destructive">{unknownCodersText(unknown)}</p>
      {problems.map((p) => (
        <p key={p.line} className="text-xs text-destructive">
          {p.name}: {p.error}
        </p>
      ))}
      {allEmails && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={emailsOnly}
            onChange={(e) => setEmailsOnly(e.target.checked)}
          />
          <span>
            These are email addresses
            <span className="block text-muted-foreground">
              Each address becomes the address the coder signs in with; their name a shortened form of it (k***@uni.nl),
              which you can change on the Coders page.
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
