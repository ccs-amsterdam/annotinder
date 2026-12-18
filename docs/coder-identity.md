# Coder sessions, identity and login

The study's coders (§2), coder sessions without login (§4), coder login
(§5), researcher login (§7), stopping and deleting data (§8), closing
sessions (§9) and response times (§10). Complements `architecture.md`.

## 1. Principles

- **The login provider proves who someone is; the server decides whether
  they get in** (study roles, who codes). No passwords on the
  server.
- **Only authentication unlocks earlier work from another device.** An id
  from a link (a participant id in a panel URL) is a
  *label*, not a credential: anyone with the link could use it.
- **Unauthenticated work stays on its device**, unless the coder takes it
  to another one with the session's continue link.

## 2. Terms

| Term | What | Where |
| --- | --- | --- |
| **Coder session** (`sessionId`) | One coder's run through a study: answers, progress. Everything is keyed by it | `coder_sessions` |
| **Device id** | A random secret the server gives a browser once, for all studies, in the httpOnly cookie `annotinder_device`. Never stored by the server | the browser |
| **Device key** | SHA-256 of device id, deployment and the participant id from the link's URL (if any): the device's key to its session in one study. Only this is stored, so a device's sessions in different studies can't be linked. One per device of a session; a device that joined with the continue link has two (without and with the participant id), one row pointing at the other (`same_device_as`) | `session_devices` |
| **Coder** | Someone who codes in a study: a team's, added by the researchers (by email address) or signed up on the link, or a crowd's, made when someone opens the link. A coder keeps how they came in (`joined_by`) | `coders` |
| **Coder id** (`coder`) | Who the coder is: `$session.coder`, the results' `coder` column, the names of the coder set's sets (`coder_set`). Random, 8 characters, per study, never changed, and saying nothing about the person. Not personal data, except in studies from before 0.10.0 (below) | `coders.coder`, `coder_sessions.coder` |
| **Pseudo-ID** | What the researchers see and download: a crowd's coder's participant id where it fits and isn't marked personal data, else a readable id ("fast blue heron"), made with the coder; the researchers can change it. Unique per study. Not personal data, but see below | `coders.pseudo_id` |
| **Name** | The name of a coder who signs in: optional, given by the researchers or, when they gave none, taken from the coder's login the first time they sign in. Not unique. Personal data | `coders.name` |
| **Coder's email address** | How the researchers know and name a team's coder (in a column a coder set is made from), and which login the coder is linked to when they give it. Given by the researchers, who can change it, or the verified address of the login that signed up or used a claim link. Personal data | `coders.email` |
| **Coder's login** | The user a team's coder signs in as: the account of their address, else the address's shadow user, which its owner's first login takes over; none for a coder without an address, who joins with a claim link (§5) | `coders.user_id` |
| **Confirmed coder** | When the coder first signed in as this coder (§5); none until then, and again after the researchers change the address | `coders.email_verified_at` |
| **Claim link** | A link that makes whoever signs in through it a team's coder who has no account yet (§5): works once, for 30 days; a new one replaces it. Only its token's hash is stored | `coders.claim_key_hash` |
| **Participant id** | The id from the link's URL parameter (`participantParam`, e.g. `PROLIFIC_PID`), where a crowd's link carries one: how a returning coder is found and how the panel pays. Pseudonymous (as a panel's ids are; the researcher's responsibility), unless the researcher marks it personal data (`participantParam.personalData`: e.g. email addresses or student numbers as ids); never changes. A label, never a credential | `coders.participant_id` |
| **Session's email** | The verified address the session of a coder who signs in started with (§5); a session started by the link has none | `coder_sessions.email` |
| **Continue link** | The link that adds another device to the session of a coder who came by the link: one per session, usable more than once, no expiry of its own; a new one replaces it | `coder_sessions.continue_key` |
| **Deletion key** | The key in a session's deletion link (§8): made when the coder stops for good, or asks for it on the end screen | `coder_sessions.deletion_key` |
| **Researcher's session** | A session a researcher of the study started on its link without sign-in (§5): marked, to leave out of the results | `coder_sessions.researcher` |

The system never merges sessions. Researchers who want to merge sessions of
one person group them by coder id in analysis.

**Studies from before 0.10.0 keep readable coder ids.** The migration that
brought random ids (`0002_release_0_10`) kept every existing coder's id, so
results from before and after the update match: the id of a coder the
researchers made is what it was, their name or email address, and the id
of a coder who came by a link with a participant id is that participant id
(the migration also copied it to `name` or `participant_id`). Such an id
is personal data, and it shows wherever coder
ids show: the results' `coder` column (also in `coders.csv` and
`deleted_coders.csv`, whatever is chosen for the details), the API without
`details`, the coder set (`coder_set`), `$session.coder`, the MCP endpoint's
`list_coders` and deploy issues, and the deletion log. Only coders made
since have random ids. Sessions without a coder got a random id.

### The study's coders

Who the coders are is fixed when the study is made, its `kind`
(contracts `studyKind.ts`, `architecture.md` §6.1):

- **a team**: the researchers add the coders by email address, and they
  sign in with the account of that address (or join with a claim link);
  with self sign-up, anyone with the link can join (§5);
- **a crowd**: coders come by the link, without signing in. With
  `participantParam`, individual links: each carries a participant id,
  and a link without it doesn't work; without it, a single link, and
  everyone who opens it is a new coder.

The researchers choose it when making the study (`POST /study`, `kind`);
to change it they copy the study. A crowd's participant id, a team's
self sign-up and the most coders are on the Coders page, the contact
person in Settings (`PUT /study/:id`). The Coders page's setup is a
draft, which a deploy applies (`architecture.md` §5, §6.1); the contact
person applies when saved.

