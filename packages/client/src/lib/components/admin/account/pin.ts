import { useEffect, useState } from "react";
import { PinSchema, type MeResponse } from "@annotinder/contracts";
import { ResearcherApiError, errorText, type ResearcherApi } from "../../../api/httpResearcherApi";

/** Why a PIN can't be used, or null: it is 6 digits or more. */
export const pinProblem = (pin: string): string | null =>
  PinSchema.safeParse(pin).success ? null : "A PIN is 6 digits or more.";

/** What a refused PIN says: wrong (with the tries left), or stopped working. */
export function pinErrorText(err: unknown): string {
  if (!(err instanceof ResearcherApiError)) return errorText(err);
  if (err.code === "pin_wrong") {
    const left = (err.body as { triesLeft?: unknown } | undefined)?.triesLeft;
    return typeof left === "number"
      ? `That PIN isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`
      : err.reason;
  }
  return err.reason;
}

/** The user's step-up state, asked now (the page's copy may be old); null while loading. */
export function useStepUpState(client: ResearcherApi): MeResponse["stepUp"] | null {
  const [stepUp, setStepUp] = useState<MeResponse["stepUp"] | null>(null);
  useEffect(() => {
    let cancelled = false;
    client
      .getMe()
      .then((me) => !cancelled && setStepUp(me.stepUp))
      // Unknown: as without a PIN, and asked to sign in again
      .catch(() => !cancelled && setStepUp({ until: null, pin: { set: false, locked: false, declined: true } }));
    return () => {
      cancelled = true;
    };
  }, [client]);
  return stepUp;
}
