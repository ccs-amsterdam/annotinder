import type { MeResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";

/** Whether the login has no second factor, which the server asks for (not on a development server). */
export const lacksSecondFactor = (me: MeResponse | null, dev = false): me is MeResponse =>
  !!me && !dev && me.twoFactor.enabled && !me.twoFactor.used;

/**
 * Logs in at the provider again, back to this page. `fresh`: whatever
 * session the provider has (it still holds a login without the second
 * factor set up since).
 */
export function logIn(client: ResearcherApi, options: { fresh?: boolean } = {}): void {
  const url = new URL(window.location.href);
  url.searchParams.delete("loginError");
  window.location.assign(client.loginUrl(url.pathname + url.search + url.hash, options));
}
