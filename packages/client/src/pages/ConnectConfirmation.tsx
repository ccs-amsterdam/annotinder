import { useState, type ReactNode } from "react";
import type { ConsentConfirmation } from "@annotinder/contracts";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

// The first step of the consent page (ConnectPage), for every client: the
// server's message (`confirmation`), and a checkbox to tick before going on. The tick is kept for this request in
// sessionStorage, so it survives the step-up login, which leaves the page
// and comes back to it; allowing then sends `confirmed`.

const storageKey = (requestId: string) => `annotinder.connect.confirmed.${requestId}`;

function readConfirmed(requestId: string): boolean {
  try {
    return sessionStorage.getItem(storageKey(requestId)) === "1";
  } catch {
    return false;
  }
}

function saveConfirmed(requestId: string) {
  try {
    sessionStorage.setItem(storageKey(requestId), "1");
  } catch {
    // Without storage the step comes again after a step-up login
  }
}

/** The request's confirmation until the researcher confirmed it, then `children`. */
export function ConfirmFirst({
  requestId,
  confirmation,
  children,
}: {
  requestId: string;
  confirmation: ConsentConfirmation;
  children: ReactNode;
}) {
  const [confirmed, setConfirmed] = useState(() => readConfirmed(requestId));
  if (confirmed) return children;
  const confirm = () => {
    saveConfirmed(requestId);
    setConfirmed(true);
  };
  return <ConfirmationStep confirmation={confirmation} onContinue={confirm} />;
}

/** The message and the checkbox; Continue once it is ticked. */
function ConfirmationStep({ confirmation, onContinue }: { confirmation: ConsentConfirmation; onContinue: () => void }) {
  const [ticked, setTicked] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
      <p className="flex items-start gap-2 font-medium">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{confirmation.message}</span>
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
        {confirmation.checkbox}
      </label>
      <div className="flex justify-end">
        <Button disabled={!ticked} onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}