**The contact person** (`studies.contact_user_id`, `contactUserId`) is a
user with a role in the study (not a domain's or everyone's role; 400
`contact_without_role` otherwise): at first whoever made the study, on
an import or copy whoever imports or copies it. Coders see their name
and address (`StudyContact`, `studyContact` in `shared/studies.ts`) on
a team's join screen, when their link was used on another device
(someone who didn't start that session writes to them) and when the
study is closed to them. A crowd's coders see them only with
`showContact` (on by default; "Show the contact person to coders").
Taking away the contact person's role is refused (400
`contact_without_role`, "X is the study's contact person: choose another
one in Settings first") rather than passed on to another user by
itself: the researchers decide who coders write to.

**How a coder came in** (`joined_by`) is set when the coder is made: a
team's coders sign in, a crowd's continue on their device or with their
continue link. The Coders page lists every coder of the study.

**Every coder gets units the study's way** (`architecture.md` §6.3): one
way for the whole study, set on the Coders page and applied by a deploy.

**A blocked coder can't continue** (`coders.blocked_at`). They keep a few
rights: `GET /session` (with `access: "blocked"` and their message),
`GET /events` (to hear of an unblock), `POST /quit`, the continue link and
devices, and `POST /deletion`. Every
other request gets 403 `coder_blocked`, with the message as its `error`.
A signed-in blocked coder on a new device gets their existing session; a
blocked coder starts no new session. The coding screen shows the message
where the unit would be, with the user menu. The message is the
researchers' (`coders.block_message`), or by default "You can't continue
in this study. Your answers are saved." The units reserved for them are
free again. Their answers stay, and how their sessions ended doesn't
change. The researchers block and unblock coders on the Coders page
(`POST /study/:studyId/coders/update`, `blocked` and `blockMessage`).
Unblocking clears the message.

**The time to finish** (the study's Settings, "Time limits";
`studies.finish_minutes` and `studies.finish_by`): how long a coder has
after their session started, and/or a date to finish before; with both,
the earlier counts (contracts `finishDeadline`). Neither: no limit. The
coder is told the deadline when they start (`GET /session`, `deadline`),
and the user menu shows what is left. Once it is over, a coder whose
session hasn't ended can't go on: like a blocked coder, they keep their
session, the live updates, Stop for good, the continue link and devices;
every other request gets 403 `time_up`, and the coding screen shows
"Time's up". Nothing is written: their answers stay, and a later time
limit lets them go on (the researchers' change is sent as an `access`
event). A coder who completed the study before the deadline stays
finished, also after going back to it; going back after finishing ends
at the deadline at the latest. A balanced draw of Random groups counts
only coders who still take a place: active, or completed; not those whose
time ran out, who were blocked, screened out or stopped (runtime
experiments.ts `takesPlace`).

**Access.** The session (`GET /session`) and the researchers' coder list
say whether a coder can go on (`access`, contracts `coderAccess`):
`blocked`, `screened_out`, `finished` (ended and can't go back; quitting
counts; also a coder who completed once and whose time to finish is
over), `timed_out` (their time to finish is over before they completed),
`paused` (the deployment is paused) or `open`.

A study's coders are rows of `coders`:

| Column | What | Personal data | Changes |
| --- | --- | --- | --- |
| `coder` | The random id (below); the key is study and id | no | never |
| `joined_by` | How the coder came in: `invited` (a team's coder: the researchers added them; signs in), `signed_up` (a team's coder who joined on the link with self sign-up; signs in), `participant_id` (a crowd's link with a participant id) or `public` (a crowd's link without one) | no | never |
| `distribution` | How the coder gets units: `all`, `own` (the units of their set) or `divided` (units that still need coders) | no | yes |
| `blocked_at` | When the researchers blocked the coder; none: not blocked | no | yes |
| `block_message` | What a blocked coder sees; none: the default text | no | yes |
| `pseudo_id` | Made by the server (below), changeable. Unique per study, ignoring case | no (but see below) | yes |
| `name` | Coders who sign in: optional, not unique, 1 to 64 characters, no `;` or `#`, no control characters, no spaces at its ends. Filled from the login's name at the coder's first sign-in when empty. Coders who joined by the link: none | yes | yes |
| `email` | Coders who sign in: the address the researchers know them by, unique per study ignoring case; none for a coder from before 0.11.0 without one, until a claim link gives the login's. Coders who joined by the link: none | yes | yes |
| `user_id` | Coders who sign in: their login (a user; §5), one coder per login in a study. Set from `email` when the researchers give or change it; a claim link sets it to the login that used it. None: the coder has no address, or their user was deleted. Coders who joined by the link: none | yes | yes |
| `email_verified_at` | When the coder first signed in as this coder (§5): the address reaches them. None until then; cleared when the researchers change the address | yes (with the address) | yes |
| `claim_key_hash`, `claim_expires_at` | The SHA-256 of the coder's claim link's token, and when it stops working (§5); none once used | no | yes |
| `participant_id` | Coders who joined by a link with a participant id: that id, unique per study ignoring case. Other coders: none | yes | never |
| `url_details` | A crowd's coder's coder details from their first link (below): URL parameter name → value | as the design marks each | never |
| `created` | When the coder was made | no | never |

The database checks that a coder who signs in has no participant id, and
that a coder who joined by the link has no name, email address, login or
claim link. The server requires the email address of a coder the
researchers add. Lists are in the order
the coders were made: `created`, then `coder` (an index on study, created,
coder; `created` alone isn't unique: coders made in one request share it),
and a page goes on after a coder id (`after`). A session's coder is one of
them (`coder_sessions.coder`, never empty; it goes when the coder is
deleted). Code: `shared/studyCoders.ts`, `shared/pseudoIds.ts`; the
researcher API is in `api/researcher.md` (listCoders, createCoders,
updateCoder, deleteCoders), the researcher UI on the Coders page
(`client.md` §7).

- **Random ids**: 8 characters from an alphabet without look-alikes (lower
  case letters and digits without `0 1 l o`), e.g. `k7m2q9xt`, unique per
  study. Made by the server when a coder is made, distinct within a batch,
  and inserted with `ON CONFLICT DO NOTHING`: a coder that didn't go in
  because its id or pseudo-ID was taken gets new ones and is tried again,
  a few times, then the request fails; one whose email address or
  participant id another coder has (made meanwhile) refuses the request
  with 409 `coder_exists` (a session started by a link with that
  participant id then continues its coder). Coders made in one request are made a microsecond
  apart in the order given (`created`), so lists show them in that order.
- **Pseudo-IDs**: a crowd's coder who came with a participant id gets it
  as their pseudo-ID, where it fits a name (1 to 64 characters, no `;`,
  `#` or control characters) and no other coder of the study has it. It
  is the researchers' task that the panel's ids are pseudonymous: the
  pseudo-ID goes wherever pseudo-IDs go (also to API keys with
  `studies:read` and MCP). Where the researcher marks the participant id
  personal data (`participantParam.personalData`), a new coder gets a
  random pseudo-ID instead, and the participant id is shown only with
  coders' details; coders made before keep theirs. Other coders get an adjective, a
  colour and an animal, e.g. "fast blue
  heron", "old red fox": lists of short, common, neutral words (no words
  that read as a judgement of the person, such as "slow"), 40 × 15 × 60, so
  36,000 combinations per study. Drawn at random, without reading the
  study's pseudo-IDs: the unique index refuses one that is taken, and the
  coder is tried again with another; after 3 taken ones, with a number
  ("fast blue heron 2", from a range that grows with each try), as in a
  study that uses most combinations. (The migration that gave existing
  coders pseudo-IDs, `0002_release_0_10.sql`, numbered them in order.) The
  researchers can change a pseudo-ID (a WRITE role; a key with
  `studies:write`); the Coders page warns that it works as a real, unique
  id, so changing it can break analyses made with the old one. It can make it from
  the name or the email address: the first and last characters (1 and 1 by
  default) with `***` between, and whether an address's domain stays
  (`k***s@uni.nl`). Whatever is in it goes where pseudo-IDs go (downloads,
  AI assistants): the page says so when it is made from a name or an
  address, because it then holds a hint of who the coder is.
- **The researchers add a team's coders** (`joined_by: invited`; the
  Coders page's "Add coders", `POST /study/:studyId/coders`), by email
  address, optionally with a name, before or after there are units; each
  gets an id and a pseudo-ID, and is linked to the login of the address
  (`user_id`, `usersForEmails`, `shared/accounts.ts`): the most recently
  active account with it, else its shadow user (made if there is none).
  A shadow user is taken over at its owner's first login with a verified
  address, as roles are (`accounts.md`); a user who already is a coder of
  that study keeps that coder, and the other is linked to no one (a claim
  link links it). A shadow user that only a coder had goes when the coder
  or the study is deleted, or the coder relinked (`dropUnusedShadowUsers`); the admins' list of
  users leaves such users out. A crowd has no coders to add (400). An address that another coder of the study
  has is refused (ignoring case), with the list. Add coders takes a line
  per coder: the cell that is an address, and optionally a name.
- **The coder set (`coder_set`) holds the ids of coders who sign in.** A coder set that
  names anyone else is refused, listing the unknown ids (400
  `unknown_coders`). People write email addresses: a value of a column a coder set is made
  from is looked up as an email address (`coders.email`, ignoring case),
  else an exact coder id, and stored by id; **Import assignments** takes email addresses only (its `email` column, ignoring case). Unknown addresses are offered as new coders ("Add these
  coders"). A recipe names its coders and its `coder_set` by email
  address; the study gets ids. The server never makes coders on the way.
- **A crowd's session started by the link always has a coder.** With a participant
  id in the link (`participantParam`), the coder with that participant
  id (ignoring case; kept as first written; `joined_by: participant_id`),
  made the first time it starts a session; without one, a new coder of its
  own (`joined_by: public`). A returning coder on the same device still
  finds their session by the device key (§4). A coder who came by the
  link goes with their last session, when the researchers delete it (§8).
- **Coder details from the link.** In a crowd, the Study entry can mark a
  URL parameter a coder detail (`coderDetail: { personalData }`) instead
  of a design variable: its value (checked as any URL parameter) is stored
  with the coder when the coder is made (`url_details`; a returning coder
  keeps the first link's), not in the session, so the design can't use
  it (`$var.<name>` is a validation error). A team's study has no URL
  parameters.
  `listCoders` gives `urlDetails`: those the deployed design doesn't mark
  personal data, to whoever sees the coders; all of them with
  `details=true`. A detail the deployed design doesn't have counts as
  personal.
- **The id never changes; the name, email address and pseudo-ID can.**
  `PATCH /study/:studyId/coders/:coder { name?, email?, pseudoId? }` (a
  coder who came by the link: only the pseudo-ID). Signing in uses the
  address as it is now (§5); a session keeps the address it was started
  with. A new address relinks the coder to that address's login, as when
  adding them, and makes any claim link stop working.
- **A confirmed coder.** The researchers can type an address wrong, so
  a coder is unconfirmed until they sign in (§5): then
  `email_verified_at` is when they first
  did, and an empty name gets the login's name (`confirmCoder`, called from `signedInSession`,
  `runtime/startSession.ts`); later sign-ins keep it. Changing the
  address (updateCoder) clears it. The Coders page shows "confirmed" (when:
  on hover) or "not confirmed" next to an address. Coders from before
  0.10.0 had it set by the migration (`0002_release_0_10.sql`): the
  first session of the coder that signed in with that address (ignoring
  case), where the study's deployed design requires sign-in.
- **What researchers see**: `[id] [name | email | participant id |
  pseudo-ID]`: next to the id, the first of name, email address and
  participant id that the coder has and the researcher may see, else the
  pseudo-ID. The client fetches the coders once (one cached query) and
  joins them to the ids where it shows coders (the Coders, Units, Links,
  Results and Preview pages, the editor's
  conditions).
- **Who may see personal data**: `listCoders` gives ids, how they joined,
  how they get units, whether they are blocked, pseudo-IDs and units; with
  `details=true` also names, email addresses
  (with `emailVerifiedAt`), participant ids and personal coder details from the link, only for who may see personal data: a role in the study,
  through an API key only with the scope `coders:details`, and never
  through the MCP endpoint (AI assistants), else 403
  (`maySeeCoderDetails`, `researcher/coders.ts`: the one place to decide). Ids and pseudo-IDs (`list_coders` through the MCP endpoint) need only `studies:read`: an API key with it, and MCP in any study whose AI policy isn't "No AI" (a new study's default lets AI design and manage), no data setting needed (`security.md` "Keys"). By default a crowd coder's pseudo-ID is their participant id (below). The results export holds them likewise. The
  names and email addresses are stored before a coder ever signs in, which
  the privacy statement says (`legal/privacy-statement.md`).
- **`$session`**: `$session.coder` is the coder's id; `$session.coder_name`
  (the name of a coder who signs in), `$session.participant_id`,
  `$session.email` (the verified address a signed-in coder's session
  started with; a session started by the link has none) and
  `$session.pseudo_id` are read from the coder for their own session
  (`GET /session`), never stored with the session (`coder_sessions.session`
  keeps only the id): the researchers' session list has the id only. A
  design of format 1 (AnnoTinder 0.9, contracts `design/upgrade.ts`) is
  upgraded when it comes in: its `$session.coder` was the participant id
  where coders came by one open link and the researcher-given id (a name)
  where the researchers named the coders, so it becomes
  `$session.participant_id` or `$session.coder_name`.

### Results and downloads

- **Every file names coders by `coder`** (the id); `coders.csv` has their
  `joined_by`, `coder_blocked` and `pseudo_id`; `sessions.csv` has
  `joined_by` and `coder_blocked` too, marks a
  researcher's session (`researcher`, §5) and has `first_completed`: when
  the session was first completed (§9).
- **Coders' details are chosen one by one, with no default**: for each
  detail the study's coders have, the download asks: name (include / leave
  out), email address (include / leave out; with it `email_verified_at`,
  when it was confirmed, empty if not), participant id (include / hash /
  leave out). Download works once each is chosen; the browser
  remembers the last choice per study. Only who may see personal data gets
  these choices; others get the pseudo-IDs only (the server makes a raw
  export without the details for them).
