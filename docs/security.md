# Security

How AnnoTinder protects researchers' data and coders, and the settings that
go with it. Hosting: `hosting.md`. Accounts and roles: `accounts.md`. Coder
sessions: `coder-identity.md`.

## 1. Login, second factor and step-up

AnnoTinder follows the Societal Analytics Lab's Authentication standard
(lab-infra `docs/auth.md`), which it shares with AmCAT.

**The login provider.** Researchers log in with an OpenID Connect provider
(`OIDC_HOST`), ideally the institution's (with a helpdesk for account
recovery); Keycloak, Authentik, Zitadel and SURFconext work too
(`hosting.md`, "Login provider"). The server runs the
login itself (authorization code flow with PKCE) and keeps its own session in
an httpOnly cookie. It checks each requirement itself:

| Requirement | What the provider does |
| --- | --- |
| **Verified email** | `"email_verified": true` in the ID token, else the login is refused (unless `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`) |
| **A signalled second factor** (for server admins) | a claim saying 2FA was used: `OIDC_MFA_CLAIM`, `amr:mfa` (default) or `acr:<value>` (e.g. SURFconext's `acr:http://test.surfconext.nl/assurance/loa2`). Can be turned off (`AUTH_INSECURE_DISABLE_2FA`) |
| **Step-up** | honours `max_age=0` and `prompt=login`, and returns `auth_time`. Can't be turned off |
| **Session check** (should) | issues a refresh token for the scope `offline_access`, and refuses it (`invalid_grant`) once the session was ended at the provider (by the user, an admin, or disabling the user). Without it: `OIDC_SESSION_CHECK=false` |

**Who needs the second factor:** server admins, where what they do
affects others, and researchers in a study that asks for it.

- **Server admins**: the admin role applies only to a login with one;
  otherwise they work as a researcher (`GET /me`: `twoFactor.adminOff`) and
  admin endpoints answer 403 `mfa_required`. Their sensitive actions need a
  recent login (step-up, below) besides, so a recent login and the admin
  role, which only a login with a second factor has.
- **A study's sensitive actions** need what the study asks (its security,
  below): a recent login, a login with a second factor, both, or neither.
- **Everyone else** works without one, also for the sensitive actions of
  their account: those need a step-up, a recent login, without a second
  factor.
- An orange shield by the account menu advises setting one up and links to
  the provider's account page (`OIDC_ACCOUNT_URL`), where users set it up
  themselves. A passkey there also makes signing in again quick. With 2FA
  required, `OIDC_ACCOUNT_URL` is required too (the server won't start
  without it).

Coding never needs a second factor or a login. Account recovery is the
provider's job.

