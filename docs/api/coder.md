# Coder API

What the coding screen (`HttpCoderApi`, driven by `StudyManager`) calls. Paths
are relative to `/api/d/<deploymentId>` (the study's public id), e.g. `/api/d/k3v9x2m4q7ta/session`
([deployment ids](README.md#deployment-ids)).

- Contracts: `coderEndpoints` in
  [`contracts/src/endpoints/coder.ts`](../../packages/contracts/src/endpoints/coder.ts);
  schemas in `contracts/src/session.ts`, `unit.ts`, `variableValue.ts`.
- Implementation: [`server/src/coder.ts`](../../packages/server/src/coder.ts)
  (routes), [`runtime/requestCoder.ts`](../../packages/server/src/runtime/requestCoder.ts)
  (the runtime and the coder of a request),
  [`runtime/runtime.ts`](../../packages/server/src/runtime/runtime.ts) and the
  modules next to it (the work; `architecture.md` §10).
- Caller: [`client/src/lib/api/httpCoderApi.ts`](../../packages/client/src/lib/api/httpCoderApi.ts).

| Endpoint | | Request | Response |
|---|---|---|---|
| [getSession](#getsession) | `GET /session` | – | `SessionResponseSchema` |
| [getSummary](#getsummary) | `GET /summary` | – | `CoderStudySchema` |
| [getNextUnits](#getnextunits) | `GET /loop/:loop/next?count=` | – | `NextUnitsResponseSchema` |
| [getLoopUnit](#getloopunit) | `GET /loop/:loop/units/:unitId` | – | `CoderUnitResponseSchema` |
| [postUnitVariables](#postunitvariables) | `POST /variables/unit` | `PostUnitVariablesSchema` | `SubmitUnitResponseSchema` |
| [postCoderVariables](#postcodervariables) | `POST /variables/coder` | `PostCoderVariablesSchema` | – |
| [assignCondition](#assigncondition) | `POST /experiment/:name` | – | `{ value }` |
| [endSession](#endsession) | `POST /end` | `EndSessionSchema` | `EndSessionResponseSchema` |
| [reopenSession](#reopensession) | `POST /reopen` | – | – |
| [quitSession](#quitsession) | `POST /quit` | – | `QuitSessionResponseSchema` |
| [requestDeletion](#requestdeletion) | `POST /deletion` | `DeletionKeySchema` | – |
| [getContinueLink](#getcontinuelink) | `GET /continue` | – | `ContinueLinkSchema` |
| [newContinueLink](#newcontinuelink) | `POST /continue/new` | – | `ContinueLinkSchema` |
| [redeemContinue](#redeemcontinue) | `POST /continue/redeem` | `RedeemContinueSchema` | `RedeemContinueResponseSchema` |
| [listDevices](#listdevices) | `GET /devices` | – | `SessionDevicesSchema` |
| [removeDevice](#removedevice) | `DELETE /devices/:deviceId` | – | – |
| [postDisplay](#postdisplay) | `POST /display` | `DisplayEntrySchema` | – |
| [coderEvents](#coderevents) | `GET /events` | – | Server-Sent Events of `CoderEventSchema` |
| [listSessions](#listsessions-outside-deployments) | `GET /api/coder/sessions` (not under `/d/`) | – | `CoderStudySchema[]` |
| [checkDeviceClaim / deviceClaim](#checkdeviceclaim--deviceclaim) | `POST /claim/check`, `POST /claim` | – | `JoinCheckSchema` / `JoinedSchema` |
| [checkJoin / join](#joining-outside-deployments) | `POST /api/coder/join/check`, `POST /api/coder/join` (not under `/d/`) | `JoinRequestSchema` | `JoinCheckSchema` / `JoinedSchema` |
| [getTeam](#team-studies-outside-deployments) | `GET /api/coder/team` (not under `/d/`) | – | `TeamOverviewSchema` |
| [leaveTeamStudy](#team-studies-outside-deployments) | `POST /api/coder/team/:deployment/leave` (not under `/d/`) | `LeaveRequestSchema` | – |
| [putTeamSettings](#team-studies-outside-deployments) | `PUT /api/coder/team/settings` (not under `/d/`) | `TeamSettingsSchema` | `TeamSettingsSchema` |
| [getSettings / putSettings](#settings-outside-deployments) | `GET` / `PUT /api/coder/settings` (not under `/d/`) | `UserSettingsSchema` | `UserSettingsSchema` |

## Sessions and headers

The session comes from an httpOnly device cookie (`annotinder_device`, one for
all studies; the session in a study is derived from it, `coder-identity.md`
§4), so the client must be served from the server's origin. No CORS headers.
Request headers:

| Header | When | What |
|---|---|---|
| `x-annotinder: 1` | always | CSRF: cross-site forms can't send it |
| `x-link-secret` | from the URL (`/code/<deployment>?link=<secret>`) | starts a session on first use. Without a link or with an unknown one: 404 `link_not_found` ([below](#requests-that-dont-belong-to-the-study)); revoked: 403 `link_revoked`; retired: 403 `link_inactive`; a crowd's study at its most coders: 403 `study_full`. Started sessions go on |
| `x-url-params` | the page's other query parameters | the declared URL parameters (`urlParams`), the participant id's parameter (`participantParam`, where the link carries one) and `source`, stored as `$session` values (at most 256 characters; missing or invalid: 400 `url_param_missing` / `url_param_invalid`). The participant id is part of the device key, so a device keeps a session per participant id |
| `x-new-session: 1` | first request only | start another session for a coder who already has one (after 409 `coder_has_session`). A coder has at most 5 sessions in a study (`MAX_SESSIONS_PER_CODER`, `runtime/startSession.ts`): asking for a sixth with this header gets 403 `coder_session_limit` (without it, 409 `coder_has_session` as before) |
| `x-researcher-codes: 1` | first request only | a researcher of the study codes on its link without sign-in anyway (after 409 `researcher_link`, [below](#login)): the session starts, marked as a researcher's |
| `x-anonymous-start: 1` | first request only | someone who is signed in starts on a link without sign-in (after 409 `anonymous_start`, [below](#login)): the session starts, without their address |
| `x-use-login: 1` | the page of a coder who signs in, when it follows the login | the device moves to the login's session (after **Sign in with another account**, or a study opened from the coder home; [below](#login)). Ignored for a session of a coder who came by the link |
| `x-annotinder-version` | after `GET /session` | the loaded session's `version` (below) |

### Login

How a coder gets in follows from who the study's coders are (the study's
`kind`, `architecture.md` §6.1): a team's coders sign in, a crowd's come
by the link. The login cookie (`annotinder_session`) is read only
on a device without a session here, to find the coder's session or start
it, and with `x-use-login: 1` (`coder-identity.md` §5). Never in previews.

**A team**: a new session without a login gets 401 `auth_required` (401
means nothing else). The coder linked to the login is
that coder (`coder-identity.md` §2, §5). A coder who hasn't joined yet,
a login that is no coder's and that self sign-up takes, and a researcher
of the study get 409 `join_required`: they join first
([below](#joining-outside-deployments)). A coder who left gets 403
`coder_left`; any other login 403 `email_not_allowed`. Where the researchers assign the units, a coder who
has no units in the deployed coder set gets 403 `no_units_yet`. A
claim link's token as the link (a coder's personal link from 0.10 is
one) gets 409 `claim_link`, to anyone but a coder of the study: the
client opens the claim link's page. A device whose session is of a coder
without an address, linked to no login, gets 409 `claim_device` on
every request: the person signs in and joins as that coder
([checkDeviceClaim / deviceClaim](#checkdeviceclaim--deviceclaim)).

**A crowd**: the session is of the coder with
the link's participant id (`participantParam`, ignoring case; a link
without it gets 400 `url_param_missing`), made the first time; with a
single link (no `participantParam`), of a new coder (past the study's most coders,
403 `study_full`). Either way the coder has a random id (`$session.coder`). A coder who already has a session on another
device gets 409 `coder_has_session` (`{ error, code, contact }`: the
study's contact person, `{ name, email }`, or null); with
`x-new-session: 1` they start another session. A login never names such a
session: it has no email, and a login never finds it. When one would
start and the request is signed in, the person is asked first:

- a researcher of the study (a role in it): 409 `researcher_link`, with
  the study's id for its preview (`{ error, code, studyId }`); with
  `x-researcher-codes: 1` the session starts, marked as a researcher's
  (`coder_sessions.researcher`, `coder-identity.md` §5);
- anyone else: 409 `anonymous_start`, with the login's address
  (`{ error, code, email }`): they take part anonymously. With
  `x-anonymous-start: 1` the session starts. Nothing is stored before
  that.

**A blocked coder** (the researchers blocked them) still gets their
session (`GET /session`, with `access: "blocked"` and `blockMessage`),
`POST /quit`, the continue link and devices, and `POST /deletion`. Every
other session request gets 403 `coder_blocked`, with the researchers'
message as `error` (by default "You can't continue in this study. Your
answers are saved."). A blocked coder starts no new session
(`coder-identity.md` §2, "The study's coders").

**A coder whose time to finish is over** (the study's time limits; their
session hasn't ended) can ask the same, with `access: "timed_out"`; every
other session request gets 403 `time_up`. Their answers stay; when the
researchers give more time, they go on.

Coders who sign in see "Signed in as X (N
units)" with **Sign in with another account**, which returns with
`?login=1`; so does a study opened from the coder home's list of the
login's sessions on other devices. The page reads it once and takes it out
of the address (`pages/CodePage.tsx`), and sends `x-use-login: 1` until the
page is closed or loaded again. A device that has a session of another
address then moves to the new login's session (`followLogin`,
`runtime/requestCoder.ts`): on a shared device each coder codes their own
units.

### Requests that don't belong to the study

Before a study is loaded, a request must show that it belongs there
(`Deployments.admit`, `runtime/registry.ts`). One of:

- the secret of one of the study's links (`x-link-secret`), or a working
  claim link's token there;
- a device cookie that has a session in the study;
- a continue link of the study ([redeemContinue](#redeemcontinue));
- a deletion key of the study ([requestDeletion](#requestdeletion));
- a login with a session in the study as a coder who signs in: the address the
  session started with, or the coder's address now (the researchers changed
  it since; `loginHasSession`). This only loads the study (e.g. after
  the server restarted): the session itself is found by the login as
  described above. A login never finds the session of a coder who came by the link.

Anything else gets one answer, the same whether the study exists, is
deployed or is suspended, and for a deployment id that isn't one. Status
404, with the body:

```json
{ "error": "Nothing here: open the link you were given", "code": "link_not_found" }
```

A device without a session that comes without a link, or with an unknown
one, gets the same answer from a study that is loaded. A preview
(`<publicId>.preview`) answers 401 instead, to a request without a valid
preview token that isn't from a device of that preview either (the token
expired: open the preview again). The session routes count such a request
as asking for a new session (the limit on new sessions per address, below).

**New design versions.** `GET /session` returns the deployment's `version`,
bumped on each deploy; the client sends it back on every request. Requests
with an old version (all but `/session`, `/continue`, `/continue/new` and
`/devices`) get 409
`design_changed` before anything is stored; the client reloads the session
and continues (`docs/client.md` §2).

Errors are `{ error, code?, issues? }` ([README](README.md#errors)), with
`code` from `CoderErrorCodeSchema`; a 500 also has `requestId`. See
[`docs/coder-identity.md`](../coder-identity.md).

**Limits.** A request body can be 2 MB (413 `request_too_large`); one
answer as large as the server's setting allows (413 `answer_too_large`).
Rate limits are per address (`security.md` §3): 429 `rate_limited` (one of
the `CoderErrorCodeSchema` codes) with a `Retry-After` header in seconds.
Besides the limit on all coder requests there is one on new sessions: a
request of a device that has no session in the study counts, whether it
starts one, is refused, or shows a link that doesn't exist. Requests of a
device with a session don't count (unless they ask for a new one,
`x-new-session`). The coding client tries again by itself after a 429, a
408, a 5xx or a network error (`docs/client.md` §2).

## Endpoints

### getSession

`GET /session` → `SessionResponseSchema`

The **coder codebook** (`CoderCodebookSchema`, contracts `toCoderItems`)
and its `version`, per-loop progress and the coder's
variables (including experiments' conditions), and `ended` if the
session ended at an `end` item. The coder codebook has only what coding
needs: unit loops keep their layout items, questions and order, without their
`units` (the server works out the units: no parts, placements or
checks); no Study entry, no researcher notes, and experiments only with
their options (an invisible step: the client asks `assignCondition`). Its
`urlParams` are the URL parameters that are design variables (name and
`values`): the client reads their values from the session as
`$var.<name>`. Creates the session on first use, with its values: the
coder (`coder`: who the coder is, `coder-identity.md` §2), the URL
parameters and `source`.
`login`: the address the session of a coder who signs in signed in with; null for a
coder who came by the link. `joinedBy`: how the session's coder came in
(`invited`, `participant_id` or `public`; absent in previews).
`progress` also tells a coder coming back where they left off: the
client welcomes back a coder who came by the link and whose session has finished units on
the page's first load (`docs/client.md`). Per loop, `totalUnits` is how
many units the coder gets and `openUnits` how many of them they haven't
finished (both null when that depends on other coders): the client shows
units left open in a loop the coder already left as unanswered. `signIn`: how signing in stands in the session: `required` (its coder
signs in) or `none` (a coder who came by the link, and previews). `frozen`: the
coder-level answers that can't change any more, because the coder coded
units in a loop that depends on them (contracts `loopDependencies`).
`access`: whether the coder can go on (contracts `coderAccess`): `open`,
`finished`, `screened_out`, `blocked`, `paused` (the deployment is
paused) or `timed_out` (their time to finish is over); `blockMessage`:
what a blocked coder sees. `contact`: the study's contact person (`{
name, email }`; null for a crowd that doesn't show them), shown with a
closed state. `deadline`: when the coder's time to finish
ends (contracts `finishDeadline`), or null; a completed session can be
reopened until then at the latest. `checkEnd`: with a
session that a check ended (`ended.check`, the loop's key), that
check's `message` and `redirectUrl`.

### getSummary

`GET /summary` → `CoderStudySchema`: this device's session in the
deployment, for the coder home (`/code`): the study's public title
(`title`: the deployed design's `public.title`, null without one;
never the study's name, which is private), when it
started and was last active, how it ended (`ended`: `complete`,
`screenout`, `quit`; null while it goes on) and the units answered. 404
`link_not_found` without a session; never starts one. The device's key includes the
participant id from the URL, so `x-url-params` with it finds the session of a link
that carries one. The server can't list a device's studies (its keys are
per study, §4 of coder-identity.md): the browser remembers which it
opened (`client/src/lib/session/studies.ts`) and asks each.

### listSessions (outside deployments)

`GET /api/coder/sessions` → `CoderStudySchema[]` (contracts
`coderAccountEndpoints`): the studies of a logged-in coder who signs in, on any
device: the sessions they signed in to (`signedInSessionsOf`; never a
session started by the link, which the coder home finds by device only), then the studies where the
login is a coder's who may start (not blocked, not left; one who hasn't
joined yet, to join; else, where the researchers assign units and the
design has unit blocks, with units in the deployed `coder_set`) and has no session yet (`started` and
`lastActive` null, `link`: the secret of the study's link, to start there;
`unopenedStudies`, `shared/coderStudies.ts`). 401 `auth_required` without a
login. To continue one on a device that has no session in that study, the
client opens the study's page with `?login=1` and so sends `x-use-login: 1`:
the server adds the device to the coder's session, without a link
(`coder-identity.md` §5).

### Joining (outside deployments)

`POST /api/coder/join/check` and `POST /api/coder/join`, with `{
deployment, link?, token? }` (`JoinRequestSchema`: the study's public
id, and the secret of the link it was opened with, needed to sign up, or
a claim link's token, its `key`; `coder-identity.md` §5). Both need a
login (401 `auth_required`) and are rate-limited per address (`claim`).
A team's study that isn't deployed, or is suspended, gets 404
`link_not_found`; a claim link that doesn't work (unknown, used,
replaced, expired, or its coder has an account) 404 `claim_invalid`; a
coder who left 403 `coder_left`; a login that may not join 403
`email_not_allowed`.

`check` changes nothing and gives the join screen: `{ title,
researchers, researcherOf }`, the study's public title, its researchers
(each user with a role in it and a login, but the viewer: `{ name,
email, contact, studies }`, `studies` the studies shared now, 0: not
connected), and the study's id when the login has a role in it (for its
preview). `join` joins: it sets `coders.joined_at` (a coder the
researchers added), makes the coder (self sign-up: 403 `study_full` past
the most coders; a researcher of the study the same way) or claims it
(409 `coder_exists` when the login is a coder of the study already, or
its address is another coder's), connects the coder with the study's
researchers, and gives `{ link }`: the secret of the study's link, to
start coding there (null: no link takes coders yet).

### checkDeviceClaim / deviceClaim

`POST /claim/check` and `POST /claim`, no body, no session needed: the
join screen and Join for the team's coder whose session this device has
(by its device cookie), after 409 `claim_device`. Both need a login (401
`auth_required`; 403 `email_not_allowed` for an address that isn't
confirmed) and are rate-limited per address (`claim`). Any other device,
or a coder with an address or a login, gets 404 `claim_invalid`. `check`
answers as [checkJoin](#joining-outside-deployments); `claim` joins as a
claim link does (409 `coder_exists` the same way) and gives `{ link }`.

### Team studies (outside deployments)

`GET /api/coder/team` → `TeamOverviewSchema` (401 `auth_required`
without a login): the login's team studies that they joined (`{
deployment, title, joinedAt, leftAt, deletion, researchers }`; `deletion`
`requested`, or `done` once no session is left; researchers by user id,
with name and address where the coder may see them, and the contact
person marked), their connections (contracts `ConnectionSchema`) and
`detailsShown`.

`POST /api/coder/team/:deployment/leave` with `{ deleteData }` (204)
leaves a study the login joined (404 `link_not_found` otherwise): sets
`left_at`, frees the coder's units in progress and, with `deleteData`,
asks for every session of theirs in the study to be deleted (the
sessions' `deletion_request`, as `POST /deletion` does). In the study's
log as coder activity.

`PUT /api/coder/team/settings` with `{ detailsShown }` (`shared`: connected
researchers see the coder's name and address while they share a team
study; `always`) → the same.

### getNextUnits

`GET /loop/:loop/next?count=<k>` → `NextUnitsResponseSchema` (`{ units,
groups? }`; `groups`: a crowd's coder's group in each group set, once
given, for `$coder.groups` in the design)

`:loop` is the loop's `id` in the design (`loop_1`, `loop_2`, ...; contracts
`unitLoops`): the same loop in every version of the design. The same goes for
`loop` in `POST /variables/unit` and in the session's `progress`.

The server picks the coder's next `count` units (default 1, at most
`MAX_UNIT_BATCH`, 20): their units in the loop (handed out whole, or
drawn from a queue with leases) and the test units, in order. The ones they haven't
finished come first, so asking again returns the same ones until they are
answered: the client asks for a batch and again before it runs out. A unit
drawn from a queue is leased to the coder (a lease they hold is renewed).
Empty: the coder is done with the loop. 409 while the study is paused
(`active: false`).

A loop can add the **test units** (the units' `test_set`: overlap,
practice, check; `docs/architecture.md` §6.2) among the coder's own.
The right-answer columns of check units are not in
the unit's data. The unit's data has
`test_set`, its test set (`practice`, `overlap`, `check`; null for a coding
unit), when the design uses `$unit.test_set`, and always on practice units.
A practice unit has `practice: { retry, message?, questions: { <question>: { key,
message? } } }`: the answer cells and message templates, so the client checks each
practice question as it is answered (contracts `answerKey.ts`), shows the
feedback, and with `retry` asks again until right. Check and overlap units
look like any other (unless the design uses `$unit.test_set`); check cells
never leave the server. In a design with stop items, a test unit has
`ignoresStops: true`: it never stops.

A unit a **stop item** holds for (`architecture.md` §6.3, stop items) goes
to no coder who has no answers to it; a coder who has it keeps it.

The server works out the units from how the coder gets units and the
session's values (`architecture.md` §6.3): all units, units that still
need coders, or their set in `coder_set`; of a crowd with group sets,
narrowed to the units of the coder's group in every group set where the
unit has a value (at the coder's first unit block they get a group in
each group set: `architecture.md` §6.1); plus the test units, within the loop's
part and placements (§6.2). With divided units a coder draws a part's
units from its queue in the first loop they reach that goes through that
part; a later loop through the same part gives them the units they
finished there, fixed when they first ask for it. A session without a
value it needs gets 409 `not_assigned`; a session whose values select no
units gets none in the loop.

### getLoopUnit

`GET /loop/:loop/units/:unitId` → `CoderUnitResponseSchema`

A unit the coder already has (finished, in progress or held), with their
answers: to go back to it, e.g. after resuming.

### postUnitVariables

`POST /variables/unit` (`PostUnitVariablesSchema`) → 200 `SubmitUnitResponseSchema`

One finished unit's answers: every question of the loop (`skip` for
questions a condition hid). Validated against the design, then stored
before the response; values of variables not sent (e.g. questions a
design update removed) are kept. `timings`: per question, how long the
coder took, as the browser measured it (`AnswerTimingSchema`,
`coder-identity.md` §10).

The response is usually `{}`. On practice questions the timing has
`tries`: the answers given until right. For a check unit that brings the
coder's health to 0: `checkEnd`, the check's `message` and
`redirectUrl` (a setting's URL filled in); the session ends, screened out,
and the client shows it. A check unit's response never says right or wrong.
`unitsChanged: true`: the coder's units changed since they last loaded the
session (the researcher gave them units or took some away); the client
loads the session again to see what is open, without moving the coder. The
units of a loop count as the coder's once they enter it, so entering the
next loop is not a change.

**A save point** (`stop`: a stop item's number among its loop's stop
items, from 0): the coder reached that stop item. The body has the
answers to the loop's questions above it (`skip` for hidden ones; 400 if
one is missing); they are stored, and the item's rules are checked over
every coder's current answers to the unit (with `for: "group"`, those of
the coder's group; with `for: "me"`, the coder's). `stop: true` when they hold: the coder skips the rest
of the unit, and the client then posts the finished unit with those
questions skipped. A test unit's answer is always `{}`. A stop item whose
rules only count the coder's own answer (each rule `coders: 1`) is
checked by the client, without a save point.

### postCoderVariables

`POST /variables/coder` (`PostCoderVariablesSchema`) → 204

The coder-level answers (survey questions outside loops), all of them as
the client has them. The server writes a row for each answer that changed
(answer rows without a unit, like unit answers); values the server
assigned (experiments' conditions) and frozen answers (`frozen` in the session)
are left as they are. `timings`: for the
questions visited since the last post, how long the coder took; an
answer that didn't change gets its timing updated.

### assignCondition

`POST /experiment/:name` → `{ value }` (a `VariableValue`)

The coder reached the experiment `name` (`variable.type: "experiment"`) in
the design's flow (the client evaluates conditions): the server assigns its
condition now, once, and
returns it; reached again, the same value. With `param`, a session whose
link carried that URL parameter gets its value (409 if it isn't one of the
conditions); a session without a value is drawn. `draw: "random"` draws by
weight; `"balanced"` takes the option the fewest coders who reached it
have (a tie broken at random), under a lock, counting with `stratify` only coders with the same
answers to those questions (as saved: the client saves its answers first)
and the same `session.<name>` values. How the condition was assigned is
kept with the session (`link` or `drawn`).
404 for a name that is no experiment.

### endSession

`POST /end` (`EndSessionSchema`: `{ item?, unit? }`) → `EndSessionResponseSchema` (`{ reopen }`)

The coder reached this `end` item, or (without `item`) finished the study:
the session is over. The server stores the item and its outcome from the
design (`screenout` or `complete`; without an item `complete`; 400 if the
design has no such end item). An end inside a unit loop names the unit it
was reached on, `unit: { loop, id }` (400 unless the coder answered it; the
client saves the unit first). Afterwards units and answers are refused with
409 `session_ended`, and the session is closed unless the study keeps
sessions open (`coder-identity.md` §9): `GET /session` returns `ended` and
only `endValues` (what the end screen shows), and `getLoopUnit` answers 409
`session_closed`. `reopen`: whether, and until when, the coder can go back
(null: not). Ending an ended session changes nothing.

### reopenSession

`POST /reopen` → 204: goes back after completing, while `reopen` allows (409
`session_closed` otherwise): the session is open again, with all its
answers.

### quitSession

`POST /quit` → `QuitSessionResponseSchema` (`{ deletionKey }`)

The coder stops for good: if the session hadn't ended, it ends with
outcome `quit` (no item); a session that ended before stays as it ended.
Returns the session's deletion key, made the first time and the same
after that. The client shows it as the deletion link,
`/code/<deployment>/delete?key=<deletion key>`
(docs/coder-identity.md §8).

### requestDeletion

`POST /deletion` (`DeletionKeySchema`: `{ key }`) → 204

No session needed: asks for the answers of the session with this deletion
key to be deleted, on any device, also much later. `GET /session` of that
session then returns `deletionRequest`, and the session can't be reopened.
The researcher decides on the request (docs/coder-identity.md §8). A key
that is no session's: 404 `deletion_key_invalid`. Counted as asking for a
new session (the limit on new sessions per address).

### getContinueLink

`GET /continue` → `ContinueLinkSchema` (`{ token }`)

The session's continue link ("Continue on another device",
`docs/coder-identity.md` §4): made the first time, the same token after
that. The client shows it as `/code/<deployment>?continue=<token>`. It has
no expiry of its own: it works as long as the session can be opened.
Continue links are for coders who came by the link: coders who sign in
do so on the other device
instead, and get 403 `continue_not_allowed` here, as for
[newContinueLink](#newcontinuelink), [listDevices](#listdevices) and
[removeDevice](#removedevice).

### newContinueLink

`POST /continue/new` → `ContinueLinkSchema`

A new continue link for the session: the old one stops working (devices
that joined with it stay; [removeDevice](#removedevice) removes them).

### redeemContinue

`POST /continue/redeem` (`RedeemContinueSchema`: `{ token }`) → `RedeemContinueResponseSchema` (`{}`)

No session needed: adds this device to the link's session, with keys
without and with the coder's participant id (and gives it a device cookie
if it has none). Usable more than once. Whether the session can still be
opened is decided afterwards, as for any device. A token that isn't the
session's (any more): 404 `continue_invalid`, or `link_not_found` while
the study isn't loaded (as any request that doesn't belong to the study).
Rate limited per address (`security.md` "Rate limits").

### listDevices

`GET /devices` → `SessionDevicesSchema` (`{ devices: SessionDevice[] }`)

The session's devices, the oldest first: `id`, `deviceType`, `browser`,
`os` (null: unknown), `created`, and `current` (the device asking). A
device that joined with the continue link is listed once.

### removeDevice

`DELETE /devices/:deviceId` → 204

Removes another device from the session: its keys stop finding the session,
so its next request is that of a new device. The answers made on it keep
their device. The device asking: 400 `device_current`. A device that isn't
one of the session's: 404.

### postDisplay

`POST /display` (`DisplayEntrySchema`: `{ keys, theme? }`) → 204

How the coder's screen looks now (docs/client.md §4 "Display"): their keys
for answers and, where coders choose it, the theme. Sent when the coding
screen starts and when it changes. Recorded
on the session with a timestamp when it differs from the last entry, at most
`MAX_DISPLAY_CHANGES` (100); the researcher's coder list shows them
(`CoderProgress.display`).

### coderEvents

`GET /events` → `text/event-stream`

Live updates while the coding screen is open (`architecture.md` §8.5): a
Server-Sent Events stream of the session, for the coder the request is from
(the same headers and cookie as every request here). It never starts a
session (404 `link_not_found` for a device without one), and is not offered
in previews. It starts with a `retry: 5000` hint; a comment every 25 s keeps
proxies from closing it. Each event is `event: <type>` with its JSON
(contracts `coderEvents.ts`), and names what changed, never answers or
units: the client asks again (`GET /session`).

| Event | When |
| --- | --- |
| `access` `{ change }` | the researchers blocked (`blocked`) or unblocked (`unblocked`) the coder, paused (`paused`) or resumed (`resumed`) the study, or changed its time to finish (`time_limits`) |
| `units` | the researchers changed how the coder gets units |
| `deployed` | a new version was deployed (with its units, and the coders it blocked or moved) |

Other types may come later: clients ignore types they don't know. A blocked
coder can keep or open a stream (to hear `unblocked`). At most 10 streams per coder (429
`too_many_streams`), and as many on the server as `ANNOTINDER_CODER_STREAMS`
allows (default 5,000; 503 `streams_full` above it): the client then checks
now and then instead. The coders with a stream open are **coding now** in the
researchers' coder list (`CoderResponse.codingNow`).

### Settings (outside deployments)

`GET /api/coder/settings` → `UserSettingsSchema`; `PUT` replaces them (the
same body, 400 for anything unknown). The logged-in person's own settings
(the login cookie; 401 without): the theme, answering with keys, the
shortcut style and the shortcut badges, so they follow them to every
device. The coding screen reads them when it opens and saves each change
there too (`CoderSettingsProvider`); without a login they stay in the
browser.
