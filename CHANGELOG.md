# Changelog

What changed for the people who use AnnoTinder: researchers, coders and
those who run a server. Server, client and contracts are released together
under one version.

## Unreleased

### Breaking changes (0.10.0)

Coders get random ids. A coder's id (`coder`: the API, `$session.coder`,
every file of the results) is now 8 random characters, local to the
study, e.g. `k7m2q9xt`, and says nothing about the person. Names, email
addresses and panels' participant ids are columns of their own, personal
data, shown only to who may see them (`docs/coder-identity.md` §2).

- **The API names coders by id only.** `GET /study/:id/coders` gives
  `coder`, `kind`, `pseudonym` and the units; `?details=true` also `name`,
  `email` and `participantId` (a role in the study). Its pages go by
  `after=<coder id>`; `id` is gone. `POST /study/:id/coders` takes
  `{ coders: [{ name, email? }] }` and returns the new coders with their
  ids; `PATCH /study/:id/coders/:coder` changes `name`, `email` or
  `pseudonym` by id. `POST /study/:id/coders/delete` takes `sessionIds`
  and `coders` (ids; `emails` is gone) and `participantIds: "keep" |
  "hash"`, required where a deleted coder has a participant id (400
  `participant_ids_choice`). The deletion log has `participantId` and
  `participantIdHash`; `POST /study/:id/coders/deletions/search` finds
  pasted participant ids in it. The 409 `coder_is_expert` is gone.
- **The units' `coder_set` holds coder ids.** Uploading a CSV still takes
  what people write: each value is an email address, else a name, else an
  exact coder id. Recipes (`POST /study/from-recipe`) name their coders and
  `coder_set` by name (`coders: [{ name, email? }]`).
- **The design format**: `participantParam` replaces `coderParam` (the
  URL parameter with a panel's participant id). `$session.coder` is the
  coder's random id; new are `$session.coder_name`,
  `$session.participant_id`, `$session.email` and `$session.pseudonym`. A
  crowd's return link uses `$session.participant_id`.
- **Results**: every file names coders by id; `coders.csv` has `pseudonym`
  and `kind`, and their name, email address and participant id only as you
  choose when you download. `deleted_coders.csv` has `participant_id` and
  `participant_id_hash`; ids that looked like email addresses are no longer
  logged as `sha256:<hash>`.
- **Existing studies are converted when the server updates** (a database
  migration): coders keep their ids, which become an expert coder's name
  or a crowd coder's participant id, and get a pseudonym; crowd sessions
  without a coder get one; designs' `coderParam` becomes `participantParam`,
  and in a crowd's designs (and the study's redirect settings)
  `$session.coder` becomes `$session.participant_id`. A URL parameter
  named `coder_name`, `participant_id`, `email` or `pseudonym` (built in
  now) gets `_param` after its name (its key in links stays). A crowd's
  deletion log gets the deleted participant ids, and expert coders who
  signed in with their address where the study requires it have it
  confirmed. Study exports from earlier releases are converted the same way
  when imported.
- **Design format 2.** Designs of AnnoTinder 0.9 (format 1: design files,
  recipes, the design API with `formatVersion: 1`) are converted the same
  way when they come in.

API keys have scopes, and deploy checks are data:

- **API keys have scopes and may expire.** `POST /me/keys` takes
  `{ label, scopes, expiresInDays }`; a key gets 403 `insufficient_scope`
  for what its scopes don't allow (`studies:read`, `studies:write`,
  `studies:deploy`, `results:read`, `coders:details`; `docs/api/researcher.md`
  "Scopes"). Coders' names, email addresses and participant ids need
  `coders:details`. Existing keys get every scope and no expiry.
