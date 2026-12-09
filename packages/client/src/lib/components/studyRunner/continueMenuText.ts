import type { SessionDevice } from "@annotinder/contracts";

// Text of the continue menu (ContinueMenu.tsx).

/** A `mailto:` link with the continue link: the coder's own mail app sends it. */
export const emailLink = (url: string) =>
  `mailto:?subject=${encodeURIComponent("Your link to continue")}&body=${encodeURIComponent(url)}`;

/** "Safari on iOS"; what isn't known is left out. */
export function deviceName({ browser, os }: Pick<SessionDevice, "browser" | "os">): string {
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? "Unknown device";
}
