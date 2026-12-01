# The MCP endpoint (AI assistants)

Status: phases 1 to 3 of [#22](https://github.com/ccs-amsterdam/annotinder/issues/22):
connecting, reading, creating and editing studies (as drafts), and
deploying. An upload page for large files, and results tools, come later.

Researchers use AnnoTinder from Claude (web, desktop) or another assistant
through a remote MCP server at `/api/mcp`. The assistant acts for one
researcher, in the studies they have a role in that its key reaches, with
an **MCP key** (made on the consent page through OAuth, marked by the AI
application it was made for, and working only here) or an **API key**
(made by hand, as for R and Python). Both have the same scopes and study
limits ([researcher.md](researcher.md), "Scopes" and "Studies").

## Connecting

- **Clients that can set a header** (Claude Code, Claude's connectors with
  request headers): a key made by hand (account menu, Sessions and API
  keys), sent as `authorization: Bearer <key>`.
- **Other clients** use OAuth: `/api/mcp` without a key answers 401 with
  `WWW-Authenticate: Bearer resource_metadata="…"`, and the client finds
  the rest from there. The researcher logs in, chooses on the consent page
  (`/research/connect`) what the assistant may do, in which studies (all,
  or a choice) and for how long (30 or 90 days), and the assistant gets an
  MCP key. Deploying (`studies:deploy`) and reading data (`results:read`)
  start unticked: the researcher chooses them. There are no refresh tokens: when
  the key expires (401 `invalid_token`), the researcher connects again.

Either way the key is in the researcher's list of API keys, with its
scopes, studies, expiry and last use; revoking it ends the connection. The
researcher can take scopes and studies away from an MCP key there, but
not add them (that needs connecting again). An MCP key works only through
`/api/mcp`: the REST API answers it 403 `mcp_key`.

**In a study**, a key does what its scopes allow, within the scopes the
study's ADMINs let keys use there, within the researcher's role
(`security.md` "Keys"). Through `/api/mcp`, `results:read` works only in a
study whose ADMIN allowed AI access to its data (study settings, "API and
MCP keys": they confirm the data is suitable to be seen by an AI assistant
and that this is allowed; who and when are recorded). Elsewhere the tools
that need it refuse, saying so.

## Tools and resources

| Tool | Scope | What it returns |
| --- | --- | --- |
| `list_studies` | `studies:read` | the researcher's studies the key reaches: id, name, archived, who codes |
| `get_study_overview` | `studies:read` | counts (units, sets, coders, answers, codings), the deployment, what is waiting to be deployed |
| `list_design_versions` | `studies:read` | the versions (v1, v2, …) with their status (live, draft, history) |
| `get_design` | `studies:read` | a version's design: items, session, public info, unit fields |
| `get_units_summary` | `studies:read` | the number of units, the declared unit fields, set sizes |
| `diff_draft_vs_live` | `studies:read` | what deploying would change: items added, removed, changed, moved or reordered; the Study entry, public info and unit fields; unit counts |
| `validate_design` | `studies:write` | a design's errors and warnings, by path, without saving it |
| `create_study` | `studies:write` | a new study (`from-recipe`) with a draft design, up to 200 units and sets; never coders or a deploy. Returns its id and the validation issues |
| `save_design_draft` | `studies:write` | saves the whole design as the draft (a new version if the latest is deployed). With a draft, the revision from `get_design` is required; saved since by someone else: refused, without saying by whom |
| `add_units` | `studies:write` | up to 200 units into the draft (`overwrite`, `overwriteCoded` as the API); returns counts and the unit fields, never the units |
| `set_sets` | `studies:write` | a role column's sets by the researcher's unit ids (mapped with `GET /units`); `coder_set` names coders by their coder id, coders added in the web client. Returns units per set |
| `deploy_study` | `studies:deploy` | in two calls: a dry run ([checkDeployment](researcher.md#checkdeployment)) with what would happen, the warnings as texts and the coders they are about (coder ids), and a `confirm` token; then, with the token, the deploy. `design` and `units` (both default true) as the Deploy page's switches. Link counts, never links |
| `pause_study` | `studies:deploy` | pauses or resumes a deployed study (`active`), without a dry run |
| `list_coders` | `results:read` | the coders by coder id and pseudonym, with their kind, units and sessions (`listCoders` without details). Only in a study that allows AI access to its data |

Everything the write tools change is a draft: coders get it when it is
deployed. Coders are added in the web client.

**Deploying.** The server checks that the assistant deploys what the dry
run showed: a deploy through MCP needs the token (except pausing and
resuming), and anything changed since (units saved in the web client, a
new draft, other warnings) answers with the new plan instead of
deploying. That the researcher agreed rests on the instructions:
`deploy_study`'s description, its dry run's answer and the server's
instructions say to show the researcher what happens and every warning,
with what it means for coders, and to deploy only after they explicitly
agree. The first deploy fixes who codes for good; the dry run says so.
`deploy_study` leaves the reopen time and the message for returning
coders as they are (study settings; an expert-coders study keeps the
default of a day, where the web client's first deploy suggests "stays
open"). The deploy history records the deploy as through MCP, with the
MCP key's AI application.

Resources: the design's JSON Schema (`annotinder://schema/design`), the
help topics about designing (`annotinder://help/<topic>`) and the glossary
(`annotinder://glossary`). The server reads these from the client's help
topics and `docs/glossary.md`; the Docker image copies them
(`ANNOTINDER_GUIDE_DIR`).

**Coders** are known to an assistant only by their coder id (random, it
says nothing about the person; the values of `coder_set`) and their
pseudonym (`docs/coder-identity.md` §2). **What never goes to an
assistant**: coders' names, email addresses and participant ids (also not
with a key that has `coders:details`: through MCP no key sees them),
`$session` values, link secrets, and who saved a design version. Unit
texts, field values and answers: no tool returns them (the assistant may
send units, from the researcher's chat); a results tool would, only with
`results:read` in a study that allows AI access to its data. A test calls
every read tool on an example study, with that access allowed, and checks
this; the write tools' tests check their answers too.

**Live updates.** What the tools change reaches whoever has the study open
in the web client at once (`docs/api/researcher.md` "Live updates"), with
`by: { via: "mcp" }`.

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
| `GET /api/oauth/authorize` | PKCE (S256) required; scopes `studies:read`, `studies:write`, `studies:deploy`, `results:read`; to the consent page |
| `POST /api/oauth/token` | `authorization_code` only: the code, its `redirect_uri` (required, the same as in the authorization request) and the PKCE verifier (43 to 128 of `A-Z a-z 0-9 - . _ ~`) for a key (`access_token`, `expires_in`) |

- **Clients**: registered dynamically, or a client ID metadata document
  (the `client_id` is an https URL the server fetches: public addresses
  only, 5 seconds, 64 KB, no redirects; cached for an hour;
  `server/src/shared/publicFetch.ts`, `security.md` §1). A client that
  registered itself and got no key within a week is deleted (the hourly
  sweep).
- **Who the client is**: its name is as it states it. The consent page
  shows who vouches for it: for a metadata document the host of its
  `client_id` ("Published by"), for a client that registered itself
  "unverified (registered by itself)"; a home page it states
  (`client_uri`) isn't shown. And where the browser goes back to (the
  redirect URI's host), prominently.
- **Redirect URIs**: https, http on loopback (any port), or an app's own
  scheme; matched exactly. An unknown client or redirect URI gets a 400
  without a redirect.
- **Codes** last 5 minutes and work once: a failed attempt spends one, and
  one used again revokes the key made from it.
- **Consent** is sensitive, as making a key by hand: a recent second factor
  (step-up), never with an API key. It allows at most what the client asked for, in the studies the researcher chose (only studies they have a role in).