- **`participant_id_hash`**: the SHA-256 of the participant id exactly as
  stored (the panel's spelling), as hexadecimal, so researchers can still
  match with the panel. The download's README says how it is made, with a
  line of R and of Python, and that it is pseudonymised, not anonymous (an
  id that can be guessed can be found).
- **No hash for names or email addresses**: they are easy to guess, so a
  hash of them would only look safe.

### Study export and import

The coders go along as they are (ids, pseudo-IDs, names, the email
addresses the researchers gave and when they were confirmed, participant
ids), without their logins and claim links: the import links them to the
logins of their addresses on this server, so results from before
and after an import match by coder; so does the deletion log, with what was
chosen at each deletion (participant ids or their hashes). The address a
session signed in with (`coder_sessions.email`) goes along for coders who
sign in; a session started by the link has
none (`shared/studyExport.ts`). Whether a session is a researcher's
(`researcher`, §5) goes along.

## 3. Links

The first deploy makes the study's link (`architecture.md` §7), for a
team and a crowd alike. A
retired link takes no new sessions (403 `link_inactive`; started sessions
go on). A
revoked link (403 `link_revoked`) can be reopened. Who the study's coders
are (`architecture.md` §6.1) decides how a session starts:

| The coders | Sign-in | The coder (`$session.coder`) |
| --- | --- | --- |
| a team | required (401 `auth_required`); the login's address is a coder's (403 `email_not_allowed` otherwise; also for a coder with a set of their own who isn't in the deployed coder set) | the coder with the login's address (`coders.email`) |
| a crowd | none: a login in the browser never names the session (§5) | the coder with the participant id of `participantParam` (`?<param>=…`, required unless `optional: true`), else a new coder |

Coders who sign in have no continue link (403
`continue_not_allowed`): they sign in on each device. A crowd's
`maxCoders` caps the coders the study takes (403 `study_full`).

**A coder can have several sessions**: a coder who can't reach their first
session (§4) starts another, as can anyone holding a link with that
participant id. Each is its own session with the
same `coder` (so panel redirects carry the participant id either way);
researchers handle duplicates in analysis. What is guarded is privacy: no
session is opened by a label. There is a most: a coder has at most 5
sessions in a study (§4).

## 4. Sessions without login

- **The device id.** A browser gets one random device id the first time a
  link accepts it: cookie `annotinder_device`, `HttpOnly`, `SameSite=Lax`,
  `Secure` over https, `Path=/api/d`, 400 days. One cookie for all studies.
- **The session in a study.** Per request the server derives the device key
  (SHA-256 of device id, deployment and the link's participant id from
  `x-url-params`, never the coder id) and finds the session with one indexed
  query. Including the participant id keeps coders apart on a shared lab
  computer. Only the key is
  stored; the id is long and random, so no server secret is involved
  (rotating `ANNOTINDER_SECRET` logs no coder out). Everything the study needs
  from the link and URL is stored when the session starts.
- **Device details.** When a device joins, its type (phone, tablet,
  desktop), browser and OS are stored (`shared/devices.ts`), not the user
  agent. Each answer records its device (`annotation_values.device_id`);
  researchers get them via `GET /study/:studyId/devices` and `devices.csv`.
- **Session values.** The design declares URL parameters (`urlParams`,
  `architecture.md` §7), and a crowd's study can name the participant id's parameter (`participantParam`). A new
  session without a required value, or with one that doesn't fit (a list, or
  a pattern matched in full; at most 256 characters) is refused with 400
  `url_param_missing` / `url_param_invalid`, so a broken panel link shows at
  once (`runtime/sessionValues.ts`). With the coder's id and the optional
  `?source=` they are stored in `coder_sessions.session` and are
  `$session.coder`, `$session.source` and the URL parameters'
  `$var.<name>`; who the coder
  is (`$session.coder_name`, `.participant_id`, `.email`, `.pseudo_id`) is
  read from the coder (§2).
- **Same device later.** The cookie resumes the session whatever link (or
  none) the coder comes back with, as long as the URL carries the same
  participant id. A coder coming back to a session with finished units
  (on this device or with the continue link) reads "Welcome back: you
  continue where you left off (12 of 40 done)" at the start of the coding
  screen, or "(12 done)" when the total depends on other coders (divided
  units without a maximum per coder); information only, until dismissed. The client tells it from the
  session's `progress` on the page's first load (a session that this
  visit started has no finished units), not for coders who sign in (they see
  "Signed in as", §5) nor in previews (`client.md`).
- **CSRF.** Every coder API request needs `x-annotinder: 1`, and the coder
  API sends no CORS headers. This relies on client and server sharing an
  origin.
- **Another device: the continue link** (for coders who joined by the link; `runtime/continueLinks.ts`).
  "Continue on another device" in the coding screen's top bar shows the
  session's continue link (`/code/<deployment>?continue=<token>`: no link
  secret, no participant id) as a QR code, with **Copy** and **Email it to
  yourself** (a `mailto:` link: the server sends no email).
  1. `GET /d/:deployment/continue` returns the session's token, made the
     first time (24 random bytes, base64url) and stored as it is in
     `coder_sessions.continue_key`, so the coder can see it again any time
     (`security.md` "Continue links").
  2. On the new device, `POST /d/:deployment/continue/redeem` adds it to the
     session, with two keys: without and with the coder's participant id
     (coming back without a link, or with the panel's link). The client
     then takes `continue` out of the address.

  One link per session, usable more than once, **with no expiry of its
  own**: redeeming only adds the device. Whether the session can still be
  opened is then decided as for any device (the reopen window, an ended or
  closed session, a paused study). Not for coders who sign in: 403
  `continue_not_allowed` (they sign in on the other device).
- **Devices.** The same menu lists the session's devices (`GET /devices`:
  browser, OS, type; "this device" for the one asking), shown when there
  is more than one ("This study is open on 2 devices"), with **Remove** for the
  others (`DELETE /devices/:id`; the device asking can't remove itself: 400
  `device_current`). A removed device's keys are cleared: its next request
  finds no session here, as on a new device. The row stays, so the answers
  made on it still name their device. **New continue link** (`POST
  /continue/new`, after "The old link stops working.") replaces the link:
  with Remove, enough for a leaked link.
