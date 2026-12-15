import { useState } from "react";
import { coderNameProblem, isEmail, signsIn, type CoderPatch, type CoderResponse } from "@annotinder/contracts";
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
import { PseudoIdFrom } from "./PseudoIdFrom";

/**
 * Changes a coder: the name and email address of a coder who signs in, and
 * any coder's pseudo-ID (also made from the name or address,
 * `PseudoIdFrom`), with a warning once it changes: it works as a real id.
 * Shows a crowd's coder's details from the link (`LinkDetails`). The id
 * never changes.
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
  const signedIn = signsIn(coder.joinedBy);
  const [name, setName] = useState(coder.name ?? "");
  const [email, setEmail] = useState(coder.email ?? "");
  const [pseudoId, setPseudoId] = useState(coder.pseudoId);
  const body = changes(coder, { name: name.trim(), email: email.trim(), pseudoId: pseudoId.trim() });
  const problem = problemOf(signedIn, { name: name.trim(), email: email.trim(), pseudoId: pseudoId.trim() });
  const save = () => body && update.mutate({ coder: coder.coder, body }, { onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Coder {coder.coder}</DialogTitle>
          <DialogDescription>
            {signedIn
              ? "The coder signs in with the email address (a session that started keeps its address). The name is optional: without one, the coder gets the name of their login."
              : "A coder who joined by the link is known by their id and their pseudo-ID: the participant id from the link where there is one."}{" "}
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
          {signedIn && (
            <>
              <Field label="Email address" value={email} onChange={setEmail} placeholder="name@example.org" />
              <Field label="Name (optional)" value={name} onChange={setName} />
            </>
          )}
          <Field label="Pseudo-ID" value={pseudoId} onChange={setPseudoId} />
          {pseudoId.trim() !== coder.pseudoId && <PseudoIdWarning />}
          <PseudoIdFrom sources={[coder.name, coder.email].flatMap((s) => (s ? [s] : []))} onMake={setPseudoId} />
          <LinkDetails coder={coder} />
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

/** Changing a pseudo-ID: it works as a real, unique id. */
function PseudoIdWarning() {
  return (
    <p className="text-xs text-amber-700 dark:text-amber-400">
      The pseudo-ID works as a real, unique id: it is how this coder is named in downloads and analyses. Changing it can
      break analyses made with the old one.
    </p>
  );
}

/** A crowd's coder's participant id and details from the link (personal ones where the researcher may see them). */
function LinkDetails({ coder }: { coder: CoderResponse }) {
  const details = Object.entries({
    ...(coder.participantId ? { "Participant id": coder.participantId } : {}),
    ...coder.urlDetails,
  });
  if (details.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border p-2 text-xs">
      {details.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="font-medium">{name}</dt>
          <dd className="font-mono break-all">{value}</dd>
        </div>
      ))}
    </dl>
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
  pseudoId: string;
}

/** What is wrong with what was typed, or null. */
function problemOf(signedIn: boolean, typed: Typed): string | null {
  if (signedIn && typed.name !== "" && coderNameProblem(typed.name)) return `Name: ${coderNameProblem(typed.name)}`;
  if (signedIn && !isEmail(typed.email)) return "Not an email address.";
  const pseudoId = coderNameProblem(typed.pseudoId);
  return pseudoId ? `Pseudo-ID: ${pseudoId}` : null;
}

/** The fields that changed, or null when nothing did. */
function changes(coder: CoderResponse, typed: Typed): CoderPatch | null {
  const body: CoderPatch = {};
  const signedIn = signsIn(coder.joinedBy);
  if (signedIn && typed.name !== (coder.name ?? "")) body.name = typed.name || null;
  if (signedIn && typed.email !== (coder.email ?? "")) body.email = typed.email;
  if (typed.pseudoId !== coder.pseudoId) body.pseudoId = typed.pseudoId;
  return Object.keys(body).length > 0 ? body : null;
}
