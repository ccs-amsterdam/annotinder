# The MCP endpoint (AI assistants)

Status: phase 1 of [#22](https://github.com/ccs-amsterdam/annotinder/issues/22):
connecting, and read-only tools. Creating and editing studies, deploying
and results come later.

Researchers use AnnoTinder from Claude (web, desktop) or another assistant
through a remote MCP server at `/api/mcp`. The assistant acts for one
researcher, in every study they have a role in, with an **API key**: the
same keys as for R and Python ([researcher.md](researcher.md), "Scopes"),
made on the consent page or by hand.

## Connecting

- **Clients that can set a header** (Claude Code, Claude's connectors with
  request headers): a key made by hand (account menu, API keys), sent as
  `authorization: Bearer <key>`.
- **Other clients** use OAuth: `/api/mcp` without a key answers 401 with
  `WWW-Authenticate: Bearer resource_metadata="…"`, and the client finds
  the rest from there. The researcher logs in, chooses on the consent page
  (`/research/connect`) what the assistant may do and for how long (30 or
  90 days), and the assistant gets a key. There are no refresh tokens: when
  the key expires (401 `invalid_token`), the researcher connects again.

Either way the key is in the researcher's list of API keys, with its
scopes, expiry and last use; revoking it ends the connection.

## Tools and resources

| Tool | Scope | What it returns |
| --- | --- | --- |
| `list_studies` | `studies:read` | the researcher's studies: id, name, archived, who codes |
| `get_study_overview` | `studies:read` | counts (units, sets, coders, answers, codings), the deployment, what is waiting to be deployed |
| `list_design_versions` | `studies:read` | the versions (v1, v2, …) with their status (live, draft, history) |
| `get_design` | `studies:read` | a version's design: items, session, public info, unit fields |
| `get_units_summary` | `studies:read` | the number of units, the declared unit fields, set sizes |

Resources: the design's JSON Schema (`annotinder://schema/design`), the
help topics about designing (`annotinder://help/<topic>`) and the glossary
(`annotinder://glossary`). The server reads these from the client's help
topics and `docs/glossary.md`; the Docker image copies them
(`ANNOTINDER_GUIDE_DIR`).

**What never goes to an assistant**: unit texts and field values, answers,
coder ids, names and email addresses (`coder_set` sets show only how many
there are), `$session` values, link secrets, and who saved a design
version. A test calls every tool on an example study and checks this.

## Protocol

Streamable HTTP without streams or sessions (`@modelcontextprotocol/sdk`):
every `POST /api/mcp` is one JSON-RPC message with one JSON answer; `GET`
and `DELETE` answer 405. The tools call the researcher API inside the
server with the same key (`via: "mcp"`), so roles, scopes, suspension and
rate limits are the same as for scripts.

## OAuth

AnnoTinder is a small OAuth 2.1 authorization server for its own MCP
endpoint (`server/src/oauth.ts`).

| Endpoint | |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/api/mcp` | the resource (RFC 9728) |
| `GET /.well-known/oauth-authorization-server` | the endpoints below (RFC 8414; also at `openid-configuration`) |
| `POST /api/oauth/register` | dynamic client registration (RFC 7591): public clients only |
| `GET /api/oauth/authorize` | PKCE (S256) required; scopes `studies:read`, `studies:write`; to the consent page |
| `POST /api/oauth/token` | `authorization_code` only: the code and verifier for a key (`access_token`, `expires_in`) |

- **Clients**: registered dynamically, or a client ID metadata document
  (the `client_id` is an https URL the server fetches: public addresses
  only, 5 seconds, 64 KB, no redirects; cached for an hour).
- **Redirect URIs**: https, http on loopback (any port), or an app's own
  scheme; matched exactly. An unknown client or redirect URI gets a 400
  without a redirect.
- **Codes** last 5 minutes and work once: a failed attempt spends one, and
  one used again revokes the key made from it.
- **Consent** is sensitive, as making a key by hand: a recent second factor
  (step-up), never with an API key. It allows at most what the client asked
  for.