**Account settings.** Users manage their account at the provider, never in
AnnoTinder: their password, their second factor, their name and email
address, and signing out other devices. While someone is logged in, the
account menu has an **Account settings** link to `OIDC_ACCOUNT_URL` (`GET
/me`: `accountUrl`; only an `https:` address), and so does the message for a
login refused because the provider didn't confirm the email address (`GET
/auth/options`: `accountUrl`). Without `OIDC_ACCOUNT_URL` (allowed with
`AUTH_INSECURE_DISABLE_2FA`) there is no link.

**Step-up for sensitive actions.** These need a web session that confirmed
recently, by its login, that it is really its user: the login is at most
`AUTH_STEP_UP_MAX_AGE` seconds old (default 3600, an hour), and at most
`AUTH_STEP_UP_IDLE` seconds (default 900, 15 minutes, or
`AUTH_STEP_UP_MAX_AGE` if that is shorter) have passed since it or the last
sensitive action: each sensitive action renews that time, as GitHub's sudo
mode does. `GET /me` says until when they work (`stepUp.until`). No second
factor is needed, except that a server admin's actions need the admin role,
and a study can ask for one. The sensitive actions (those in a study need
what the study asks instead, below):

- creating or revoking API keys, and giving an API key more scopes or studies;
- letting API keys use more scopes in a study (`PUT /study/:id/key-settings`
  `keyScopes`), and allowing AI to deploy or read data there (the AI policy, below);
- resetting answers, deleting coders' data, exporting a study;
- deleting a study, and deleting an account (one's own, or an admin deleting
  a registered user's). These also ask to type what goes: the study's name,
  the account's email address (`accounts.md` §5);
- changing who is a study's ADMIN (`PUT /study/:id/users`);
- every change of who is a server admin: giving or taking the admin role
  (also inviting someone as admin), and blocking, unblocking, restoring the
  roles of, or withdrawing the invitation of someone who holds it;
- linking a new login to an account while changing providers (below);
- turning a study's security down (below).

Otherwise: 403 `step_up_required`, and the client asks the researcher to
sign in again (`?stepUp=1`). The server asks the provider for a new login
(`max_age=0`, `prompt=login`: the provider's own session would otherwise
hand back the login it has) and checks the new token's `auth_time`
(`loginError=step_up_failed` if it isn't recent). A server admin whose
step-up login had no second factor is logged in, without the admin role.
The account menu's "log in again" after setting up a second factor asks
for `prompt=login` too (`?fresh=1`).

**A study's security.** In a study, the sensitive actions (exporting it,
deleting it, resetting answers, deleting coders' data, changing its team,
letting API keys or AI assistants do more) need what the study asks
(`security`: `stepUp`, `secondFactor`; `POST /study`, `PUT /study/:id`).
Many studies hold nothing sensitive, and a second factor is a real barrier
for students, so a new study asks for neither: its sensitive actions need a
web session, never an API key. Its ADMINs choose when making it (the
dialog's **Extra security for sensitive actions** asks for both) and
change it in **Settings** › **Security**. Turning a part off is itself a
sensitive action, under the security the study has; turning one on is not.
`stepUp`: a recent login, as above. `secondFactor`: a login with a second
factor (403 `second_factor_required`: the researcher signs in again with
one; never asked with `AUTH_INSECURE_DISABLE_2FA`). The sensitive actions
of an account and of server admins keep the step-up whatever a study asks.

**Weaker security** (teaching, low-sensitivity servers). Two requirements can
be turned off; never on a server with sensitive research data. Both are
logged at start and shown as hardening warnings.

- `AUTH_INSECURE_DISABLE_2FA=true`: no second factor for server admin
  access (their sensitive actions still need a step-up), nor for a study
  that asks for one; `OIDC_ACCOUNT_URL`
  becomes optional. For providers without a usable 2FA signal (e.g. a free
  Auth0 tenant). Risk: whoever has a server admin's password or mailbox can
  manage the server.
- `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION=true`: users log in although the
  provider doesn't confirm their address. They can still claim invitations to
  that address (also the coders linked to it), use claim links and sign up
  for a team with self sign-up, so with a provider
  where people choose their own address, someone could take another's roles
  or coders.
  Domain roles and roles for everyone still need a verified address. Only for
  a provider that verifies but doesn't send the claim.

**Keys.** Other clients use keys. A key has an **audience**, where it works:

- an **API key** works on the researcher API (`/api`): made by hand for R,
  Python and other scripts, or through OAuth by an application that asks
  for the resource `<public URL>/api` (e.g. an R package);
- an **MCP key** works only on the MCP endpoint (`/api/mcp`): made through
  OAuth when the researcher allows an AI assistant on the consent page
  (`api/mcp.md`), for the resource `<public URL>/api/mcp`. The REST API
  answers it 403 `wrong_audience`; the MCP endpoint answers an API key 401
  (`wrong_audience`).

Both are made and revoked only in the web client after a step-up (or
through OAuth, after the same step-up on the consent page). A key has no
step-up, so it can do less than its user:

- it never does sensitive actions (403 `not_with_api_key`), nor manages
  access: it can't change a study's users (`PUT /study/:id/users`, also
  READ and WRITE), list its user's keys or sessions, or ask for an account
  role (403 `not_with_api_key`, also through MCP);
- it is **never an admin**: an admin's key works as a researcher's, and the
  admin API answers it 403 `admin_required`. Server admin work needs a web
  session;
- it has **scopes** (`api/researcher.md` "Scopes"), checked on every route
  (403 `insufficient_scope`): `studies:read` (studies, designs, unit
  fields and counts, coders by id and pseudo-ID, and how coding goes:
  progress, agreement, counts of closed answers), `studies:create` (new
  studies, also from examples, recipes and imports; an import comes
  paused without `studies:deploy`), `studies:write` (drafts, units, sets,
  settings, adding coders), `studies:deploy` (deploying, pausing, and a
  study's redirect URLs, which can pass coders' `$session` values to
  another site, and a crowd's participant id: `participantParam`), `units:read` (unit content, wherever it appears: units,
  unit versions, previews, a unit with its answers, the units' data in the
  results export), `results:read` (the answers themselves, coders'
  coder-level answers and `$session` values, annotations, links, the
  results export: with the units' data only with `units:read`, and
  spans' text, which quotes the unit, too), and
  `coders:details` (coders' names, email addresses and participant ids
  (`participantId`; by default also a crowd coder's pseudo-ID, below),
  only with `results:read`; also needed to change the name or email
  address of a coder who signs in, to name coders by their address in a
  coder set (importing assignments, a coder set from a column), and to be
  told which one another coder has already),
  which an MCP key never has: the MCP endpoint names coders only by their coder id and pseudo-ID. Through
  OAuth, an API key gets it only when its application asks for it (never
  by default) and the researcher ticks it on the consent page (unticked,
  with a warning); an MCP client asking for it gets `invalid_scope`, and
  the server refuses to allow it for an MCP key;
- it may be **limited to studies**: then it reaches only those (others
  answer 404, as for a stranger, and aren't listed). With `studies:create`
  it may still create studies, and reaches each one it creates (it is added
  to its list); without, it can't create any. Without a list it reaches
  every study its user has a role in;
- **in a study**, its scopes are its own, within the study's limit for its
  kind, within the user's role there: for an API key the scopes the
  study's ADMINs let API keys use (`studies.key_scopes`, by default all);
  for an MCP key what the study's **AI policy** allows (below,
  `studies.ai_level` and `studies.ai_data`; contracts `aiScopesOf`);
- it may **expire** (30, 90 or 365 days, or never for a key made by hand;
  30 or 90 days for a key made through OAuth, whose application then
  connects again: there are no refresh tokens). An expired key gets 401, as
  a revoked one.

Its owner can change a key's scopes and studies (Sessions and API keys,
`PATCH /me/keys/:id`, web session only): taking away always works; giving
a key made by hand more is sensitive, as making one; a key made through
OAuth only loses them (more needs a new consent, 403 `reconnect_required`).
Revoked and expired keys can't be changed.

**Known public clients.** The official R and Python packages connect
through OAuth with client ids built into the server (`annotinder-r`,
`annotinder-python`; `server/src/knownClients.ts`). They have no secret,
so anyone can use those ids, and the consent page can't tell the real
package from another program using its id. What protects the researcher:
these clients may only redirect to loopback (`http://127.0.0.1`,
`localhost` or `[::1]`, any port, RFC 8252), so the code, and the key made
from it with the PKCE verifier, only reach the computer that runs the
login, and they get API keys only, never MCP keys. A link to a login
someone else started sends the code to the researcher's own computer, not
theirs; what remains is another program on that computer posing as the
package. Hence the consent page's first step for each known client,
before the step-up login and the scopes: it says which package
(`annotinderr` for R, `annotinder` for Python) is connecting and to
continue only if you started this yourself with the official package, and
asks to tick "I am using the ... package". Every other client (MCP or
API, a metadata document or one that registered itself) gets the same
step by the name it states: a new client, called "<name>" (with "published
by <host>" for a metadata document, or "a name it gave itself; not
verified" for a client that registered itself), which kind of
key it asks for (an API key, or an MCP key for an AI assistant) and where
the key goes (your own computer, or the redirect's host); continue only if
you started this yourself. The server computes these texts
(`oauth.ts` `confirmationFor`) and refuses to allow any request without
`confirmed: true` (400 `confirmation_required`), so it doesn't rest on the
page alone.

A study's ADMINs see the active keys that reach it (`GET /study/:id/keys`)
and set what keys may do there (study settings, "API and MCP keys"; web
session only): the scopes API keys may use at most, and the study's **AI
policy** for MCP keys (contracts `aiPolicy.ts`):

- one **level**: "No AI" (MCP keys don't see the study), "AI can design
  and manage" (`studies:read`, `studies:write`; a new study's default, also
  one an AI assistant creates or one imported), or "AI can also deploy and
  pause" (`studies:deploy` too);
- with any AI, two **data settings**, independent of the level and of each
  other: "AI can read answers" (`results:read`) and "AI can read unit data"
  (`units:read`). "No AI" turns them off. Coders' personal data is never
  for AI.

Wherever AI could directly affect coders or expose data (deploying, and
each data setting), turning it on needs an ADMIN to confirm its statement
(`AI_CONSENT_STATEMENTS`; 400 `statement_required` otherwise: deploying
changes what coders see, open answers can quote the units) and is a
sensitive action (as the study asks). The study records who and when
per setting (`study_ai_consents`, shown in the settings), the security log
records it with the statement, and turning a setting off deletes its
record. A study export takes the API key scopes along but not the AI
policy: an import starts with a new study's, as those were decisions of
this server's users.

**Fetching from the internet.** The only thing the server fetches from an
address someone else names is an AI assistant's client metadata document
(the `client_id` URL, `api/mcp.md`): https only, no redirects, 5 seconds,
64 KB (`shared/publicFetch.ts`). It must not be a way into the networks
the server can reach, so every address the host resolves to must be public:
not loopback, private, link-local (cloud metadata services), carrier-grade
NAT, benchmarking, documentation, multicast or reserved networks, nor the
IPv6 ones (`::1`, `fc00::/7`, `fe80::/10`, ...), nor an IPv4 address
written in IPv6 forms (mapped `::ffff:7f00:1`, compatible, NAT64
`64:ff9b::/96`, 6to4 `2002::/16`, Teredo). The check is in the connection's
own address lookup, so the address checked is the one connected to: a host
that changes its address in between (DNS rebinding) can't slip through.

The operator can make a key on the command line
(`packages/server/README.md`, "API keys"); the same holds for it.

**No role, no study.** A study the user has no role in answers 404, the same
as a study that doesn't exist, so ids don't tell which studies a server has.
403 is for a role that is too low.

**Development mode** (`AUTH_DEV_MODE=1`): `x-dev-role` / `x-dev-email`
headers instead of a login, and `POST /api/auth/dev-login` (`{ email }`,
with `x-annotinder: 1`), which logs in as that address without a provider
(the e2e tests and the benchmark sign coders in with it). The server refuses to start in this mode unless
it listens on localhost only. Never on a server others use.

**Hardening warnings** (top of *Server admin*; `GET /admin/warnings`):

| Warning | Meaning |
| --- | --- |
| 2FA not required | `AUTH_INSECURE_DISABLE_2FA` is set |
| Email verification not required | `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION` is set |
| Roles for unverified email addresses | users with roles whose address wasn't confirmed (marked in *Users*): check they are the right people |
| No 2FA signal | admins logged in recently without the 2FA claim: if they did use one, check the provider and `OIDC_MFA_CLAIM` |
| Migration not finished | `OIDC_PREVIOUS_*` is set: how many users haven't linked their new login; remove the settings after `OIDC_PREVIOUS_UNTIL` |
| No session check | `OIDC_SESSION_CHECK=false`: a user who is disabled at the provider keeps their open sessions until these expire (at most `AUTH_SESSION_MAX`) |

**Who someone is**: their login at the provider (`iss` + `sub`), not their
address. Safeguards keep a later owner of an address from getting someone's
roles (`accounts.md` §2, "Safeguards"). **Changing providers**: `accounts.md`,
"Changing providers".

**Linking a login** (`/auth/login?link=1`) decides who can log in as a user
from then on, so the server allows it only:

- while the server moves providers (`OIDC_PREVIOUS_*` set, before
  `OIDC_PREVIOUS_UNTIL`);
- from a session that logged in with the previous provider;
- for a user who has no login at the current provider yet (one per provider);
- with a recent login: if the session's isn't recent, the server first asks
  for a step-up login at the previous provider, then goes on;
- with a login the current provider asks for then and there (`prompt=login`),
  whatever session the browser has there;
- with a login that isn't another account's already.

Anything else comes back with `loginError=link_failed`.

**Two logins.** The server asks the provider for the scopes `openid email
profile offline_access` (without `offline_access` when
`OIDC_SESSION_CHECK=false`). From the ID token it takes who it is (`sub`),
the email address, whether it is verified, the name (`name`, for display
only), whether a second factor was used and `auth_time`. The provider's own
session (single sign-on, per browser; on Keycloak until **SSO Session Idle**
or **SSO Session Max**) is separate: it decides whether the next login needs
a password, not how long AnnoTinder stays logged in (that is AnnoTinder's
own session, below). A sign-out in another application ends the provider's
session, not AnnoTinder's (no back-channel logout). But a session that is
ended deliberately at the provider ends in AnnoTinder too, through the
session check (below): a user disabled by an admin, a device signed out in
the account settings (Keycloak: **Device activity**). A second factor set up
at the provider counts from the next login; blocking a user in AnnoTinder
(`users.blocked_at`) refuses their session at once.

**The session.** A random key in an httpOnly, `SameSite=Lax` cookie
(`Secure` over HTTPS); the database has only its hash. It ends after
`AUTH_SESSION_IDLE` seconds without activity (default 1800, 30 minutes), and
`AUTH_SESSION_MAX` seconds after the login (default 86400, 24 hours); then
the user logs in again. Activity is a request that changes something, or the
client reporting that the user types, clicks or scrolls (`POST
/auth/activity`, at most every 5 minutes while they do): reading, such as the
pages the client refreshes on its own every few seconds, doesn't keep a
session. The server writes the time of the last activity at most once a
minute. The cookie is sent once, at login, and lasts `AUTH_SESSION_MAX`; the
server ends the session sooner without activity. When a session ends while
the researcher is at work, the client keeps the page as it is and asks them
to log in again; unsaved design edits are kept in the browser and offered
after the login (`client.md` §7). A new login ends the session it replaces
(the one of the cookie the browser had); every login, and the server every
hour, removes the sessions that have ended (`coder-identity.md` §7). Coders
code without a session: a coder who logged in keeps coding on the device
when the login ends (`coder-identity.md` §5).

**The sessions page.** Researchers see their live sessions on **Sessions
and API keys** (`/research/sessions`, from the account menu), with their API
keys and their recent account activity (§7): for each session the browser
at login, coarsely (browser and operating system, "Firefox on Linux", from
the `User-Agent`; never the header itself or versions, `sessions.device`),
the client address it logged in from (`sessions.address`), when it started
and was last active, whether it had a second factor, and which one is this
browser; for each key its activity of the last 7 days and the address it
was last used from (§7). They
end any other session, or all of them at once (`/me/sessions`,
`api/researcher.md`); this one ends with Log out. Ending a session revokes
its refresh token, so its offline session at the provider ends too
(`security_log`: `session_ended_by_user`). It needs no step-up: it only
takes access away. Web sessions only: an API key can't list or end
sessions. The page links to the provider's account settings, where the
user sees and ends their sessions there too (Keycloak: **Device
activity**), which ends them here through the session check.

**The session check.** With `offline_access`, the provider keeps an offline
session for each login: a session of AnnoTinder alone, which outlives the
provider's sign-in session and is listed with the user's sessions there.
The server keeps its refresh token with AnnoTinder's session. While the
session is used (any request that reads it, a researcher's or a coder's), and
its last check is at least `OIDC_SESSION_CHECK_INTERVAL` seconds ago
(default 300, 5 minutes), the server refreshes the token at the provider the
session logged in with, and keeps the new one (providers may rotate it):

- the provider refuses (`invalid_grant`): the session was ended there, and
  AnnoTinder's session ends now (the request is answered as without a
  login; `security_log`: `session_ended_at_provider`). So a session ended at
  the provider ends here within 5 minutes of its next use;
- the provider can't be reached or answers with another error: the session
  goes on, the server logs a warning, and tries again an interval later (the
  attempt counts as a check, so a provider that is down isn't asked at every
  request);
- the new ID token brings the current email address, whether it is verified,
  and the name: these are updated in `users`. A new address replaces the
  stored one (and claims its invitations, as at a login) only when the
  provider confirms it (or with `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`);
  an unconfirmed new address leaves the stored address and its confirmation
  as they were, so it never takes another's invitations or coder. The
  stored address the provider no longer confirms doesn't end the session; it
  stops the roles that need a verified address and signing in as a coder,
  and the next login is refused (unless
  `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`). The session's login (the
  second factor, `auth_time`) stays as it was: a refreshed ID token may not
  say;