- **A refused deploy** answers 400 `deploy_invalid` with `deployIssues`
  (`{ code, severity, params, coders?, units? }`; coders by their coder id,
  never by name), and a deploy's `warnings` are such issues too, no longer
  texts. `assignment_invalid` and `undeclared_fields` as codes of a refused
  deploy are gone (`undeclared_fields` is an issue's code now).
- **API keys don't manage access**: changing a study's users (`PUT
  /study/:id/users`, also READ and WRITE), listing one's keys (`GET
  /me/keys`) and asking to become a researcher answer a key 403
  `not_with_api_key`. A preview needs `results:read`, and setting a study's
  `redirectUrls` needs `studies:deploy`. An AI assistant's key (made
  through OAuth) works only through `/api/mcp`: 403 `assistant_key`
  elsewhere.
- **OAuth token requests** need the authorization request's `redirect_uri`
  and a well-formed `code_verifier` (400 `invalid_request`). The consent
  page shows who vouches for an assistant (its metadata document's host, or
  "unverified"), no longer the home page it states (`OAuthClientInfo.uri`
  is now `verifiedHost`).

### For researchers

- **AI assistants (MCP)**: connect Claude or another assistant to
  `<server>/api/mcp` (`docs/api/mcp.md`). It reads your studies, creates
  and edits them as drafts (designs, units, sets), and deploys or pauses
  them: deploying shows a dry run first, and happens only after you agree.
  You choose on a consent page what it may do and for 30 or 90 days, after
  logging in with a second factor; it gets an API key you can revoke. It
  never sees unit texts, answers, or coders' names, email addresses or
  participant ids: coders only by their coder id and pseudonym.
- **API keys** on the Sessions and API keys page have scopes (what the key
  may do), an expiry, and say which assistant they were made for. A study's
  ADMINs see the keys that reach the study (Team).
- **The deploy history** says who deployed each version, and how (the
  web, an API key, an AI assistant).
- **Coders have names you can change** and a **pseudonym** ("fast blue
  heron"), also changeable, and made from the name or email address if you
  like (`k***s@uni.nl`). The Coders, Units, Links, Results and Preview
  pages show coders as `[id] name` (or email address, participant id,
  pseudonym, whichever they have and you may see). **Add coders** takes
  names; with "these are email addresses" the address is what the coder
  signs in with, and a shortened form of it their name.
- **Downloading results** asks per detail of the coders (name, email
  address, participant id) whether it goes along, with no default: include
  or leave out, a participant id also as its SHA-256 hash, to match it with
  the panel's. The browser remembers your choice per study. The README says
  how the hash is made (with R and Python).
- **Confirmed email addresses**: an expert coder's address counts as
  confirmed once they sign in with it where the study requires sign-in
  (`coders.email_verified_at`; changing the address makes it unconfirmed
  again). The Coders page says "confirmed" or "not confirmed" next to each
  address; the API's coder details have `emailVerifiedAt`, and a download
  with the email addresses has `email_verified_at` next to them in
  `coders.csv`.
- **Deleting coders** asks what the deletion log keeps of their
  participant ids (the ids, or only their hash), and lists them to copy for
  the panel. **Delete all requests** deletes every open deletion request
  at once. The deletion log can be searched by pasted participant ids.
- Script conditions list the coders they name, and offer
  `$session.coder is <name>`.
- **Uploading units whose `coder_set` names new coders** offers to add
  them as expert coders, by name, or as email addresses (to sign in with).
- **API keys** without a second factor: the dialog now says that creating
  and revoking keys needs a login with a second factor, and where to set
  one up, instead of sending you back to the login provider again and
  again. A step-up login that didn't work now says why.
- The account menu shows your name (from the login provider) above your
  email address, and always has an **Account settings** link to the login
  provider's account page (password, second factor, other devices). The
  admin's user list and a study's Team list show names too.
- **Sessions and API keys**: a page (from the account menu) with the
  browsers you are logged in on (which browser, when you logged in and
  were last active), to end any of them or all others at once, and your
  API keys, which were in a dialog before. It links to your login
  provider's account settings, where you see and end your sessions too.
- **Live updates**: a study's pages update by themselves when it changes
  elsewhere: a colleague in another browser, a script with an API key, an
  AI assistant, or coders answering (their progress, at most every 5
  seconds). The pages no longer refresh every 10 or 30 seconds. The
  Results page marks its views out of date and keeps its Refresh button.
  An open design without unsaved edits shows a colleague's save; with
  unsaved edits it keeps them, and saving asks what to do, as before.
  Scripts can follow a study too: `GET /api/study/<id>/events`
  (`docs/api/researcher.md`).

### For coders

- **Sign in with another account** (when the signed-in account has no
  access to the study) now also logs out at the login provider, so it
  doesn't sign the same account in again, and comes back to the study.

### For those who run a server

- **AI assistants**: the server is a small OAuth authorization server for
  its MCP endpoint: `/.well-known/oauth-protected-resource/api/mcp`,
  `/.well-known/oauth-authorization-server`, `/api/oauth/*` and `/api/mcp`,
  with their own rate limits (`docs/security.md`). The image copies the
  help topics and the glossary for assistants to read (`ANNOTINDER_GUIDE_DIR`).
- Two more database migrations: API keys get scopes, an expiry and the
  assistant they were made for, with tables for OAuth clients and
  requests; deploys record who deployed and how.
- **A database migration gives coders random ids** (see Breaking changes):
  it converts every study's coders, sessions and designs when the server
  starts. Back up the database before updating. Scripts that read
  `coders`, `coder_sessions` or `session_deletions` directly: `coders.id`
  is gone, `name`, `participant_id` and `pseudonym` are new, and a
  session always has a coder.
- **Live updates** keep a request open per study page (Server-Sent
  Events, a keep-alive comment every 25 seconds). Caddy and Cloudflare pass
  it as is; a proxy must not buffer it nor close it within a minute idle
  (`docs/hosting.md`, "The HTTPS proxy").
- Logging out ends the login provider's session too (OpenID Connect
  RP-Initiated Logout), when the provider publishes an
  `end_session_endpoint` (Keycloak does), so the next login asks again.
  This also logs the user out of other applications that share that
  provider session. Add `<ANNOTINDER_PUBLIC_URL>/` as the client's
  post-logout redirect URI (Keycloak: **Valid post logout redirect URIs**)
  before updating (`docs/hosting.md`, "Login provider").
- **The session check** (the lab's Authentication standard): AnnoTinder now
  asks for the scopes `openid email profile offline_access`, and keeps the
  provider's refresh token with the session, encrypted with a key derived
  from `ANNOTINDER_SECRET`. While a session is used, the server refreshes it
  every 5 minutes (`OIDC_SESSION_CHECK_INTERVAL`): a session ended at the
  provider (a user disabled, a device signed out in the account settings)
  ends in AnnoTinder too, and the user's email address and name are
  updated. When AnnoTinder's session ends, the token is revoked at the
  provider. **Before updating**, on Keycloak: assign the client scopes
  `profile` and `offline_access` to the client, set its **Client Offline
  Session Idle** to at least 30 minutes and **Client Offline Session Max**
  to at least 24 hours (or at least `AUTH_SESSION_IDLE` and
  `AUTH_SESSION_MAX`), and keep `offline_access` in the realm's default
  roles (`docs/hosting.md`, "Login provider"). A provider without
  `offline_access`: set `OIDC_SESSION_CHECK=false` (a hardening warning
  says so). Changing `ANNOTINDER_SECRET` now also logs researchers out.
- The login session now keeps the latest ID token and the refresh token,
  encrypted, and the browser and operating system at login ("Firefox on
  Linux", for the sessions page; not the user agent itself) (deleted with
  the session; a new database migration, which also adds the user's name).
  Sessions from before the update log out at AnnoTinder only, aren't
  checked with the provider, and show as "Unknown browser".
- `GET /me/sessions`, `DELETE /me/sessions/:id` and
  `POST /me/sessions/end-others`: the user's login sessions, to see and
  end (web sessions only; `security_log`: `session_ended_by_user`).
- Users have a name, from the provider's `name` claim (scope `profile`),
  for display only: `GET /me`, the admin's user list (searchable by name)
  and a study's users (`name`). `GET /me` and `GET /auth/options` have
  `accountUrl` (`OIDC_ACCOUNT_URL`); `GET /me`'s `twoFactor.setupUrl` is
  gone: use `accountUrl`.
- Login sessions follow the lab's Authentication standard: a session ends
  after 30 minutes without activity and 24 hours after the login, instead
  of 14 days after its last use (`AUTH_SESSION_IDLE`, `AUTH_SESSION_MAX`,
  in seconds). Users log in again much more often. Typing, clicking and
  changes count as activity; pages the client refreshes on its own don't.
  When a session ends during work, the page stays and offers to log in
  again; unsaved design edits are kept. Coders who logged in keep coding
  when their login ends. The session cookie is sent once, at login.
- Sensitive actions (API keys, deleting data, admin changes) work for an
  hour after a login with a second factor (`AUTH_STEP_UP_MAX_AGE`, was 600
  seconds), as long as at most 15 minutes passed since that login or the
  last sensitive action (`AUTH_STEP_UP_IDLE`). A step-up login now always
  asks the provider for a new login (`max_age=0`, `prompt=login`).
- New endpoint `POST /api/auth/activity`: the client reports that the user
  is at work (`docs/api/researcher.md`). It and `POST /api/auth/logout` are
  rate-limited as the researcher API, per address.
- The session check takes a new email address from the provider only when
  the provider confirms it; coders sign in only with a confirmed address
  (unless `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`).
- AI assistants' client metadata documents are fetched from public addresses
  only, also when written in IPv6 forms (mapped, NAT64, 6to4), checked at
  the connection itself. Assistants that registered themselves and got no
  key within a week are deleted.
- A results download without coders' details has no email addresses in
  `sessions.jsonl` / `sessions.csv` either.
- Coders added in one request are listed in the order given; a coder whose
  name, address or participant id was taken meanwhile answers 409
  `coder_exists`. New pseudonyms no longer read all of a study's.
- A CSV's `coder_set` finds one coder however it is written (`Anna`,
  `anna`, `anna@uni.nl`): one set. Live updates: deleting coders updates
  units and the deployment; checking a deploy and searching the deletion
  log update nothing.
- `POST /api/auth/logout` answers `200 { redirect: string | null }` instead
  of 204: where the browser goes to end the provider's session, or null.
- Images are no longer tagged with each commit, only with releases and
  branches. Untagged images older than 30 days are deleted weekly; releases
  are kept.

## 0.9.0 (2026-11-25)

The first release: the version for the pilot. From this release on the
design format, the API, the export files and the database migrations are
kept stable: later versions add to them and say here what changes.

A database or a study export file (`.annotinder.gz`) from before this
release can't be used with it: start with an empty database
(`docs/hosting.md`, "Updating").

### For researchers

- Studies with annotation, survey questions and experiments in one design,
  made in the editor or through the API: units with fields, unit sets, unit
  loops (each with an id: `loop_1`, `loop_2`, …), practice and gold units,
  conditions.
- A design is checked strictly: a key the format doesn't know, or a name
  that can't be a column, is an error shown in the editor, not stored.
- Deploying keeps a version of the design and the AnnoTinder version it ran
  on. Coders' unsaved answers survive a new version.
- Results as a download (CSV or .xlsx) with documented column names that
  can't collide, and a results view with agreement.
- Who codes, expert coders or a crowd, is chosen in the design (Who codes:
  two cards in a new design) and can be changed until the study's first
  deploy, which records it and locks it; after that the editor offers only
  that kind's options. Deploying needs the choice. Expert coders a crowd's
  design doesn't use are shown with a way to delete them, and a first
  deploy as a crowd deletes them (the Deploy page says so first).
- A Coders page lists a study's coders with their units, what is done and
  what remains; add coders (by id, or id and email), edit an email, copy a
  link, move units or delete a coder. A coder's id is fixed, an email can be
  changed (a coder with a new email signs in on a new device). Expert coders
  are made by researchers; a crowd's coders appear with their first session.
- In the download, `coders.csv` is the table of coders (also those who
  haven't started) and `sessions.csv` has one row per coder session.
- Coder links name a study by a random id. At most 5 sessions per coder id
  per study.
- Moving a study between servers: export and import a whole study.
- Deleting a study, or your own account, asks for a fresh login and for
  typing its name. Deleting data also removes stored result files.
- The API has one error shape (`{ error, code?, issues? }`), lists that are
  read in pages, and API keys for scripts (`docs/api/`).

### For coders

- Coding on a phone, tablet or computer, by touch, mouse or keyboard; the
  `/` key opens the keyboard commands on any keyboard layout.
- Answers are saved as you go. Without a connection the screen waits and
  says so; a closed tab loses no finished unit.
- Stop for now and continue later, on this device or another; quit; or quit
  and ask the researchers to delete your answers.
- Logging in is your choice where a study offers it, unless the study
  requires it (expert coders who sign in). A crowd is never required to
  sign in. The researchers don't see the
  address you chose to log in with.

### For those who run a server

- One Docker Compose file: the app, Postgres and a daily database dump; a
  step-by-step hosting guide and a smoke test (`docs/hosting.md`).
- Researcher login through an OpenID Connect provider, with a second factor
  for sensitive actions; registration by invitation, email domain or
  request; plans with limits per researcher, and whether a crowd's coders
  can sign in in their studies (off by default, set per plan; never
  required).
- The server doesn't start on settings that only fit development: with a
  database it needs `ANNOTINDER_SECRET` and `ANNOTINDER_PUBLIC_URL`.
- Rate limits, request size limits, a request log without query strings,
  and `/api/health` and `/api/ready` for monitoring.
- An "About this server" page (`/about`) with what you set: who runs the
  server, where it is hosted, a contact, the privacy statement and the
  terms of use.
- MIT licence.
