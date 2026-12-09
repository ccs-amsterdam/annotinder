import { X } from "lucide-react";
import { useState } from "react";
import { logInWithAnotherAccount } from "../../session/coderSession";

/**
 * Who an expert coder codes as (they always sign in): their address and
 * how many units they have, with signing in as someone else (a shared
 * computer). Until dismissed.
 */
export function SignedInAsLine({ login, units }: { login: string; units: number | null }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-2 border-b border-border px-4 py-1 text-xs text-muted-foreground"
    >
      <span>
        Signed in as <strong className="font-medium text-foreground">{login}</strong>
        {units !== null && ` (${units} unit${units === 1 ? "" : "s"})`}
      </span>
      <button
        type="button"
        className="font-medium text-primary hover:underline"
        onClick={() => void logInWithAnotherAccount()}
      >
        Sign in with another account
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setDismissed(true)}
        className="rounded p-0.5 hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