- concurrent requests of one session share one check.

When AnnoTinder's session ends (logout, the user ending it on the sessions
page, a new login replacing it, its time
limits at the hourly sweep or a login, account deletion, a user blocked),
and when a login is refused (an unconfirmed address, a blocked user, a link
that fails), the server revokes its refresh token at the provider (RFC 7009), so the
provider's list of sessions stays right. Revoking happens in the
background: a provider that can't be reached is logged, and stops nothing.

**Tokens at rest.** The session keeps the provider's refresh token and its
latest ID token (for logout, below), encrypted with AES-256-GCM: the key is
derived from `ANNOTINDER_SECRET` (HKDF-SHA256, for this purpose only), with
a random IV per value. They are never sent to the browser, never logged,
and deleted with the session. A database backup holds them only encrypted.
A token that can't be decrypted (`ANNOTINDER_SECRET` changed) ends its
session at its next check: the user logs in again. Sessions from before the
session check (AnnoTinder 0.9.0) have no refresh token: they aren't checked,
and end by their time limits.

**`OIDC_SESSION_CHECK=false`** turns the check off, for a provider without
`offline_access`: the server doesn't ask for the scope, and sessions end
only by their time limits or a logout here. A hardening warning says so.

**Logout.** `POST /auth/logout` (with `x-annotinder: 1`) deletes the
session and its cookie, and revokes the session's refresh token (its offline
session at the provider). When the login's provider publishes an
`end_session_endpoint`, the answer names where the browser goes next: that
endpoint with `id_token_hint` (the session's latest ID token), `client_id` and `post_logout_redirect_uri` (`ANNOTINDER_PUBLIC_URL`
+ `/`), so the provider's session ends too (OpenID Connect RP-Initiated
Logout) and the next login asks again. A session of the previous provider
(`OIDC_PREVIOUS_*`) goes to that provider. Without the endpoint, an ID
token or a reachable provider, logout ends AnnoTinder's session only.

