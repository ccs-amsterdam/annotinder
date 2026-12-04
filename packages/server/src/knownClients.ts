import type { ConsentConfirmation, KnownClient } from "@annotinder/contracts";

// Known clients: the official AnnoTinder packages, built into the server
// with fixed client ids (oauth.ts, docs/api/researcher.md "OAuth"). They are
// public clients: anyone can use their id, so the consent page first asks the
// researcher to confirm they use the official package
// (`knownClientConfirmation`).
//
// The rules for every known client:
// - redirect URIs: only this computer (loopback, RFC 8252 §7.3): `http://`
//   on 127.0.0.1, localhost or [::1], any port, path `/`
//   (`KNOWN_CLIENT_REDIRECTS`); so a key only reaches the computer that runs
//   the login;
// - API keys only: the resource is `<base>/api`; asking for the MCP endpoint
//   is `invalid_target`.
//
// To add one: add an entry below with a new `id` (plain, not a URL), the
// language it is for and its package's name (the confirmation names both),
// and a logo for its `icon` (contracts KNOWN_CLIENT_ICONS, and the client's
// components/icons). `url` (optional): a page about it, linked on the
// consent page.

export interface KnownClientConfig {
  id: string;
  name: string;
  icon: KnownClient["icon"];
  /** The language, as the confirmation names it: "connect R to your AnnoTinder account". */
  language: string;
  /** The official package's name. */
  packageName: string;
  url?: string;
}

export const KNOWN_CLIENTS: readonly KnownClientConfig[] = [
  {
    id: "annotinder-r",
    name: "AnnoTinder R",
    icon: "r",
    language: "R",
    packageName: "annotinderr",
  },
  {
    id: "annotinder-python",
    name: "AnnoTinder Python",
    icon: "python",
    language: "Python",
    packageName: "annotinder",
  },
];

/** The redirect URIs of every known client: loopback, any port (oauth.ts `redirectMatches`). */
export const KNOWN_CLIENT_REDIRECTS = ["http://127.0.0.1/", "http://localhost/", "http://[::1]/"];

export const KNOWN_CLIENT_IDS = KNOWN_CLIENTS.map((client) => client.id);

/** The known client with this id; undefined: not one. */
export const knownClient = (clientId: string) => KNOWN_CLIENTS.find((client) => client.id === clientId);

/** A known client as the consent page shows it. */
export const knownClientInfo = ({ name, icon, url }: KnownClientConfig): KnownClient => ({
  name,
  icon,
  url: url ?? null,
});

/** What the consent page asks first for a known client: that the researcher uses its official package. */
export function knownClientConfirmation({ language, packageName }: KnownClientConfig): ConsentConfirmation {
  const usingPackage = `using the "${packageName}" ${language} package`;
  return {
    message:
      `You are about to connect ${language} to your AnnoTinder account ${usingPackage}. ` +
      `You should only continue if you yourself initiated this using the official "${packageName}" ${language} package.`,
    checkbox: `I am ${usingPackage}`,
  };
}
