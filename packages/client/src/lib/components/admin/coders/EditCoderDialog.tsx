import { useState } from "react";
import { coderNameProblem, isEmail, type CoderPatch, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCoderMutations } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PseudonymFrom } from "./PseudonymFrom";

/**
 * Changes a coder: an expert coder's name and the email address they sign
 * in with, and any coder's pseudonym (also made from the name or address,
 * `PseudonymFrom`). The id never changes.
 */
export function EditCoderDialog({
  client,
  coder,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse;
  onClose: () => void;
}) {
  const { update } = useCoderMutations(client);
  const expert = coder.kind === "expert";
  const [name, setName] = useState(coder.name ?? "");
  const [email, setEmail] = useState(coder.email ?? "");
  const [pseudonym, setPseudonym] = useState(coder.pseudonym);
  const body = changes(coder, { name: name.trim(), email: email.trim(), pseudonym: pseudonym.trim() });
  const problem = problemOf(expert, { name: name.trim(), email: email.trim(), pseudonym: pseudonym.trim() });
  const save = () => body && update.mutate({ coder: coder.coder, body }, { onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Coder {coder.coder}</DialogTitle>
          <DialogDescription>
            {expert
              ? "The name is what you see; the email address what the coder signs in with, where the study has coders sign in (leave it empty for none; a session that started keeps its address)."
              : "A crowd's coder is known by their id and their pseudonym."}{" "}
            The id never changes.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem) save();
          }}
        >
          {expert && (
            <>
              <Field label="Name" value={name} onChange={setName} />
              <Field label="Email address" value={email} onChange={setEmail} placeholder="name@example.org" />
            </>
          )}
          <Field label="Pseudonym" value={pseudonym} onChange={setPseudonym} />
          <PseudonymFrom sources={[coder.name, coder.email].flatMap((s) => (s ? [s] : []))} onMake={setPseudonym} />
          {problem && <p className="text-xs text-destructive">{problem}</p>}
          {update.isError && <p className="text-xs text-destructive">{update.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!body || problem !== null || update.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold">
      {label}
      <Input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

interface Typed {
  name: string;
  email: string;
  pseudonym: string;
}

/** What is wrong with what was typed, or null. */
function problemOf(expert: boolean, typed: Typed): string | null {
  if (expert && coderNameProblem(typed.name)) return `Name: ${coderNameProblem(typed.name)}`;
  if (expert && typed.email !== "" && !isEmail(typed.email)) return "Not an email address.";
  const pseudonym = coderNameProblem(typed.pseudonym);
  return pseudonym ? `Pseudonym: ${pseudonym}` : null;
}

/** The fields that changed, or null when nothing did. */
function changes(coder: CoderResponse, typed: Typed): CoderPatch | null {
  const body: CoderPatch = {};
  if (coder.kind === "expert" && typed.name !== (coder.name ?? "")) body.name = typed.name;
  if (coder.kind === "expert" && typed.email !== (coder.email ?? "")) body.email = typed.email || null;
  if (typed.pseudonym !== coder.pseudonym) body.pseudonym = typed.pseudonym;
  return Object.keys(body).length > 0 ? body : null;
}