**The security log** (`security_log`, per user) records, each with the
client address of the request that did it (`address`, §7):

| Event | When | Details |
| --- | --- | --- |
| `login` | every login | the provider, whether a second factor was used, whether it was a step-up login, an unconfirmed address, the browser (as on the sessions page) |
| `identity_linked` | a login was linked to the account | the provider |
| `session_ended_at_provider` | the session check ended a session the provider had ended (the address: of the request that found it) | the provider |
| `session_ended_by_user` | the user ended other sessions on the sessions page | the session's id, or how many others ended |
| `api_key_created`, `api_key_revoked` | | the key's id and label; made: its scopes, studies and expiry, for a key made through OAuth its audience and `client` (its client id; the address is the application's, which got the key) with `via: "web"` (allowed on the consent page) |
| `api_key_changed` | a key's scopes or studies were changed | the key's id and label, its scopes and studies, and what they were before |
| `key_scopes_changed` | a study's ADMIN changed the scopes API keys may use there | the study, the scopes, and what they were before |
| `ai_access_allowed`, `ai_access_withdrawn` | a study's ADMIN turned a setting of its AI policy on or off | the study and the setting (`design`, `deploy`, `results`, `units`); on, for deploying and data: the statement they confirmed |
| `study_exported` | a study export was downloaded | the study |
| `answers_reset` | answers were reset (`POST /study/:studyId/annotations/reset`) | the study, and how many answers were retired |
| `study_deleted` | | the study's id and name |
| `study_users_changed` | a study's users were changed | who went from which role to which, roles restored |

