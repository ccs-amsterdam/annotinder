# The MCP endpoint (AI assistants)

Researchers use AnnoTinder from Claude (web, desktop) or another assistant
through a remote MCP server at `/api/mcp`: the assistant reads their
studies, creates and edits them (as drafts), deploys and pauses them, and
follows coding (progress, answer counts, agreement). The assistant acts for one
researcher, in the studies they have a role in that its key reaches, with
an **MCP key**: made on the consent page through OAuth, for the resource
`<public URL>/api/mcp`, and working only here. API keys (made by hand, or
through OAuth for `<public URL>/api`) work on the API, not here (401
`wrong_audience`, with where to get an MCP key). Scopes and study
limits as for any key ([researcher.md](researcher.md), "Scopes" and
"Studies").

## Connecting

Clients connect through OAuth: `/api/mcp` without an MCP key answers 401
with `WWW-Authenticate: Bearer resource_metadata="…"`, and the client
finds the rest from there. The researcher logs in, ticks that they started
this connection themselves (the consent page, `/research/connect`, asks
that first), confirms it's them (a recent login),
chooses what the assistant may do, in which studies (all, or a choice) and
for how long (30 or 90 days), and the assistant gets an MCP key.
Everything it asked for is ticked but creating studies
(`studies:create`), which the researcher chooses. An MCP key never gets
coders' personal data (`coders:details`): asking for it is
`invalid_scope`. What it can do in a
study is also limited by that study's AI policy. There are no refresh
tokens: when the key expires (401 `invalid_token`), the researcher
connects again.

The key is in the researcher's list of API keys, with its scopes, studies,
expiry and last use; revoking it ends the connection. The researcher can
take scopes and studies away from it there, but not add them (that needs
connecting again, 403 `reconnect_required`). It works only through
`/api/mcp`: the REST API answers it 403 `wrong_audience`.

