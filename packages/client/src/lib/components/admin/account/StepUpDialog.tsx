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
import { ResearcherApiError, type ResearcherApi } from "../../../api/httpResearcherApi";
import { stepUpLogIn } from "./login";
import { PinInput } from "./PinInput";
import { pinErrorText, useStepUpState } from "./pin";

/**
 * A sensitive action needs the researcher to confirm it's them (step-up,
 * docs/security.md): with their PIN, or by signing in again (back to this
 * page; then they try once more). The first time, without a PIN, it says
 * what this is and offers to set one: **Not now** is kept with the account.
 * `onConfirmed`: the PIN worked.
 */
export function StepUpDialog({
  client,
  onConfirmed,
  onCancel,
}: {
  client: ResearcherApi;
  onConfirmed: () => void;
  onCancel: () => void;
}) {
  const stepUp = useStepUpState(client);
  if (!stepUp) return null;
  const { pin } = stepUp;
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm it&apos;s you</DialogTitle>
        </DialogHeader>
        {pin.set && !pin.locked ? (
          <PinStepUp client={client} onConfirmed={onConfirmed} />
        ) : !pin.set && !pin.declined ? (
          <FirstStepUp client={client} />
        ) : (
          <SignInStepUp client={client} pin={pin} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The first step-up without a PIN: what it is, and a PIN to make it quicker. */
function FirstStepUp({ client }: { client: ResearcherApi }) {
  const [busy, setBusy] = useState(false);
  async function notNow() {
    setBusy(true);
    // Not asked again, also when this fails: then it is asked next time
    await client.declinePin().catch(() => undefined);
    stepUpLogIn(client);
  }
  return (
    <>
      <DialogDescription>
        To be sure it is really you, AnnoTinder asks you to sign in again for this. A PIN makes it quicker: enter the
        PIN instead of signing in again. Forgot it? Sign in again and set a new one.
      </DialogDescription>
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={() => void notNow()}>
          Not now
        </Button>
        <Button disabled={busy} onClick={() => stepUpLogIn(client, { setPin: true })}>
          Sign in and set a PIN
        </Button>
      </DialogFooter>
    </>
  );
}

/** Without a PIN (or one that stopped working): sign in again. */
function SignInStepUp({ client, pin }: { client: ResearcherApi; pin: MeResponse["stepUp"]["pin"] }) {
  return (
    <>
      <DialogDescription>
        {pin.locked
          ? "Your PIN stopped working after too many wrong tries. Sign in again, then try once more; your PIN works again after that."
          : "To be sure it is really you, sign in again, then try once more. A PIN makes this quicker: set one in your user menu."}
      </DialogDescription>
      <DialogFooter>
        <Button onClick={() => stepUpLogIn(client)}>Sign in again</Button>
      </DialogFooter>
    </>
  );
}

/** Enter the PIN; or sign in again instead. */
function PinStepUp({ client, onConfirmed }: { client: ResearcherApi; onConfirmed: () => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await client.confirmPin(value);
      onConfirmed();
    } catch (err) {
      setError(pinErrorText(err));
      setLocked(err instanceof ResearcherApiError && err.code === "pin_locked");
      setValue("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
      <DialogDescription>Enter your PIN, then try once more.</DialogDescription>
      {!locked && <PinInput label="PIN" value={value} onChange={setValue} autoFocus />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => stepUpLogIn(client)}>
          Sign in again instead
        </Button>
        {!locked && (
          <Button type="submit" disabled={busy || value.length === 0}>
            Confirm
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