A user's log is deleted with their account, and entries older than
`ANNOTINDER_SECURITY_LOG_DAYS` every hour (§7). What admins do (also
deleting a user) is in `admin_log`, with the admin's email address.

## 2. Headers

Every response (`shared/securityHeaders.ts`):

| Header | Value | Why |
| --- | --- | --- |
| `X-Content-Type-Options` | `nosniff` | no guessing file types |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | coder links carry their secret: other sites see only the origin |
| `Permissions-Policy` | camera, microphone, geolocation, payment, USB off | unused |
| `Cross-Origin-Opener-Policy` | `same-origin` | opened pages can't reach back |
| `Strict-Transport-Security` | `max-age=31536000` | with an `https` `ANNOTINDER_PUBLIC_URL` |

Pages also get a **Content Security Policy**: everything from the own origin,
plus:

- `script-src 'self' 'wasm-unsafe-eval'` (QuickJS is WebAssembly) and one
  hash: the `::html` frame's height script. The frame has its own stricter
  policy: no other scripts, no requests.
- `style-src 'self' 'unsafe-inline'` (React, the code editor, style blocks).
- `img-src` and `media-src` also `https:`, `data:`, `blob:` (units show web
  images and media).
- `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`.
- `frame-ancestors 'self'` plus `ANNOTINDER_FRAME_ANCESTORS` (e.g. AmCAT);
  without those also `X-Frame-Options: SAMEORIGIN`.

The end-to-end tests fail on any policy violation
(`packages/e2e/tests/fixtures.ts`).

## 3. Rate limits

Generous ceilings against floods and guessing, not fraud detection (that is
what answer timings are for, `coder-identity.md` §10). Each kind of request is
counted per address or per user, in windows of a fixed length
(`shared/rateLimit.ts`):