**In a study**, an MCP key does what its scopes allow, within the study's
**AI policy**, within the researcher's role (`security.md` "Keys"). The
policy is set by the study's ADMINs (study settings, "API and MCP keys"):
"No AI" (the assistant doesn't see the study), "AI can design and manage"
(`studies:read`, `studies:write`; a new study's default, also one the
assistant created) or "AI can also deploy and pause" (`studies:deploy`),
and on their own "AI can read answers" (`results:read`) and "AI can read
unit data" (`units:read`). Deploying and each kind of data need an ADMIN
to confirm a statement, as a sensitive action; who and when are
recorded. The tools that need what a study doesn't allow refuse there,
saying so.

## Tools and resources

| Tool | Scope | What it returns |
| --- | --- | --- |
| `list_studies` | `studies:read` | the researcher's studies the key reaches: id, name, archived, who its coders are (`kind`: `team`, who sign in, or `crowd`, by the link) |
| `get_study_overview` | `studies:read` | counts (units, sets, coders, answers, codings), the deployment, what is waiting to be deployed |
| `list_design_versions` | `studies:read` | the versions (v1, v2, …) with their status (live, draft, history) |
| `get_design` | `studies:read` | a version's design: items, session, public info, unit fields |
| `get_units_summary` | `studies:read` | the number of units, the declared unit fields, set sizes |
| `diff_draft_vs_live` | `studies:read` | what deploying would change: items added, removed, changed, moved or reordered; the Study entry, public info and unit fields; unit counts |
| `validate_design` | `studies:write` | a design's errors and warnings, by path, without saving it |
| `create_study` | `studies:create` | a new study (`from-recipe`) of a `kind` (team or crowd, fixed once made: the assistant asks the researcher) with a draft design, up to 200 units and sets; never coders or a deploy (its AI policy is a new study's: design and manage). A key limited to studies reaches it. Returns its id and the validation issues |
| `save_design_draft` | `studies:write` | saves the whole design as the draft (a new version if the latest is deployed). With a draft, the revision from `get_design` is required; saved since by someone else: refused, without saying by whom |
| `add_units` | `studies:write` | up to 200 units into the draft (`overwrite`, `overwriteCoded` as the API); returns counts and the unit fields, never the units |
| `set_sets` | `studies:write` | a role column's sets, or a crowd's group set's groups, by the researcher's unit ids (mapped with `GET /units`); `coder_set` names coders by their coder id, coders added in the web client. Returns units per set |
| `set_distribution` | `studies:write` | how coders get units (the Coders page): one way for every coder, of the two the study's kind has (a team: a set per coder, or divided among coders with its numbers; a crowd: all units, or divided; another is refused); in the draft, applied by the next deploy. Returns the draft and what is deployed |
| `deploy_study` | `studies:deploy` | in two calls: a dry run ([checkDeployment](researcher.md#checkdeployment)) with what would happen, the warnings as texts and the coders they are about (coder ids), and a `confirm` token; then, with the token, the deploy. `design`, `units` and `distribution` (all default true) as the Deploy page's switches (`distribution`: the Coders setup, which units coders get, who can join, the participant id, the most coders). Link counts, never links |
| `pause_study` | `studies:deploy` | pauses or resumes a deployed study (`active`), without a dry run; changes nothing else (keeps the deployed Coders setup) |
| `list_coders` | `studies:read` | the coders by coder id and pseudo-ID, with how they came in, whether they are blocked, their units and sessions (`listCoders` without details) |
| `get_progress` | `studies:read` | per unit loop of the deployed study its units started and complete; per coder (id, pseudo-ID) units answered, median seconds per unit, practice tries |
| `get_answer_counts` | `studies:read` | per question how often each option was chosen; values coders or units wrote (open answers, values from units) only where the study lets AI read answers |
| `get_agreement` | `studies:read` | per question how much coders agree (Krippendorff's alpha, percent agreement), rounded |
| `list_disagreements` | `results:read` | the units two or more coders answered on which they disagree, most first (`all`: also those they agree on; `top`, default 50): the researcher's unit id, its loop, how many coders, the share of pairs of coders who answered differently. Not what they answered. Only where the study's AI policy lets AI read answers, as it names units by the researcher's unit ids |
| `get_unit_answers` | `results:read` | every coder's answers (coder id and pseudo-ID) on up to 20 units, by the researcher's unit ids ([listAnnotations](researcher.md#listannotations) filtered by unit): only answers on units, not the questions outside unit loops; where a unit's coders saw different versions of it, the version each saw. Never the units themselves (spans by offset and length, without their text). Only where the study's AI policy lets AI read answers |
| `get_units` | `units:read` | up to 20 units by the researcher's unit ids, with their data as it is now (the draft) and whether a coder answered about them; or, with `versions` (as `get_unit_answers` gives them), those versions as coders saw them. Only where the study's AI policy lets AI read unit data |

Everything the write tools change is a draft: coders get it when it is
deployed. Coders are added in the web client.

**Who the coders are.** A study's kind (a team, who sign in, or a crowd,
by the link) is fixed when it is made; copying the study in AnnoTinder
makes one of the other kind. No MCP tool changes a study's settings for
coders (its most coders, contact person, a crowd's participant id and group balance), adds coders or blocks
one: the researcher does that in AnnoTinder (Settings, and the Coders
page). The Coders page's setup is a draft: `deploy_study` applies it.

**Deploying.** The server checks that the assistant deploys what the dry
run showed: a deploy through MCP needs the token (except pausing and
resuming), and anything changed since (units saved in the web client, a
new draft, other warnings) answers with the new plan instead of
deploying. That the researcher agreed rests on the instructions:
`deploy_study`'s description, its dry run's answer and the server's
instructions say to show the researcher what happens and every warning,
with what it means for coders, and to deploy only after they explicitly
agree to that plan, never in the same turn as the dry run: a request to
deploy made before they saw it ("deploy as is") doesn't count. The dry run says when it is the first deploy and when which units
coders get changes.
`deploy_study` leaves the reopen time and the message for returning
coders as they are (study settings; a study whose coders sign in keeps the
default of three hours, where the web client's first deploy recommends "stays
open"). The deploy history records the deploy as through MCP, with the
AI assistant the MCP key was made for.

Resources: the design's JSON Schema (`annotinder://schema/design`), the
help topics about designing (`annotinder://help/<topic>`) and the glossary
(`annotinder://glossary`). The server reads these from the client's help
topics and `docs/glossary.md`; the Docker image copies them
(`ANNOTINDER_GUIDE_DIR`).

For researchers, the help topic "Working with an AI assistant"
(`ai-assistant.md`) explains connecting, the AI policy, what to ask, and
ending access (disconnecting in the assistant doesn't revoke the key). The
server's instructions send assistants to it (`annotinder://help/ai-assistant`)
for questions about their access.

**Coders** are known to an assistant only by their coder id (random, it
says nothing about the person; the values of `coder_set`) and their
pseudo-ID (`docs/coder-identity.md` §2): a crowd coder's pseudo-ID is
their participant id unless the study marks participant ids personal
data. **What never goes to an
assistant**: coders' names, email addresses and participant ids as such (also not
with a key that has `coders:details`: through MCP no key sees them),
`$session` values, link secrets, and who saved a design version. Unit
texts, field values and answers only as the study's AI policy allows, each
from its own tool: answers (`get_unit_answers`, and written values in answer
counts) where it lets AI read answers, the units' data (`get_units`) where
it lets AI read unit data. Answers never carry the unit: spans come without
the text they mark. No other tool returns them (the assistant may send
units, from the researcher's chat). A test calls every other read tool on an
example study, with the widest AI policy, and checks this; the tests of
`get_unit_answers` and `get_units` check what each gives and when, and the
write tools' tests their answers.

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

AnnoTinder is a small OAuth 2.1 authorization server for its own two
resources (`server/src/oauth.ts`): the MCP endpoint `<base>/api/mcp` (MCP
keys) and the researcher API `<base>/api` (API keys, e.g. for an R
package). The authorization request must name one (`resource`, RFC 8707;
else `invalid_target`): it decides the key's audience.

| Endpoint | |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/api/mcp`, `.../api` | the resources (RFC 9728), each with its scopes (`coders:details` only for the API); without a path: the MCP endpoint |
| `GET /.well-known/oauth-authorization-server` | the endpoints below (RFC 8414; also at `openid-configuration`), with the scopes of both resources |
| `POST /api/oauth/register` | dynamic client registration (RFC 7591): public clients only |
| `GET /api/oauth/authorize` | PKCE (S256) and `resource` required; scopes `studies:read`, `studies:create`, `studies:write`, `studies:deploy`, `units:read`, `results:read`, and for the API `coders:details` (with `results:read`); without `scope` all of the resource's but `coders:details`; else `invalid_scope`. An error goes back to the redirect URI only for the known clients; for any other it is a 400 page here, as anyone can register a client and its address. A valid request goes to the consent page (the request waits 10 minutes, renewed each time the page loads it) |
| `POST /api/oauth/token` | `authorization_code` only: the code, its `redirect_uri` (required, the same as in the authorization request) and the PKCE verifier (43 to 128 of `A-Z a-z 0-9 - . _ ~`) for a key (`access_token`, `expires_in`) |

- **Known clients**: the official R and Python packages, built into the
  server with fixed ids (`annotinder-r`, `annotinder-python`;
  `server/src/knownClients.ts`): loopback redirect URIs only (any port,
  path `/`), and API keys only (the resource `<base>/api`; the MCP
  endpoint is `invalid_target`). The consent page shows their name and
  logo, not a publisher. See
  [researcher.md](researcher.md) "OAuth from R or Python".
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
- **Every client is confirmed first**: the request (`GET
  /api/oauth/requests/:id`) has a `confirmation`, a message and a
  checkbox, which the consent page asks before anything else, the step-up
  login included (the tick is kept in the browser's session storage for
  that request). For a known client it names the official package (R
  `annotinderr`, Python `annotinder`). Any other client, MCP or API, gets:

  > You are trying to connect to AnnoTinder using a new client, called
  > "Claude", published by claude.ai. It asks for an MCP key (for an AI
  > assistant), which will be sent to "claude.ai". You should only continue
  > if you yourself initiated this.

  with the checkbox "I started this connection myself". The parts vary: a
  client that registered itself is called "<name>" (a name it gave itself;
  not verified), as its name is only its own say, while a metadata
  document's host vouches for it ("published by"); "an API key" or "an MCP
  key (for an AI assistant)"; and the key goes to "your own computer" (a
  loopback redirect) or the redirect's host. Allowing
  needs `confirmed: true` (else 400 `confirmation_required`); denying
  doesn't.
- **Redirect URIs**: https, http on loopback (any port), or an app's own
  scheme; matched exactly. An unknown client or redirect URI gets a 400
  without a redirect.
- **Codes** last 5 minutes and work once: a failed attempt spends one, and
  one used again revokes the key made from it.
- **Consent** is sensitive, as making a key by hand: the confirmation, a step-up (a recent
  login), never with an API key. It allows at most what the client asked for, in the studies the researcher chose (only studies they have a role in).
- **Coders' personal data** (`coders:details`: names, email addresses,
  participant ids) is never for an MCP key: an MCP client asking for it
  gets `invalid_scope`, and allowing it is a 400. An application asking
  for an API key may ask for it, with `results:read`; it is never asked
  for by default, and the consent page shows it unticked, with a warning.
