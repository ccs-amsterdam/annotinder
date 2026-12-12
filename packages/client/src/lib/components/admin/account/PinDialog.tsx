import { useState, type FormEvent } from "react";
import type { MeResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { stepUpLogIn, stepUpOpen } from "./login";
import { PinInput } from "./PinInput";
import { pinErrorText, pinProblem, useStepUpState } from "./pin";

export type PinAction = "set" | "change" | "remove";

const TITLES: Record<PinAction, string> = { set: "Set a PIN", change: "Change PIN", remove: "Remove PIN" };

const TEXTS: Record<PinAction, string> = {
  set: "When AnnoTinder asks you to confirm it's you, enter this PIN instead of signing in again. 6 digits or more. Forgot it? Sign in again and set a new one.",
  change: "Your new PIN: 6 digits or more.",
  remove: "Then AnnoTinder asks you to sign in again to confirm it's you.",
};

/**
 * Sets, changes or removes the PIN (the user menu). That is a sensitive
 * action itself: with a recent sign-in, or the current PIN; else it asks to
 * sign in again first (back here with the dialog open, for setting).
 */
export function PinDialog({
  client,
  action,
  onDone,
  onClose,
}: {
  client: ResearcherApi;
  action: PinAction;
  onDone: () => void;
  onClose: () => void;
}) {
  const stepUp = useStepUpState(client);
  if (!stepUp) return null;
  const open = stepUpOpen(stepUp);
  const needsCurrent = !open && stepUp.pin.set && !stepUp.pin.locked;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{TITLES[action]}</DialogTitle>
        </DialogHeader>
        {open || needsCurrent ? (
          <PinForm client={client} action={action} needsCurrent={needsCurrent} onDone={onDone} onCancel={onClose} />
        ) : (
          <SignInFirst client={client} action={action} pin={stepUp.pin} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Not confirmed recently, and no PIN that works: sign in again first. */
function SignInFirst({
  client,
  action,
  pin,
}: {
  client: ResearcherApi;
  action: PinAction;
  pin: MeResponse["stepUp"]["pin"];
}) {
  return (
    <>
      <DialogDescription>
        {pin.locked ? "Your PIN stopped working after too many wrong tries. " : ""}
        To be sure it is really you, sign in again first.
      </DialogDescription>
      <DialogFooter>
        <Button onClick={() => stepUpLogIn(client, { setPin: action !== "remove" })}>Sign in again</Button>
      </DialogFooter>
    </>
  );
}

function PinForm({
  client,
  action,
  needsCurrent,
  onDone,
  onCancel,
}: {
  client: ResearcherApi;
  action: PinAction;
  needsCurrent: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const removing = action === "remove";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = removing ? null : (pinProblem(pin) ?? (pin === repeat ? null : "The two PINs differ."));
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      if (needsCurrent) await client.confirmPin(current);
      await (removing ? client.removePin() : client.setPin(pin));
      onDone();
    } catch (err) {
      setError(pinErrorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
      <DialogDescription>{TEXTS[action]}</DialogDescription>
      {needsCurrent && <PinInput label="Current PIN" value={current} onChange={setCurrent} autoFocus />}
      {!removing && <PinInput label="New PIN" value={pin} onChange={setPin} autoFocus={!needsCurrent} />}
      {!removing && <PinInput label="New PIN again" value={repeat} onChange={setRepeat} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant={removing ? "destructive" : "default"} disabled={busy}>
          {TITLES[action]}
        </Button>
      </DialogFooter>
    </form>
  );
}