| Kind | Per | Window | Default |
| --- | --- | --- | --- |
| New coder sessions: a device without a session in a study asking for one (also guessed links) | address | 10 minutes | 500 (`ANNOTINDER_NEW_SESSIONS_PER_ADDRESS`: a number, or `off`) |
| Redeeming continue links | address | 1 minute | 30 |
| Joining a team's study: the join screen and **Join**, also with a claim link (`/coder/join`) | address | 1 minute | 30 |
| The recruiter page (`/recruit`) | address | 1 minute | 60 |
| Logging in: starting a login and coming back from the provider | address | 1 minute | 60 |
| Researcher API (`/study`, `/me`, `/admin`; also a session's activity and logout, `/auth/activity`, `/auth/logout`), before the request is authenticated | address | 1 minute | 6000 |
| Researcher API, once authenticated | user | 1 minute | 1200 |
| All coder requests (`/d`, `/coder`; in memory, per process) | address | 1 minute | 10,000 |
| AI assistants registering as OAuth clients (`/oauth/register`) | address | 1 minute | 10 |
| AI assistants: the other OAuth endpoints and `/mcp` | address | 1 minute | 600 |

- **Per researcher user**: one user's requests are one count, whatever
  address they come from and whether by session or by any of their API keys.
  The limit per address comes first and is higher, so a department behind one
  address fits, and requests with made-up credentials are still counted.
- **New sessions** are only a brake: a class or a university network shares
  one address, so the default is high. Lower it only if you know who codes.
  Counted in `runtime/requestCoder.ts` (`countNewSession`), in two places:
  - a request of a device that has no session in the study, before the
    session is looked for or started (`beforeNewSession`). Whether a device
    has a session is what the database says, not whether the request has a
    device cookie: a made-up cookie counts like none. So does a request that
    asks for a new session (`x-new-session`). Other requests of a device
    that has a session never count;
  - a request the server refuses before it loads the study, with 404
    `link_not_found` or a preview's 401 (`loadRuntime`): a guessed link
    secret, study id or preview token.
- **Sessions per coder.** A coder has at most 5 sessions in a study
  (`MAX_SESSIONS_PER_CODER`; 403 `coder_session_limit`,
  `coder-identity.md` §4). Not a rate limit and not a setting: a new session
  of a known coder (a known participant id) doesn't use up the link's `maxCoders`, so without it
  one participant could fill a study with sessions.
- Over a limit: 429 `rate_limited` with `Retry-After` (the seconds until the
  window ends); the coding client waits and retries.
- Counts live in an `UNLOGGED` Postgres table shared by all processes, except
  the last row.
- `ANNOTINDER_RATE_LIMITS=off` turns them all off (e.g. a load test from one
  machine).

**Whose address.** Anyone can send a header that names an address, so the
server believes one only from what the operator says is in front of it,
`ANNOTINDER_TRUST_PROXY` (`shared/clientAddress.ts`):

| Value | In front of the server | The address is |
| --- | --- | --- |
| `none` (default) | nothing: browsers connect to it | the connection's |
| `proxy` (`compose.yml` sets it) | one reverse proxy (Caddy, nginx), the only way in | the last entry of `X-Forwarded-For`, which that proxy wrote |
| `cloudflare` | Cloudflare in front of that proxy | `CF-Connecting-IP`, for requests the proxy got from one of Cloudflare's addresses; for others as `proxy` |

Any other value and the server doesn't start. It says
at start-up where it takes addresses from. With `proxy` behind Cloudflare,
all visitors behind one Cloudflare address share a count: `hosting.md`, "The
visitor's real address".

## 4. Exported data

Coders' text goes into the downloaded CSV files as written: nothing is added
or escaped, so R and Python read what the coder typed. Spreadsheets run a
cell starting with `=`, `+`, `-` or `@` as a formula ("CSV injection"), so
the CSV files are not for a spreadsheet program: the Download page says so
next to the CSV choice, and `README.txt` in the download repeats it. For
looking at the data in a spreadsheet the download offers Excel (.xlsx),
whose text cells are plain text and never run as formulas
(`client/src/lib/admin/xlsx.ts`).

The stored results download (the raw export) and the study export hold
coders' answers; who can get them, and when they are removed:
`api/researcher.md` (`exportResults`, `exportStudy`).

## 5. Coders

- **Sessions** are a device cookie (`coder-identity.md` §4): httpOnly, only a
  hash stored. A participant id is a label: a link with a known participant
  id on a new device doesn't continue that session.
- **Continue links** (of coders who joined by the link, `coder-identity.md` §4) add a device to
  a session: 24 random bytes, one per session, usable more than once, with
  no expiry of their own (the session's own rules decide whether it can
  still be opened). The token is stored as it is
  (`coder_sessions.continue_key`), not as a hash: the coder can see and copy
  it again any time, and nothing long-lived may depend on
  `ANNOTINDER_SECRET` (an encrypted or keyed value would break when the
  secret is rotated). Whoever can read the database can read the answers
  anyway. Against a leaked link the coder sees the session's devices,
  removes the ones that aren't theirs and makes a new link (the old one
  stops working). Redeeming is rate limited per address (§3); a guessed
  token finds nothing. Study exports leave continue links out: an imported
  study's sessions have none until the coder asks again. Coders who sign
  in have none (they sign in on the other device).
- **Deletion links** (`coder-identity.md` §8) carry a session's deletion
  key: 24 random bytes, made when the coder stops for good or asks for it
  on the end screen, stored as it is (`coder_sessions.deletion_key`), with
  no expiry. Whoever holds the link can ask for that session's answers to
  be deleted (`POST /deletion`), and nothing else: it shows no answers and
  opens no session, and the researchers decide on the request. Asking is
  counted per address as a new session is (§3); a guessed key finds
  nothing.
- **A team's coders** are found by the login (`coders.user_id`), never by
  the address it has now: a login's coder is the one the researchers'
  address linked it to (as the address's shadow user, taken over only by a
  login whose provider confirms that address), or the one it signed up as
  or claimed. Self sign-up (`coder-identity.md` §5) makes only a new coder
  of a team, only for a login with a confirmed address (at the study's
  domain, where it has one), and never takes over an existing coder.
- **Claim links** (`coder-identity.md` §5) make whoever uses one a team's
  coder who has no account: 32 random bytes, of which only the SHA-256 is
  stored (`coders.claim_key_hash`), shown once to who made it. Made only
  with a WRITE role by who may see coders' details, never through MCP, and
  logged (`claim_link_made`). One per coder, used once, for 30 days, and
  dead once the coder has an account. Using one needs a login with a
  confirmed address, and an explicit **Join** (opening the page claims
  nothing); it is refused for a login that already is a coder of the study
  or whose address is another coder's. Rate limited per address (§3); a
  guessed token finds nothing (404 `claim_invalid`, the same for every
  reason). A coder's personal link from 0.10, of a coder linked to no login
  and not revoked, is their claim link for 90 days after the update: its
  128-bit secret was given to that coder only (and seen by the study's
  researchers, who can make claim links anyway); only its hash is kept,
  and the link row gets a random secret, so the Coders page shows no
  working token.
