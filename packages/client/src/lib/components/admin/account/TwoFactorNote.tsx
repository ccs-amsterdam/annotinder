import type { MeResponse } from "@annotinder/contracts";
import { ExternalLink, ShieldAlert } from "lucide-react";
import { httpsUrl } from "../../../admin/format";

/** A login without a second factor: what it is needed for, and where to set one up. */
export function TwoFactorNote({ me, onLogIn }: { me: MeResponse; onLogIn: () => void }) {
  const setupUrl = httpsUrl(me.accountUrl);
  return (
    <div role="note" className="mx-1 mb-1 rounded-md border border-ember/40 bg-ember/10 p-2 text-xs">
      <p className="flex items-center gap-1.5 font-semibold">
        <ShieldAlert className="h-3.5 w-3.5 text-ember" /> Add a second factor
      </p>
      {me.twoFactor.adminOff && (
        <p className="mt-1">Your server admin access is off until you log in with a second factor.</p>
      )}
      {setupUrl ? (
        <a
          href={setupUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
        >
          Set one up with your login provider <ExternalLink className="h-3 w-3" />
        </a>
      ) : (
        <p className="mt-1.5">Ask the server&apos;s administrators how to set one up.</p>
      )}
      <p className="mt-1 text-muted-foreground">
        Then{" "}
        <button type="button" onClick={onLogIn} className="font-medium text-primary underline-offset-2 hover:underline">
          log in again
        </button>
        . A passkey also makes signing in again quick.
      </p>
    </div>
  );
}
