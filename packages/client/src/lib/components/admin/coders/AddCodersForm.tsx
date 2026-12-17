import { useState } from "react";
import { Loader2, UserPlus } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { codersToCreate, parseCoders, type ParsedCoder } from "../../../admin/parseCoders";
import { useCoderMutations } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { KnownPerson } from "../../../admin/knownMatches";
import { ConnectionSuggestions } from "../ConnectionSuggestions";

/**
 * Adds coders from a text: one per line, an email address,
 * optionally with a name (comma, semicolon or tab between them; a header
 * line is skipped). What was read shows below, with what is wrong per line,
 * before anything is saved. Each coder gets a random id. While typing a
 * line, people the researcher did team studies with are suggested.
 */
export function AddCodersForm({
  client,
  existing,
  onAdded,
}: {
  client: ResearcherApi;
  /** The study's coders: their addresses are taken. */
  existing: readonly { name?: string | null; email?: string | null }[];
  onAdded?: () => void;
}) {
  const { create } = useCoderMutations(client);
  const [text, setText] = useState("");
  const parsed = parseCoders(text, existing);
  const body = codersToCreate(parsed);

  const lines = text.split("\n");
  const pick = (person: KnownPerson) =>
    setText([...lines.slice(0, -1), person.name ? `${person.email}, ${person.name}` : person.email].join("\n"));

  const save = () =>
    body &&
    create.mutate(body, {
      onSuccess: () => {
        setText("");
        onAdded?.();
      },
    });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Email addresses, one per line, optionally with a name
        <Textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"anna@uni.nl, Anna Jansen\nbob@uni.nl"}
          className="font-mono text-xs font-normal"
        />
        <span className="font-normal text-muted-foreground">
          Coders sign in with this address. Without a name, they get the name of their login.
        </span>
      </label>
      <ConnectionSuggestions
        client={client}
        query={lines.at(-1) ?? ""}
        taken={[...existing.map((c) => c.email ?? ""), ...parsed.map((p) => p.email)]}
        onPick={pick}
      />
      <CodersPreview parsed={parsed} />
      {create.isError && <p className="text-xs text-destructive">{create.error.message}</p>}
      <div>
        <Button size="sm" className="gap-1.5" disabled={body === null || create.isPending} onClick={save}>
          {create.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
          {body ? `Add ${body.coders.length} coder${body.coders.length === 1 ? "" : "s"}` : "Add coders"}
        </Button>
      </div>
    </div>
  );
}

/** What was read from the text: a row per line, with what is wrong with it. */
function CodersPreview({ parsed }: { parsed: ParsedCoder[] }) {
  if (parsed.length === 0) return null;
  const errors = parsed.filter((p) => p.error !== null).length;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        {parsed.length} line{parsed.length === 1 ? "" : "s"} read
        {errors > 0 && (
          <span className="text-destructive">
            , {errors} with a problem: fix {errors === 1 ? "it" : "them"} to add the coders
          </span>
        )}
      </p>
      <div className="max-h-48 overflow-y-auto rounded-md border">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-muted text-muted-foreground">
            <tr>
              <th className="px-2 py-1 font-medium">Line</th>
              <th className="px-2 py-1 font-medium">Email</th>
              <th className="px-2 py-1 font-medium">Name</th>
              <th className="px-2 py-1 font-medium">Problem</th>
            </tr>
          </thead>
          <tbody>
            {parsed.map((p) => (
              <tr key={p.line} className={p.error ? "border-t bg-destructive/5" : "border-t"}>
                <td className="px-2 py-1 text-muted-foreground tabular-nums">{p.line}</td>
                <td className="px-2 py-1 font-mono">{p.email}</td>
                <td className="px-2 py-1">{p.name ?? "–"}</td>
                <td className="px-2 py-1 text-destructive">{p.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