- **A device's own session claims its coder** (`coder-identity.md` §5)
  only for a team's coder without an address, linked to no login (one
  who can't code otherwise), never a crowd's: the proof is the device
  key, derived from the device's random id, which stays in its `HttpOnly`
  cookie. The same login, Join and refusals as a claim link, and the same
  rate limit.
- **Joining a team's study** (`coder-identity.md` §5) needs an explicit
  **Join**: opening the link stores nothing, and a coder gets no units or
  session before. The join screen shows the study's researchers (role
  users with a login) only to a login that may join: a coder of the study,
  a login self sign-up takes, a valid claim link's login, or a researcher
  of the study; anyone else gets 403 `email_not_allowed` or 404. A coder
  who left gets 403 `coder_left` on every session request.
- **Connections** (`coder-identity.md` §5) are made only from user roles
  that apply (not one the safeguards turned off, such as an old
  invitation taken by a new owner of the address) and joined coders with
  a login, never from a domain's or everyone's role, invited users or a
  crowd. A name and address show only while the
  two share a study now, or when the other chose **always**; the
  connections list (`GET /me/connections`) answers only a web session,
  never an API key or MCP, and a user's tags are seen only by that user.
  The suggestions in Add coders and Who has access come from that list,
  so they show nobody whose address the user may not see.
- **Blocked coders** (`coders.blocked_at`) get 403 `coder_blocked` on
  every session request, whatever device, link or login they come with.
- **The recruiter page** (of a crowd's study, `api/researcher.md`) is read
  without signing in, by a secret as unguessable as a link's (128 random
  bits). The secret is the address's fragment, which browsers don't send to
  a server; the page sends it in the `x-recruiter-secret` header, and the
  server compares it in constant time. A wrong secret, a page turned off or
  renewed, and an unknown or suspended study, or a team's study, get one
  404;
  requests are rate limited per address (§3). The page gives counts of
  sessions, the study's link and its public title: no answers, coder ids,
  participant ids or email addresses, nor the study's own name. Study
  exports leave it out.
- **Coders' personal data** (names, email addresses, participant ids marked
  personal data) is kept apart from their random ids, which are all that
  sessions, links, sets, results and the deletion log name; it is shown
  only to who has a role in the study, to an API key only with the scope
  `coders:details`, and never through MCP (`maySeeCoderDetails`,
  `coder-identity.md` §2).
- **A crowd's participant id** (e.g. a panel's `PROLIFIC_PID`) is
  pseudonymous unless the researcher marks it personal data
  (`participantParam.personalData`): the researcher is responsible for
  that. By default it is the coder's pseudo-ID as well, which an API key
  with `studies:read` and MCP see. Marked personal data, a new coder gets
  a random pseudo-ID, and the participant id is shown only with coders'
  details, never to MCP. Coders who joined keep the pseudo-ID they have.