- **A link of a known coder on a new device** (no cookie, and that coder
  already has a session: a link with their participant id):
  1. The server refuses to create a second session silently:
     `409 { code: "coder_has_session" }`.
  2. The client says: continue on the original device, or open the
     continue link from there.
  3. Only for a coder who can't get back (lost device, cleared browser):
     **I can't get back to my earlier session…** asks to confirm, then **Start
     a new session** retries with `x-new-session: 1` (first request only). The
     new session can't see the earlier answers.

  New sessions of a known coder don't count toward the link's maximum. This
  tells someone holding the link that the participant id was used before,
  nothing else.

  **At most 5 sessions per coder per study** (`MAX_SESSIONS_PER_CODER`,
  `runtime/startSession.ts`): since they don't use up the link, one
  participant could otherwise fill a study with sessions. When the coder
  has 5, a request for another (`x-new-session: 1`) gets 403
  `coder_session_limit`; the coding screen says "You can't start another
  session" and sends the coder back to the device where they started. The
  count runs under a database lock per study and coder (and a new coder
  with a participant id is made under a lock per participant id), so
  requests at the same time can't pass it together. A link without a
  participant id makes a new coder per session, so no such cap applies:
  those are bounded by the link's `maxCoders` and the limit on new
  sessions per address (`security.md` §3).
