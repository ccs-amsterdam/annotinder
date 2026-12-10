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
| [takeSet](#takeset) | `POST /sets/next` | – | `TakeSetResponseSchema` |
| [reopenSession](#reopensession) | `POST /reopen` | – | – |
| [quitSession](#quitsession) | `POST /quit` | `QuitSessionSchema` | – |
| [getContinueLink](#getcontinuelink) | `GET /continue` | – | `ContinueLinkSchema` |
| [newContinueLink](#newcontinuelink) | `POST /continue/new` | – | `ContinueLinkSchema` |
| [redeemContinue](#redeemcontinue) | `POST /continue/redeem` | `RedeemContinueSchema` | `RedeemContinueResponseSchema` |
| [listDevices](#listdevices) | `GET /devices` | – | `SessionDevicesSchema` |
| [removeDevice](#removedevice) | `DELETE /devices/:deviceId` | – | – |
| [postDisplay](#postdisplay) | `POST /display` | `DisplayEntrySchema` | – |
| [listSessions](#listsessions-outside-deployments) | `GET /api/coder/sessions` (not under `/d/`) | – | `CoderStudySchema[]` |
| [getSettings / putSettings](#settings-outside-deployments) | `GET` / `PUT /api/coder/settings` (not under `/d/`) | `UserSettingsSchema` | `UserSettingsSchema` |

## Sessions and headers

The session comes from an httpOnly device cookie (`annotinder_device`, one for
all studies; the session in a study is derived from it, `coder-identity.md`
§4), so the client must be served from the server's origin. No CORS headers.
Request headers:

| Header | When | What |
|---|---|---|
| `x-annotinder: 1` | always | CSRF: cross-site forms can't send it |
| `x-link-secret` | from the URL (`/code/<deployment>?link=<secret>`) | starts a session on first use. Without a link or with an unknown one: 404 `link_not_found` ([below](#requests-that-dont-belong-to-the-study)); revoked: 403 `link_revoked`; at its maximum: 403 `link_used_up`; retired: 403 `link_inactive`. Started sessions go on |
| `x-url-params` | the page's other query parameters | the declared URL parameters (`urlParams`), a crowd's participant id parameter (`participantParam`) and `source`, stored as `$session` values (at most 256 characters; missing or invalid: 400 `url_param_missing` / `url_param_invalid`). The participant id is part of the device key, so a device keeps a session per participant id |
| `x-new-session: 1` | first request only | start another session for a coder who already has one (after 409 `coder_has_session`). A coder has at most 5 sessions in a study (`MAX_SESSIONS_PER_CODER`, `runtime/startSession.ts`): asking for a sixth with this header gets 403 `coder_session_limit` (without it, 409 `coder_has_session` as before) |
| `x-researcher-codes: 1` | first request only | a researcher of the study codes on its crowd link anyway (after 409 `researcher_link`, [below](#login)): the session starts, marked as a researcher's |
| `x-use-login: 1` | an expert coder's page that follows the login | the device moves to the login's session (after **Sign in with another account**, or a study opened from the coder home; [below](#login)). Ignored in a crowd's study |
| `x-annotinder-version` | after `GET /session` | the loaded session's `version` (below) |

### Login

Only expert coders sign in. The login cookie (`annotinder_session`) counts
only where the deployed design requires sign-in (expert coders); in a
crowd's study it never names a session: a browser that happens to be
logged in (a researcher's, say) gets a session without an email, like any
other, and a login never finds a crowd's session. The one thing read of it
there, when a session would start (never in previews): whether it is a
researcher of the study (a role in it). A researcher is asked first: 409
`researcher_link`, with the study's id for its preview
(`{ error, code, studyId }`); with `x-researcher-codes: 1` the session
starts, marked as a researcher's (`coder_sessions.researcher`,
`coder-identity.md` §5). Where it counts, it is
read only on a device without a session here, to find the coder's session
or start it, and with `x-use-login: 1` (`coder-identity.md` §5). Never in
previews. A new session without a login gets 401 `auth_required` (401
means nothing else). The session's coder is the one whose email address
the login has (`coder-identity.md` §2, §5); a login that isn't the address
of an expert coder who may start (where coders code their own units, one
in the deployed coder set) gets 403 `email_not_allowed`. Where the study
lets coders sign themselves up or hands out coder sets as coders come
(`coder-identity.md` §5), such a login becomes an expert coder or gets the
next set nobody has; when the study has its maximum of coders or no set
is left: 403 `study_full`.

A crowd's session is of the coder with the link's participant id
(`participantParam`, ignoring case), made the first time; without one, of a
new coder. Either way the coder has a random id (`$session.coder`). A
crowd's coder who already has a session on another device gets 409
`coder_has_session` (`{ error, code }`); with `x-new-session: 1` they
start another session.

Expert coders always sign in. The start screen shows "Signed in as X (N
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

- the secret of one of the study's links (`x-link-secret`);
- a device cookie that has a session in the study;
- a continue link of the study ([redeemContinue](#redeemcontinue));
- a login with an expert coder's session in the study: the address the
  session started with, or the coder's address now (the researchers changed
  it since; `loginHasExpertSession`). This only loads the study (e.g. after
  the server restarted): the session itself is found by the login as
  described above. A login never shows a crowd's study.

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
their options (an invisible step: the client asks `assignCondition`). Creates
the session on first use, with its `$session` values: the coder
(`coder`: who the coder is, `coder-identity.md` §2), the URL parameters and `source`.
`login`: the address an expert coder's session signed in with; null for a
crowd. `progress` also tells a coder coming back where they left off: the
client welcomes back a crowd's coder whose session has finished units on
the page's first load (`docs/client.md`). Per loop, `totalUnits` is how
many units the coder gets and `openUnits` how many of them they haven't
finished (both null when that depends on other coders): the client shows
units left open in a loop the coder already left as unanswered. `signIn`: how signing in stands in the study: `required` (expert
coders) or `none` (a crowd, and previews). `frozen`: the
coder-level answers that can't change any more, because the coder coded
units in a loop that depends on them (contracts `loopDependencies`).

### getSummary

`GET /summary` → `CoderStudySchema`: this device's session in the
deployment, for the coder home (`/code`): the study's public title
(`title`: the deployed design's `public.title`, null without one;
never the study's name, which is private), when it
started and was last active, how it ended (`ended`: `complete`,
`screenout`, `quit`; null while it goes on) and the units answered. 404
`link_not_found` without a session; never starts one. The device's key includes the
crowd's participant id from the URL, so `x-url-params` with it finds the session of a link
that carries one. The server can't list a device's studies (its keys are
per study, §4 of coder-identity.md): the browser remembers which it
opened (`client/src/lib/session/studies.ts`) and asks each.

### listSessions (outside deployments)

`GET /api/coder/sessions` → `CoderStudySchema[]` (contracts
`coderAccountEndpoints`): a logged-in expert coder's studies, on any
device: the sessions they signed in to (`expertSessionsOf`; never a
crowd's, which the coder home finds by device only), then the studies where the
address is an expert coder's who may start (where coders code their own
units: with units in the deployed `coder_set`) and has no session yet (`started` and
`lastActive` null, `link`: the secret of the study's link, to start there;
`unopenedStudies`, `shared/coderStudies.ts`). 401 `auth_required` without a
login. To continue one on a device that has no session in that study, the
client opens the study's page with `?login=1` and so sends `x-use-login: 1`:
the server adds the device to the coder's session, without a link
(`coder-identity.md` §5).

### getNextUnits

`GET /loop/:loop/next?count=<k>` → `NextUnitsResponseSchema` (`{ units }`)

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
practice, gold; `docs/architecture.md` §6.2) among the coder's own.
Their answer columns (`answer_<question>`, `feedback_<question>`) are not in
the unit's data. The unit's data has
`test_set`, its test set (`practice`, `overlap`, `gold`; null for a coding
unit), when the design uses `$unit.test_set`, and always on practice units.
A practice unit has `practice: { retry, message?, questions: { <question>: { key,
message? } } }`: the answer cells and feedback, so the client checks each
practice question as it is answered (contracts `answerKey.ts`), shows the
feedback, and with `retry` asks again until right. Gold and overlap units
look like any other (unless the design uses `$unit.test_set`); gold cells
never leave the server.

The server works out the units from the study's distribution and the
session's values (`architecture.md` §6.3): all units, the coder's own in
`coder_set`, or units divided while coding; narrowed to the condition's in
`condition_set` of the experiment that selects units (one the coder has no
condition for yet is assigned now); plus the test units, within the loop's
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
`tries`: the answers given until right. For a gold unit that brings the
coder's health to 0: `end`, the screen-out end item the session ended at (the
client shows it). A gold unit's response never says right or wrong.
`unitsChanged: true`: the coder's units changed since they last loaded the
session (the researcher gave them units or took some away); the client
loads the session again to see what is open, without moving the coder. The
units of a loop count as the coder's once they enter it, so entering the
next loop is not a change.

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
the design's flow (the client evaluates conditions): the server draws its
condition now, once, and
returns it; reached again, the same value. `draw: "random"` draws by
weight; `"balanced"` takes the option the fewest coders who reached it
have (a tie broken at random), under a lock, counting with `stratify` only coders with the same
answers to those questions (as saved: the client saves its answers first)
and the same `session.<name>` values. `"url_param"` takes the session's
URL parameter `param` (409 if it isn't one of the conditions). An
experiment that selects units (`selectsUnits: true`) without `options` draws from
`condition_set`'s values (409 while it has none).
404 for a name that is no experiment.

### endSession

`POST /end` (`EndSessionSchema`: `{ item?, unit? }`) → `EndSessionResponseSchema` (`{ reopen, moreSets? }`)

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
(null: not). `moreSets`: the coder can take another coder set (`takeSet`).
Ending an ended session changes nothing.

### takeSet

`POST /sets/next` → `TakeSetResponseSchema` (`{ set, units }`): "Code
another set". Where the study offers expert coders more sets
(`coder_signup.moreSets`, own units; `moreSets` in `GET /session` and
`POST /end`), gives the coder the next coder set nobody has: its name and
number of units. Its units come after the coder's in the same session,
which is open again. 409 `no_set_left` when the study doesn't offer more
sets or none is left.

### reopenSession

`POST /reopen` → 204: goes back after completing, while `reopen` allows (409
`session_closed` otherwise): the session is open again, with all its
answers.

### quitSession

`POST /quit` (`QuitSessionSchema`: `{ requestDeletion }`) → 204

The coder quits: if the session hadn't ended, it ends with outcome `quit`
(no item). With `requestDeletion` the coder also asks for their answers to
be deleted (also after the session ended): `GET /session` then returns
`deletionRequest`. The researcher decides on it (docs/coder-identity.md §8).

### getContinueLink

`GET /continue` → `ContinueLinkSchema` (`{ token }`)

The session's continue link ("Continue on another device",
`docs/coder-identity.md` §4): made the first time, the same token after
that. The client shows it as `/code/<deployment>?continue=<token>`. It has
no expiry of its own: it works as long as the session can be opened.
Continue links are a crowd's: expert coders sign in on the other device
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

### Settings (outside deployments)

`GET /api/coder/settings` → `UserSettingsSchema`; `PUT` replaces them (the
same body, 400 for anything unknown). The logged-in person's own settings
(the login cookie; 401 without): the theme, answering with keys, the
shortcut style and the shortcut badges, so they follow them to every
device. The coding screen reads them when it opens and saves each change
there too (`CoderSettingsProvider`); without a login they stay in the
browser.