- **The email addresses of coders who sign in** (`coders.email`, entered by the
  researchers, or the coder's own login's when they signed up; `coder-identity.md` §2) say who may sign in as which coder.
  Everyone with a role in the study sees them (the Coders page); changing
  them needs WRITE. They are in a results download only when the researcher
  chooses, in study exports (the researchers' own data), and never in the
  deletion log. The address a session signed in with
  (`coder_sessions.email`; a session started by the link has none) is only shown and
  exported for coders who sign in, and goes into a results download (`sessions.csv`;
  the raw export's `sessions.jsonl`) only as coders' details do: when the
  researcher chooses to include email addresses.
- **Logging in** on a link starts the session with the login's email only
  for a coder who signs in (`coder-identity.md` §5).
  A login that is just there in the browser never ends up on a session
  started by the link, and never finds one. When such a session would
  start, a login whose address is one of the study's coders who sign in
  continues as that coder; a researcher of the study is asked first (and
  their session is marked as theirs); anyone else is told that they take
  part anonymously, before anything is stored (409 `anonymous_start`).
- **Requests that show nothing of a study** (no link, device, continue link,
  deletion key or login of it) get one 404, the same whether the study exists, is
  deployed or is suspended, and the study isn't loaded for them
  (`api/coder.md`). A server process keeps at most 200 studies and
  previews loaded (`architecture.md` §3).
- **`::html`** content runs in a sandboxed frame with an opaque origin: no
  access to the app, cookies or network.
- **CSRF**: every API request needs `x-annotinder: 1`; cookies are
  `SameSite=Lax`.

## 6. Settings

| Variable | |
| --- | --- |
| `OIDC_HOST`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | the login provider (§1) |
| `OIDC_MFA_CLAIM` | the second-factor claim: `amr:mfa` (default) or `acr:<value>` (§1) |
| `OIDC_ACCOUNT_URL` | the provider's account page: the Account settings link, where users set up a second factor; required unless `AUTH_INSECURE_DISABLE_2FA` (§1) |
| `OIDC_SESSION_CHECK` | `false`: no session check with the provider, and no `offline_access` (§1) |
| `OIDC_SESSION_CHECK_INTERVAL` | seconds between session checks of a session in use (default 300) |
| `OIDC_PREVIOUS_*`, `OIDC_PREVIOUS_UNTIL` | the previous provider while changing (`accounts.md`) |
| `AUTH_SESSION_IDLE` | seconds a session lasts without activity (default 1800; at least 600) |
| `AUTH_SESSION_MAX` | seconds a session lasts after the login (default 86400) |
| `AUTH_STEP_UP_MAX_AGE` | seconds after a login that sensitive actions work (default 3600) |
| `AUTH_STEP_UP_IDLE` | seconds after that login or the last sensitive action that the next one works (default 900, or `AUTH_STEP_UP_MAX_AGE` if shorter) |
| `AUTH_INSECURE_DISABLE_2FA` | `true`: no second factor required for server admin access (§1) |
| `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION` | `true`: unverified addresses can log in (§1) |
| `AUTH_DEV_MODE` | `1`: development headers, localhost only |
| `ANNOTINDER_PUBLIC_URL` | the public address; `https` turns on HSTS |
| `ANNOTINDER_FRAME_ANCESTORS` | origins that may frame AnnoTinder (§2) |
| `ANNOTINDER_TRUST_PROXY` | `none` (default), `proxy` or `cloudflare`: what is in front of the server, where the client addresses of rate limits and logs come from (§3, §7) |
| `ANNOTINDER_SECURITY_LOG_DAYS` | days the security log is kept (default 365; §7) |
| `ANNOTINDER_ADMIN_LOG_DAYS` | days the admin log is kept (default 730; §7) |
| `ANNOTINDER_RATE_LIMITS` | `off`: no rate limits (§3) |
| `ANNOTINDER_NEW_SESSIONS_PER_ADDRESS` | new coder sessions per address per 10 minutes (default 500), or `off` (§3) |
| `ANNOTINDER_SECRET` | signs login state, preview links and download links, and encrypts the provider's tokens kept with sessions (changing it ends logged-in sessions at their next check); at least 32 characters, required with `DATABASE_URL` |
| `ANNOTINDER_ADMINS` | addresses that get the admin role at login, if the provider confirmed the address |

## 7. Logs and retention

AnnoTinder records what is needed to answer three questions, and no more:
who changed this study, and how; was my account used by someone else; and
what did the server's admins do. Never the content of what was done (unit
texts, answers and designs are in the study itself), no request bodies.
Each kind of record has its purpose, its audience and its retention; the
hourly sweep that removes ended login sessions also deletes what is older
than it is kept (`shared/retention.ts`).

| Kind | What | Who sees it | Kept |
| --- | --- | --- | --- |
| **The study's history** (`study_changes`) | who changed what in a study, and how (the web client, an API key, an AI assistant over MCP): settings, the team, key scopes, the AI policy, design versions, units, unit fields, sets, coders, links, deploys, pauses and resumes, answers reset. Counts and ids, never content, names or email addresses | everyone with a role in the study (`GET /study/:id/history`, the Overview) | with the study; in its export without this server's users and keys |
| **The security log** (`security_log`, §1) | per user: logins (provider, second factor, step-up, browser), identities linked, sessions ended, keys made, changed and revoked, and sensitive actions (study exported, answers reset, study deleted, its users, key scopes and AI policy changed), each with the client address | the user (`GET /me/activity`: the last 90 days, "Recent account activity" on the Sessions and API keys page) | `ANNOTINDER_SECURITY_LOG_DAYS` (default 365), and deleted with the account |
| **Key activity** (`api_key_usage`) | per key and day (UTC): how many requests, how many of them wrote (not GET), and the client address it last came from that day | the key's owner (`GET /me/keys`: the last 7 days and the last address); a study's ADMINs the counts of the keys that reach the study, never their addresses (`GET /study/:id/keys`) | 90 days, and deleted with the key's account |
| **The admin log** (`admin_log`) | what server admins did, by the admin's email address (kept when the admin's account goes) | server admins (*Server admin › Log*) | `ANNOTINDER_ADMIN_LOG_DAYS` (default 730) |

Besides these: deploys are also in `deployment_versions` (who, how, which
key), the last save of a design version in `design_versions.updated_by`,
coders' data deleted in `session_deletions`, a key's last use in
`api_keys.last_used`, and the request log on stdout (`hosting.md`, "Logs":
no query strings, bodies, headers or addresses). Coders' own activity is
research data (sessions, answers, timings), not logged separately. Nothing
in these records is shown to an AI assistant (MCP).

**Why these periods.** A year of security log covers the period in which
an incident is usually found (ISO 27001 and NIS2 practice ask for 6 to 12
months), without keeping a history of someone's working days for longer.
Admin actions are rare, and their history matters longer: two years. Key
activity is for noticing a key in use that shouldn't be: 90 days.

**Key activity is counted, not logged.** The server counts a key's
requests in memory and writes them, with `api_keys.last_used`, at most once
a minute per key (`shared/keyUsage.ts`), and before the counts are read, at
the hourly sweep and at shutdown: no extra write per request. A call
through the MCP endpoint counts once (a write if it changed something),
however many requests it makes inside the server.

**The study's history** is written in one place: the middleware that sees
every study write that succeeded (`researcher/events.ts`), with the action
named by the route; a handler that knows more adds counts
(`shared/studyChanges.ts`, `architecture.md` "The study's history").

**Client addresses.** The security log, login sessions
(`sessions.address`, at login) and key activity (the last address of the
day) keep the client address, for the user to recognize their own logins
and keys and notice someone else's: security is a legitimate interest for
them (GDPR recital 49). They are kept as long as the records they are in,
and are personal data: the privacy statement says so. The address is the
one the rate limits use (`shared/clientAddress.ts`, §3), so
`ANNOTINDER_TRUST_PROXY` must say what is in front of the server: with
`none` behind a proxy, every record has the proxy's address; with `proxy`
on a server browsers reach directly, a header can make one up. Coders'
addresses are never stored (only counted for the rate limits, for a
minute). The proxy in front (Caddy, Cloudflare) may keep its own logs,
under the operator's retention.