- **Links without a participant id on a new device** simply start a new session (and coder).
- **The coder home** (`/code`) lists this browser's studies: the browser
  remembers the studies it opened (deployment and URL parameters, never a
  link secret) and asks each (`GET /d/<id>/summary`), since the server can't
  list a device's sessions. A logged-in coder also sees the sessions
  they signed in to (`GET /coder/sessions`, `signedInSessionsOf`); one that
  isn't on this device opens with `?login=1`, so the device follows the
  login there (§5). Sessions started by the link are listed by device only,
  never through a login. A coder who signs in also sees the studies they
  may start and haven't opened ("Not started yet"; with a set of their
  own: once they have units), with **Start**,
  which opens the study's link. Without a login, the home offers one (**Log in**, where the
  server has a login) and comes back to the home. It shows each study's public title, never the
  (private) study name.
- **Not built:** offering the continue link at the start of long studies
  (no PINs or passwords: easily forgotten, little gain).

## 5. Coder login

A team's coders (`joined_by: invited` or `signed_up`) sign in; a crowd's coders, who come
by the link, don't. It is the researcher login (§7), with
the same login cookie (`annotinder_session`). A login doesn't replace the
session: the session is started with the login's address, and after that
the device key is the session as for anyone, so logging out doesn't affect
coding. Code: `runtime/requestCoder.ts`, `DeploymentRuntime.resolveCoder`,
`runtime/dbStore.ts` (`resolveCoder`), `runtime/startSession.ts`; client
`pages/CodePage.tsx`, `session/coderSession.ts`.

- **Who signs in.** A team's coders (the runtime's `loginRequired`). Only
  of their sessions do
  researchers see the email a session signed in with (Coders › Sessions,
  export).
