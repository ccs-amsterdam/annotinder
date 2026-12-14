import { useState } from "react";
import { coderLabel, coderNameProblem, isEmail, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import type { Handing } from "../../../admin/moveUnits";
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
import { useHandOver } from "./useHandOver";

/** Where the units go, as chosen: the other coders, an existing coder (their id), or a new coder. */
type To = "spread" | "new" | string;

const selectClass = "h-8 rounded-md border border-input bg-background px-2 text-sm";

/**
 * Giving a coder's units to other coders, in the draft's coder set: moving
 * the units they haven't coded, or copying those or all their units, to an
 * existing coder or a new one. Answers stay with whoever gave them: a coder
 * who gets a copy codes the units anew.
 */
export function HandOverDialog({
  client,
  coder,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse;
  /** The study's coders who sign in (who can have a set of units). */
  coders: CoderResponse[];
  onClose: () => void;
}) {
  const hand = useHandOver(client);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Give units of {coderLabel(coder)}</DialogTitle>
          <DialogDescription>
            This changes the draft coder set: deploy the units to apply it. Answers stay with the coder who gave them.
          </DialogDescription>
        </DialogHeader>
        {hand.ready ? (
          <HandOverForm client={client} hand={hand} coder={coder} coders={coders} onClose={onClose} />
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What to give, and to whom (the coder set read: it decides what can be chosen first). */
function HandOverForm({
  client,
  hand,
  coder,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  hand: ReturnType<typeof useHandOver>;
  coder: CoderResponse;
  coders: CoderResponse[];
  onClose: () => void;
}) {
  const { create } = useCoderMutations(client);
  const counts = hand.counts(coder.coder);
  const inSet = new Set(hand.others(coder.coder));
  const [handing, setHanding] = useState<Handing>(counts.toCode > 0 ? "move" : "copy all");
  const [to, setTo] = useState<To>(inSet.size > 0 && handing === "move" ? "spread" : "new");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const count = handing === "copy all" ? counts.units : counts.toCode;
  const problem = to === "new" ? newCoderProblem(name.trim(), email.trim()) : null;
  const busy = hand.pending || create.isPending;
  const error = create.error ?? hand.error;

  const chooseHanding = (next: Handing) => {
    setHanding(next);
    if (next !== "move" && to === "spread") setTo("new");
  };
  async function submit() {
    let receiver = to;
    if (to === "new") {
      const made = await create.mutateAsync({
        coders: [{ email: email.trim(), ...(name.trim() ? { name: name.trim() } : {}) }],
      });
      receiver = made.coders[0]!.coder;
      // Made: trying again gives the units to this coder, not to another new one
      setTo(receiver);
    }
    await hand.handOver(
      coder.coder,
      handing,
      receiver === "spread" ? { spread: true } : { spread: false, coder: receiver },
    );
    onClose();
  }

  return (
    <form
      className="flex flex-col gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && count > 0) void submit().catch(() => {});
      }}
    >
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-semibold">Which units</legend>
        <Choice checked={handing === "move"} disabled={counts.toCode === 0} onChange={() => chooseHanding("move")}>
          Move the {counts.toCode} units they haven&apos;t coded
        </Choice>
        <Choice
          checked={handing === "copy uncoded"}
          disabled={counts.toCode === 0}
          onChange={() => chooseHanding("copy uncoded")}
        >
          Copy the {counts.toCode} units they haven&apos;t coded
        </Choice>
        <Choice checked={handing === "copy all"} onChange={() => chooseHanding("copy all")}>
          Copy all their {counts.units} units, to code anew
        </Choice>
      </fieldset>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        To
        <select className={selectClass} value={to} onChange={(e) => setTo(e.target.value)}>
          {handing === "move" && inSet.size > 0 && (
            <option value="spread">The other coders (to whoever has the fewest left)</option>
          )}
          {coders
            .filter((c) => c.coder !== coder.coder)
            .map((c) => (
              <option key={c.coder} value={c.coder}>
                {coderLabel(c)}
              </option>
            ))}
          <option value="new">A new coder…</option>
        </select>
      </label>
      <AlsoIn shared={hand.alsoIn(coder.coder)} coders={coders} />
      {to === "new" && (
        <div className="flex flex-col gap-2">
          <Input
            aria-label="Email address of the new coder"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            aria-label="Name of the new coder"
            placeholder="Name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
      )}
      {problem && email.trim() !== "" && <p className="text-xs text-destructive">{problem}</p>}
      {error && <p className="text-xs text-destructive">{error.message}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || problem !== null || count === 0}>
          {handing === "move" ? "Move" : "Copy"} {count} unit{count === 1 ? "" : "s"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The other coders who also have the units the coder hasn't coded: a move leaves theirs. */
function AlsoIn({ shared, coders }: { shared: { coder: string; units: number }[]; coders: CoderResponse[] }) {
  if (shared.length === 0) return null;
  const name = (id: string) => {
    const found = coders.find((c) => c.coder === id);
    return found ? coderLabel(found) : id;
  };
  const list = shared.map((s) => `${name(s.coder)} (${s.units} unit${s.units === 1 ? "" : "s"})`).join(", ");
  return <p className="text-xs text-muted-foreground">Also in: {list}. They keep these units.</p>;
}

function Choice({
  checked,
  disabled,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex items-center gap-2 ${disabled ? "opacity-50" : ""}`}>
      <input type="radio" name="handing" checked={checked} disabled={disabled} onChange={onChange} />
      {children}
    </label>
  );
}

/** What is wrong with a new coder's address and name, or null. */
function newCoderProblem(name: string, email: string): string | null {
  if (!isEmail(email)) return "Not an email address.";
  if (name !== "" && coderNameProblem(name)) return `Name: ${coderNameProblem(name)}`;
  return null;
}
