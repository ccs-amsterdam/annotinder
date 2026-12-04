import type { KnownClient } from "@annotinder/contracts";

// Known clients: the official AnnoTinder packages, built into the server
// with fixed client ids (oauth.ts, docs/api/researcher.md "OAuth"). They are
// public clients: anyone can use their id, so the consent page shows their
// notice prominently.
//
// The rules for every known client:
// - redirect URIs: only this computer (loopback, RFC 8252 §7.3): `http://`
//   on 127.0.0.1, localhost or [::1], any port, path `/`
//   (`KNOWN_CLIENT_REDIRECTS`); so a key only reaches the computer that runs
//   the login;
// - API keys only: the resource is `<base>/api`; asking for the MCP endpoint
//   is `invalid_target`.
//
// To add one: add an entry below with a new `id` (plain, not a URL), and a
// logo for its `icon` (contracts KNOWN_CLIENT_ICONS, and the client's
// components/icons). `url` (optional): a page about it, linked on the
// consent page.

export interface KnownClientConfig {
  id: string;
  name: string;
  icon: KnownClient["icon"];
  notice: string;
  url?: string;
}

export const KNOWN_CLIENTS: readonly KnownClientConfig[] = [
  {
    id: "annotinder-r",
    name: "AnnoTinder R",
    icon: "r",
    notice:
      "AnnoTinder R is a public client that anyone can use. Only continue if you initiated this login yourself using the official AnnoTinder R package.",
  },
  {
    id: "annotinder-python",
    name: "AnnoTinder Python",
    icon: "python",
    notice:
      "AnnoTinder Python is a public client that anyone can use. Only continue if you initiated this login yourself using the official AnnoTinder Python package.",
  },
];

/** The redirect URIs of every known client: loopback, any port (oauth.ts `redirectMatches`). */
export const KNOWN_CLIENT_REDIRECTS = ["http://127.0.0.1/", "http://localhost/", "http://[::1]/"];

export const KNOWN_CLIENT_IDS = KNOWN_CLIENTS.map((client) => client.id);

/** The known client with this id; undefined: not one. */
export const knownClient = (clientId: string) => KNOWN_CLIENTS.find((client) => client.id === clientId);

/** A known client as the consent page shows it. */
export const knownClientInfo = ({ name, icon, notice, url }: KnownClientConfig): KnownClient => ({
  name,
  icon,
  notice,
  url: url ?? null,
});