- **Anyone signed in at a crowd's study takes part anonymously.** A
  login in the browser never names a session started by the link: the
  session has no email, the login never finds it on another device or
  loads the study for a request (`loginHasSession`), and the coder home
  lists it by device only. When such a session would start (a device
  without a session here; never in previews) and the request is signed in,
  it gets 409 `anonymous_start` (with the login's `email`) unless it says
  `x-anonymous-start: 1`. The coding screen says "You're signed in as
  x@y. This is an anonymous study: your account details stay hidden in
  it.", with **Start**, which sends the header once. Nothing is stored before that. The person's own
  settings (theme, keys: `GET`/`PUT /coder/settings`) still apply: they
  are used in the browser only. A second link in that browser (another
  participant id) starts its own session.
- **A researcher on their study's link without sign-in.** When such a
  session would start, a request with a login cookie is first checked for
  whether that user has a role in the study (any role; `researcherReader`,
  `runtime/requestCoder.ts`). If so, and the request
  doesn't say `x-researcher-codes: 1`, it gets 409 `researcher_link` (with
  `studyId`), and the coding screen says "You're a researcher on this
  study", as a team's join screen does, with **Join as a coder**, which
  sends the header once, and **Preview** (the study's Preview page):
  the session starts as any session by the link (no email; the login names
  nothing), marked as a researcher's (`coder_sessions.researcher`). The
  sessions list shows "researcher" next to it, and the download and the
  study export have the column, so it is easy to leave out of the results;
  nothing leaves it out by itself. A researcher is asked this instead of
  about taking part anonymously. A device that has a session is never
  asked. In a team's study, a researcher sees the join screen instead
  (below).
- **What a session says** (`GET /session`): `signIn`, how signing in stands
  in the session: `required` (its coder signs in), else `none` (a coder who
  came by the link, and previews); `joinedBy`, how its coder came in; and
  `login`, the address the session signed in with.
- **A team's coders** are the coder linked to the login (`coders.user_id`,
  §2), not the address the login has now: a new address at the provider
  keeps the coder. `$session.coder` is that
  coder's id, never the address. Where the researchers assign the units
  (the study's distribution `own`), a coder starts only once they have
  units in the deployed coder set: before that, 403 `no_units_yet`
  ("You've joined. The researchers haven't given you units yet."). A
  coder who hasn't joined yet gets 409 `join_required` (below), one who
  left 403 `coder_left`. A
  login that is no coder's and may not join gets 403 `email_not_allowed`, and the coding screen
  offers **Sign in with another account**: it logs out, also at the login
  provider (so the provider doesn't sign the same account in again), and
  logs in again. The provider's logout comes back to the start page, which
  goes on to that login and so back to the study (the way is kept in the
  tab's `sessionStorage`). They have one session
  each, found by the coder: after the researchers
  change a coder's address, the new address's login continues that coder's session
  and the old one has no access. The first sign-in confirms the coder
  (`coders.email_verified_at`, §2). Deploying warns of a team's coders
  linked to no login (`coders_without_account`, `architecture.md`
  §8.4): they can code once they've used their claim link.
- **Who codes here.** The coding screen shows "Signed in as X (N units)"
  with **Sign in with another account** (`SignedInAsLine`), for a shared
  computer. That login returns with `login=1`, so the client sends
  `x-use-login: 1` once, and a device with a session of another address
  moves to the new login's session (`followLogin`,
  `runtime/requestCoder.ts`; `runtime/dbStore.ts` `resolveCoder`). A study
  of the login on another device in the coder home's list opens with
  `login=1` too (`continueUrl`). The page reads `login=1` once, takes it out
  of the address (a copied link never carries it to someone else), and
  sends `x-use-login: 1` while it stays open. For a session of a coder who
  joined by the link the server
  ignores it. `login` is one of the link's own query names, with `link` and
  `continue`: a design can't use them as the key of a URL parameter or as
  `participantParam` (contracts `RESERVED_URL_KEYS`; "'login' is part of
  every study link (link, continue, login): use another key").
- **Only a confirmed address counts**: one the provider confirms
  (`withVerifiedEmail`, `runtime/requestCoder.ts`; or
  `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`): a login whose address the
  session check found no longer confirmed signs in as no one, and **Your
  studies** lists nothing for it.
- **When a login is read**: on a device without a session in this study
  (to find the coder's session or start it; in a crowd's study,
  also whether it is a researcher of the study), and with `x-use-login: 1`.
  Never while coding, never in previews.
- **Required**: where new coders sign in, a request without a login gets
  401 `auth_required`; the client offers the login and comes back to the
  same page.
- **Another device**: on a device without a session in this study, the
  login finds the coder's session and adds the device, also without the
  link. A login with a session in the study as a coder who signs in is
  also enough for the server to load the study for the request
  (`Deployments.admit`, `loginHasSession`, `api/coder.md`), e.g. after a
  restart: the login its coder is linked to.
- **When the login ends** (§7: after 30 minutes without activity, 24 hours
  after the login), the coder goes on coding on the device: the device key
  is the session. Logging in again is needed only for what reads the login:
  another device, the coder home's studies on other devices, and their own
  settings (theme, keys: `GET /coder/settings`). Where the login is read
  (`loginReader`, `runtime/requestCoder.ts`), a request that changes
  something is activity for it, as for researchers, and the login is
  checked with the provider (§7, the session check).
- **Accounts**: logging in creates a user with account role `user`
  (`accounts.md`).

### Joining a team's study

A team's coder joins before anything of theirs is stored
(`coders.joined_at`; `shared/joining.ts`). Whoever opens the study's
link signed in and hasn't joined (a coder the researchers added, a login
that may sign up, a claim link's login, a researcher of the study) gets
409 `join_required`, and the coding screen shows the join screen
(`JoinScreen`, `POST /coder/join/check`): the study's public title, its
researchers (each role user with a login: name, address, whether they are
the contact person, and "N team studies together" when connected), and
"To join, you and the researchers will see each other's name and email
address." **Join** (`POST /coder/join`) sets `joined_at` (making the
coder first for sign-up or a claim), makes the connections (below) and
then the study starts; **Not now** goes to the Code page and stores
nothing. Before joining a coder gets no units and no session, and the
Coders page says _Invited_. A researcher of the study (a user role that
applies to them) sees "You're a researcher on this study" with **Join as
a coder** (they become a coder, `signed_up`, within the most coders) and
**Preview**.

**Leaving** (`POST /coder/team/:deployment/leave`, the Code page) sets
`coders.left_at`: the coder's open leases go, their answers stay, the
Coders page says _Left_, and opening the study is refused (403
`coder_left`, "You left this study"). With `deleteData`, every session
of theirs in the study gets a deletion request, as with the deletion
link (§8), and `coder_deletion_requests` keeps that it was asked: the
coder's Code page says _Deleted_ once no session is left. A coder who
left can't join again.

### Connections

Users who do a team study together are connected: one row per pair
(`connections`, `user_a < user_b`), made and never removed
(`shared/connections.ts`). A coder and the study's researchers when the
coder joins, and when a user gets a role in a study with joined coders;
researchers among themselves when both have a role in the same study.
Only user roles count that apply (`roleApplies`: not one the
safeguards turned off), never a domain's or everyone's role, and only
users who have logged in (not invited ones). A crowd's coders are never
connected.

A connected user sees the other's name and address only while they
share a study now (one has a user role in it, the other a role or is a
joined coder who hasn't left), or always when the other chose so
(`users.details_shown`, `shared` or `always`; the Code page's **Team
settings**, `PUT /coder/team/settings`). Otherwise only the user id.
`GET /me/connections` (web session only, never an API key or MCP) lists
them for the **Connections** page, with the number of studies shared now,
whether they have a role in any study, and the user's own private tags
(`connection_notes`, `PUT /me/connections/:userId/tags`). The Add coders
box and a study's **Who has access** suggest connections whose address
the user may see, marked _known_. The coder's Code page lists their
connected researchers the same way (`GET /coder/team`).

### Self sign-up and claim links

- **Self sign-up** (a team's Coders page, "Anyone with the link can join";
  `studies.self_sign_up`, `{ emailDomain }`, off by default, applied by a
  deploy, `deployments.self_sign_up`; a crowd can't have it, 400). A signed-in login with a verified address that is no
  coder's opens the link, sees the join screen, and on **Join** becomes a
  new coder (`joined_by: signed_up`, `signUpCoder`,
  `shared/studyCoders.ts`): linked to the login, with its address and its
  name. With an email domain (`uni.nl`, or `*.uni.nl` for
  subdomains too), only addresses there. The study's most coders
  (`maxCoders`) counts all its coders, the added ones too; the coders are
  locked while one is added, so two at once can't pass it (403
  `study_full`). Sign-up never makes a crowd's coder, and never takes an
  existing coder: a login whose address another coder has gets
  `email_not_allowed` (409 `coder_exists` on **Join**). With units divided, the new coder starts at once;
  where the researchers assign units, they get `no_units_yet` and the
  researchers see them on the Coders page. API keys need
  `studies:deploy` to change it.
- **Claim links** (Coders, **Copy claim link**, for a coder not linked to
  an account: `POST /study/:studyId/coders/:coder/claim-link`,
  `shared/claimLinks.ts`). A WRITE role, and who may see coders' details
  (never the MCP endpoint; a key with `coders:details` and
  `results:read`): the link says who the coder is. It holds a random
  token, of which only the SHA-256 is stored; each coder has one, and a
  new one replaces it. It works once, for 30 days (`CLAIM_LINK_DAYS`),
  and not once the coder is linked to an account. The link is
  `/code/<deployment>/join?key=<token>`: the page asks for a login, then
  shows the join screen; nothing is claimed by opening it (`POST
  /coder/join/check`, `POST /coder/join` with the `token`,
  `api/coder.md`). Joining links the coder to the login, sets their
  address to the login's verified one and confirms them; it is refused
  (409 `coder_exists`) when the login is a coder of the study already or
  its address is another coder's. Making a link is in the study log
  (`claim_link_made`); joining is rate-limited (`claim`). A claim link
  opened as the study's link (`/code/<deployment>?link=<token>`) gets 409
  `claim_link`, and the coding screen goes to the claim link's page.
- **Personal links from 0.10.** A coder linked to no login whose
  personal link (`/code/<deployment>?link=<secret>`) wasn't revoked has it
  as their claim link after the update (migrations 0003 and 0015): its
  secret is the token, kept only as its hash, for 90 days; the link row
  gets a random secret. So the coder opens the link they have, signs in,
  joins, and goes on in their session. A claim link made later replaces
  it.
- **A device's own session.** A device with the session of a team's
  coder without an address, linked to no login (`claimsByDevice`), can't
  code on it: every request gets 409 `claim_device` (`DbStore`), and the
  coding screen asks to sign in ("Sign in to go on") and shows the join
  screen (`POST /d/:deployment/claim/check`, `POST /d/:deployment/claim`,
  under the deployment, where the device cookie goes). **Join** claims the
  coder as a claim link does (409 `coder_exists` the same way). The device
  key is the proof: it derives from the device's random id, which never
  leaves its cookie. Never for a crowd's coders, or a coder with an
  address or a login. Such a study is on the device's Code page as any
  study it opened, and opens there.

Possible later: a system with its own login (e.g. AmCAT) vouches for a coder
with a short signed assertion, so coders don't log in twice.

## 6. Open points

- **Duplicate work**: queues of divided units count per session, so two sessions of
  one person can code the same unit. Possibly treat sessions with the same
  coder as one person.

## 7. Researcher login

Code: `server/src/oidc.ts`, `researcher/login.ts`, `shared/sessions.ts`,
`shared/sessionTokens.ts`; client `components/admin/account/`. Endpoints: `docs/api/researcher.md`.

- **The provider proves who someone is; the session is ours.** Any OpenID
  Connect provider, by issuer URL. The server runs the authorization code flow
  with PKCE itself (`/auth/login`, `/api/auth/callback`), so tokens never reach
  the browser; it checks the ID token and starts its own session: a random key
  in an httpOnly cookie, its hash in `sessions`. It ends after
  `AUTH_SESSION_IDLE` without activity (default 30 minutes) and
  `AUTH_SESSION_MAX` after the login (default 24 hours): activity is a
  request that changes something, or the client reporting that the user is
  at work (`POST /auth/activity`), written at most once a minute. The cookie
  is sent once, at login, for `AUTH_SESSION_MAX` (`security.md` §1, "The
  session"). Requests need `x-annotinder: 1` (CSRF). The session keeps the
  provider's ID token (for logout) and refresh token (`offline_access`),
  encrypted. While the session is used, the server refreshes the token every
  5 minutes (`OIDC_SESSION_CHECK_INTERVAL`): a session ended at the provider
  ends here too, and the user's address and name are updated (`security.md`
  §1, "The session check"). Logging out (`POST /auth/logout`) ends our
  session, revokes its refresh token and, when the provider has an
  `end_session_endpoint`, ends the provider's session (`security.md`,
  "Logout").
- **A new login ends the one it replaces.** Coming back from the provider
  (`/api/auth/callback`, also for a step-up login), the server deletes the
  session of the login cookie the browser had, so it stops working at once.
  At every login it also deletes all sessions that have ended
  (`deleteExpiredSessions`, `shared/sessions.ts`), and the server does so
  every hour (`sweepExpiredSessions`, started in `index.ts`), so an ended
  session's row stays an hour at most. Each ended session's refresh token is
  revoked at the provider.
- **Identity is the login, not the email** (`accounts.md` §1). A login
  without `email_verified: true` is refused. The user is `iss` + `sub`; the
  email (and the name, for display) is updated at each login and session
  check; the session check takes a new address only when the provider
  confirms it (`security.md` §1). Roles given to an address before its owner
  logged in are claimed at first login (within 3 months).
- **Reassigned addresses**: a later owner of an address doesn't get the
  previous owner's account, and the safeguards keep them from old
  invitations.
- **Second factor**: required for managing the server; researchers and
  coders work without. Sensitive actions need a recent login, renewed by
  each sensitive action (step-up; `security.md` §1).
- **Account roles** and limits: `accounts.md`.
- **Setting up a provider** (e.g. Authentik): redirect URI
  `<ANNOTINDER_PUBLIC_URL>/api/auth/callback`, scopes `openid email
  profile offline_access` (`openid email profile` with
  `OIDC_SESSION_CHECK=false`), a confidential client. `email_verified` must reflect a real check; social
  logins may only be linked to existing users by email if that source verifies
  addresses; a lost second factor must not be recoverable by email alone.
- **The user's sessions**: the Sessions and API keys page (account menu)
  lists the browsers a user is logged in on, and ends any of them or all
  others at once (`GET /me/sessions`, `DELETE /me/sessions/:id`, `POST
  /me/sessions/end-others`).

## 8. Stopping, and deleting a coder's data

Coders can always leave and ask for their data to be deleted; nothing is
deleted by accident or to undo paid work.

**Coder side** (the coding screen's User menu, `userMenu/UserMenu.tsx`):

- *Stop for now*: nothing changes; the dialog says how to continue. A
  coder who signs in: "Sign in on any device to continue." A coder who
  joined by the link: the same link on this device and browser, or their
  continue link (with **Copy**) on another device.
- *Stop for good*: after confirming, `POST /quit` ends the session
  (`ended: { outcome: "quit", at }`); answers are kept. It returns the
  session's **deletion key** (`coder_sessions.deletion_key`, 24 random
  bytes, made the first time), and a dialog gives the **deletion link**
  (`/code/<deployment>/delete?key=<deletion key>`), to use at once (**Ask
  now**) or to copy and keep.
- *Ask to delete my answers*, on the end screen of a finished session:
  `POST /quit` returns the deletion key there too (how the session ended
  stays as it was), and the same dialog opens.
- *The deletion page* (`pages/CodeDeletionPage.tsx`): opening the deletion
  link and pressing **Ask to delete my answers** sends `POST /deletion
  { key }`, which records `coder_sessions.deletion_request`. It needs no
  session, so it works on any device, also much later. An unknown key
  gets 404 `deletion_key_invalid`.
- *Leave and ask to delete my data*, a team's coder's Code page (§5,
  "Joining a team's study"): the same request for every session of theirs
  in the study, and the Code page says _Deleted_ once none is left.

It is a request, not a deletion: AnnoTinder can't know whether the researcher
holds the data elsewhere, and immediate deletion would let a paid coder
withdraw the work after payment. It needs no proof of identity: whoever
holds the deletion link got it from the session itself.

**Researcher side** (the Coders page's "Coders' data", with a notice at the top of the page): open requests come first, with *Delete now*
or *Delete later* (`POST /study/:studyId/sessions/:id/deletion-request/postpone`
sets `postponedAt`; the request stays until the data is deleted), and
**Delete all requests** for all open requests at once, through the same
dialog. Declining isn't a button: that is for the researcher's protocol. Any
coder's data can be deleted (`POST /study/:studyId/coders/delete {
sessionIds?, coders?, participantIds? }`, ADMIN; coders by id; "Delete a
coder's data…" finds them by name, email address, participant id,
pseudo-ID or id): the sessions (device keys, coder id, the request) and all their
answers, also retired ones, and the study's stored results downloads (a file
made before holds the answers; a download link for it stops working). Unit
versions stay. It is a sensitive action (`security.md` §1). A deleted
coder's browser later starts a new session from its link.

**Deleting a coder** (the Coders page's row action; the same request by
coder id; a coder's Sessions… dialog sends the sessions of a coder who signs in
this way too, and "Delete a coder's data…" every coder it finds, with all
their sessions, also coders who sign in without a session)
removes more than the sessions (`removeCoders`, `shared/coderDeletion.ts`):

- the coder's row, with their name, email address, participant id and coder details from the link;
- every session of theirs and its answers, as above;
- their set in the units' `coder_set`, in the draft **and** as deployed: the
  units have no coder from that moment (the runtimes read the sets again).
  The Coders, Units and Deploy pages say how many units have none; the
  researcher assigns them again (**I assign them** on the Coders
  page) and deploys the units.

The name can be given again afterwards: a new coder (a new id), without
the earlier one's units, sessions or address. By session id a coder who
signs in stays, with their units. A coder who joined by the link goes with
their last session, so nothing of them is left.

Every deletion is logged (`session_deletions`: session id, coder id,
requested, deleted, by whom, answer count), so the researcher can
also delete the coder from earlier downloads by coder id (`GET /study/:studyId/coders/deletions`,
Coders › Sessions, `deleted_coders.csv`). It lists no units, no name and no
email address (neither the session's nor the coder's). Of a coder's
participant id it keeps what the researcher chose:

- **The dialog asks, and needs an answer to go on** (where a coder with a
  participant id is deleted; the API: `participantIds`, else 400 `participant_ids_choice`):
  keep the participant ids in the log, or only their hash: the SHA-256 of
  the id exactly as stored, in hex (`participantIdHash`, the same hash as
  the download's `participant_id_hash`). The dialog lists the participant
  ids with a copy button, to pass on to the panel.
- **Search in the deletion log**: paste participant ids (`POST
  /study/:studyId/coders/deletions/search`); the server hashes them and
  says which were deleted, and when (found by the id kept, ignoring case,
  or by its hash).
- Deletions logged before 0.10.0: the coder id of a coder with a
  participant id was that id, so the migration copied it to `participant_id` (the search finds it).
  One that looked like an email address was kept as `sha256:<hash of the
  address in lower case>`, and stays so (no participant id).

`deletedBy` is the researcher's address. The export's `sessions.csv` also has `ended` = `quit`
and a `deletion_requested` column.

## 9. Closing finished sessions

A session that ended (an `end` item, finishing the study, or stopping for
good) is **closed** unless the study keeps sessions open
(`studies.reopen_minutes` null; the first deploy recommends this where
coders sign in, and three hours for a crowd). So finished data won't change, and someone who later gets
into a coder's login or device doesn't see their answers.

- A closed session gets only what its end screen shows: `GET /session`
  returns `endValues` (the answers and unit fields the end message and
  redirect mention) and no other `variables`; `getLoopUnit` answers 409
  `session_closed`.
- Finishing without an `end` item also ends the session (`POST /end` without
  an item, outcome `complete`).
- **Going back**: after completing (not after a screen-out, stopping for
  good or a deletion request) the coder can go back within the study's reopen time
  (`reopen_minutes`, counted from when they last finished; always if the
  study keeps sessions open), and not past their time to finish:
  `POST /reopen`. Going back opens the session
  again (`ended` is cleared); nothing counts down while it is open. The
  session keeps when it was first completed
  (`coder_sessions.first_completed`, the results' `first_completed`), so
  answers made after it can be told apart. `reopen` in `POST /end`'s
  response and in `GET /session` says until when.
- **New units**: when a coder got units since they last loaded the session
  (the researcher added units or moved units to them, and deployed),
  `GET /session` says how many (`newUnits`, with the deployment's
  `newUnitsMessage`), once. A finished session that can still be reopened
  is opened again for them, so they code the new units. The coding screen
  hears of them at once (live updates, `architecture.md` §8.5), so a coder
  who stays on the end screen gets the new units without reloading; while
  it has no stream, the end screen asks `GET /session` every 3 minutes.

Not done on purpose: limiting how far back coders can go during a session.
Coder-level answers are in the browser anyway (conditions use them).

## 10. Response times

Always on: how long coders take per question, for analysis (reading time)
and for spotting clicking-through. In the download (`timings.csv`, and per
unit in `annotations.csv`); mentioned on the privacy help page.

- **The browser measures per question** (`client/src/lib/studyManager/timing.ts`,
  `AnswerTimingSchema`): time to first answer (`firstMs`), time on screen over
  all visits (`totalMs`), time with the page hidden (`hiddenMs`), and how often
  the answer changed (`edits`). Waiting for the server isn't counted. Sent with
  the answers (`timings`) and stored on the answer row
  (`annotation_values.timing`).
- **The server's bound**, since a browser can be tampered with: when the
  server first handed out the unit (`unit_serves`, `servedAt` in
  `listAnnotations`) to the last answer bounds the time on its questions;
  coder-level answers are bounded by the previous post. The download flags
  browsers claiming more time than the server saw (`exceeds_server`, 2 s
  leeway). Too-fast answers show in the server's times themselves.
- Later: inspecting times, distributions, fraud flags.
