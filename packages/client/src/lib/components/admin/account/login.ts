import type { MeResponse } from "@annotinder/contracts";
import type { LoginUrlOptions, ResearcherApi } from "../../../api/httpResearcherApi";

/** Whether the login has no second factor, which the server asks for (not on a development server). */
export const lacksSecondFactor = (me: MeResponse | null, dev = false): me is MeResponse =>
  !!me && !dev && me.twoFactor.enabled && !me.twoFactor.used;

/**
 * Logs in at the provider, back to this page. `fresh`: whatever session
 * the provider has (it still holds a login without the second factor set
 * up since); `previous`: at the previous provider; `link`: links the login
 * to this account.
 */
export function logIn(client: ResearcherApi, options: LoginUrlOptions = {}): void {
  window.location.assign(client.loginUrl(thisPage(), options));
}

/** The URL parameter that opens "Set a PIN" after the sign-in it needed (`AccountMenu`). */
export const SET_PIN_PARAM = "setPin";

/** This page, to come back to after logging in (without a previous error); `setPin`: then set a PIN. */
function thisPage({ setPin = false }: { setPin?: boolean } = {}): string {
  const url = new URL(window.location.href);
  url.searchParams.delete("loginError");
  if (setPin) url.searchParams.set(SET_PIN_PARAM, "1");
  return url.pathname + url.search + url.hash;
}

/** Signs in again to confirm it's them (step-up), back to this page; `setPin`: then set a PIN. */
export function stepUpLogIn(client: ResearcherApi, options: { setPin?: boolean } = {}): void {
  window.location.assign(client.loginUrl(thisPage(options), { stepUp: true }));
}

/** Whether sensitive actions work now without signing in again or the PIN. */
export const stepUpOpen = (stepUp: MeResponse["stepUp"]): boolean =>
  stepUp.until !== null && new Date(stepUp.until).getTime() > Date.now();
