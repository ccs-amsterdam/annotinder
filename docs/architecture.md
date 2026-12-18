# Server architecture

One server, `packages/server`, on Postgres: `pg` against a Postgres server in
production, PGlite (Postgres in WebAssembly, in process) in development and
tests. How server and client combine into products: `compositions.md`.

## 1. Why a server with logic

Two things can't live in the client:

- **Distributing units over coders** ("3 coders per unit, stop once 2
  agree, at most 100 units per coder") needs a live, shared queue.
- **Validating answers**: the client can't be trusted.

So the server runs the study: distribution, validation, sessions. Other
systems (AmCAT, R, Python) don't run a server of their own; they use the
researcher API to push units and designs and to download answers.

## 2. Roles

```
      researcher, R, Python, AmCAT                   coder
                │ researcher API                       │ coder API
                ▼ /study/...                           ▼ /d/<deploymentId>/...
 ┌─────────────────────────────────────────────────────────────────────┐
 │ server (packages/server)                                            │
 │  researcher API: studies, designs, units, sets, links,              │
 │    deployment, progress, results                                    │
 │  runtime (per deployment): distribution, leases, validation;        │
 │    state in the database, only the deployment spec in memory        │
 │  database: the source of truth                                      │
 └─────────────────────────────────────────────────────────────────────┘
```

The APIs ([docs/api/](api/README.md)), all under `/api`:

- **Researcher API** (`researcherEndpoints`, [spec](api/researcher.md)):
  `/study/...`, `/me`, `/auth/...`. Used by the researcher UI (session cookie)
  and by scripts and other systems (API keys). Login: `coder-identity.md` §7.
- **Coder API** (`coderEndpoints`, [spec](api/coder.md)):
  `/d/<deploymentId>/...`, used by the coding screen. The deployment id is the
  study's public id (`studies.public_id`: random, so coder links don't show
  how many studies there are), or `<publicId>.preview` for a preview. No CORS: the session is an
  httpOnly cookie on the client's origin.
- **Admin API** ([spec](api/admin.md)): `/admin/...`, server settings and accounts.
- **MCP endpoint** ([spec](api/mcp.md)): `/mcp`, with OAuth at `/oauth/...`,
  for AI assistants. Its tools call the researcher API inside the server
  with the assistant's MCP key (`via: "mcp"`).

**Keys in a study.** A key's scopes in a study are its own within the
study's limit for its kind (`scopesInStudy` in `researcher/auth.ts`): for
an API key the study's `key_scopes`, for an MCP key the study's **AI
policy**. The policy is stored as it is set, `studies.ai_level` (`none`,
`design`, `deploy`) and `studies.ai_data` (`results`, `units`), and
`aiScopesOf` (contracts `aiPolicy.ts`) is the one place it becomes scopes
(never `coders:details`). With `ai_level` `none` an MCP key doesn't see
the study. Who allowed deploying and each kind of data, with the statement
they confirmed, is in `study_ai_consents` (`security.md` "Keys").

**Sensitive actions in a study** need what the study asks
(`studies.step_up`, `studies.second_factor`; contracts `StudySecurity`):
`requireStudySensitive` and `checkStudySensitive` in `researcher/auth.ts`
read it, `checkSensitive` checks it (`security.md` "A study's security").

**The runtime** (`src/runtime/`) runs a deployed study. It resolves coder
sessions, decides which units a coder gets next (following how the coder
gets units and the unit loops), validates answers and writes them. It reads
and writes through a `Store` (`store.ts`): `DbStore` (`dbStore.ts`) for the
database, `PreviewStore` (`preview.ts`) for previews. `DeploymentRuntime`
(`runtime.ts`) is the facade; what it does is in a module each (§10).

**The client**: the researcher UI (`ResearcherApi`) calls the researcher
API; the coding screen (`HttpCoderApi`, `StudyManager`) the coder API. Client
and server share an origin; in development Vite proxies `/api`.

## 3. Invariants

1. **Stored before acknowledged.** An answer is in the database before the
   coder is told it was saved. No buffering.
2. **The database holds the state.** Per request the runtime reads what it
   needs: the coder session (one indexed query by device key), answers,
   units and unit versions shown, finished codings (`unit_codings`), leases
   (`unit_leases`). In memory it keeps only the deployment
   spec, re-read when the deployment's stamp changes (version, annotation
   epoch, `revision`, suspension; one small query per request). So any number
   of server processes can serve one study (§11 has what is left).

   **Loaded runtimes are bounded** (`Deployments`, `runtime/registry.ts`). A
   coder request loads a study's runtime only if it belongs there
   (`Deployments.admit`): it shows a link of the study, a device with a
   session in it, a continue link of it, or a login whose email has a
   session in it, each one indexed lookup. Anything else gets one 404
   (`api/coder.md`) and loads nothing, so trying ids doesn't fill the
   server's memory. A process keeps at most 200 runtimes
   (`maxDeployments`; studies and previews): past that the one used longest
   ago is dropped, as is any unused for 6 hours (`deploymentIdleMs`).
   Dropping loses nothing: the next request that belongs loads it again
   from the database.
3. **Decisions that count other coders run under a lock.** Picking divided
   units (and leasing them) and drawing a `balanced` value run in one
   transaction holding a database lock: one per study for divided units
   (`queue`), one per variable for a draw (`Store.locked`, `pg_advisory_xact_lock`), so two coders never get the
   same slot. Starting a session does too: a lock per device key (of two
   first requests of one device at once, the second finds the session the
   first made), per participant id (a coder with one is made once), per
   coder (the count for the most sessions of a coder, `coder-identity.md`
   §4). The locks are in one
   file, `db/locks.ts`: `advisoryLock` (a database lock on a text key, until
   the transaction ends), `lockUnits` (a study's unit writes and deploys
   against answer writes), `inTurn` (a line per key within one process, so
   requests waiting for a database lock don't hold the connection pool) and
   the lock under which a starting server applies the migrations.
4. **Finished codings are derived and kept in step.** A unit is finished in
   a loop when the coder answered every question of it (§8.2).
   `unit_codings` has a row per finished (loop, unit, coder session),
   written with the answers.
   When what finishes a loop changes (a redeploy with other loop positions or
   questions: `codingsSignature`) or answers are reset (`annotationEpoch`),
   they are derived from the answers again, once (`deployments.codings_basis`;
   the first process to get the lock does it). They are written 5,000 rows
   per insert, in a transaction without the database's time limits (a
   statement or an idle transaction otherwise ends after 60 seconds): in a
   large study this is long by nature.

Previews are the exception: coders and answers live in one process's memory
(`preview.ts`).

## 4. Trust and hosting

The server sees units and answers in plaintext, like any web application.
Where it runs is the researcher's choice: a server someone else runs, or
their own institution's for sensitive data. Who runs a server and where it
is hosted is for that server to state, on its own information page (release
plan, P-A3), not for these docs. Encrypting answers in the browser
is a possible later hardening (`plans/encryption.md`).

## 5. Lifecycle

**Deploy.** `PUT /study/:studyId/deployment` with
`{ designVersionId, units, distribution, active }` deploys a design version, with the draft
units and sets (new unit versions, §8.4) or the deployed ones, and the
draft Coders setup (the distribution, §6.3, the most coders, the
participant id and self sign-up, §6.1) or, with `distribution: false`,
the deployed one (the first deploy takes all the drafts). The server bumps the deployment `version` when
any of these changed and freezes the design version. Other changes runtimes must see (study settings, resets) bump
`deployments.revision`. Coders' browsers send the version their codebook
belongs to; an older one gets 409 `design_changed` and the client reloads
the session (`api/coder.md`).

**Links** are made by deploying: one per study (§7). The link opens the
client with the deployment id and the link's secret.

**A coder session:**

1. **First request.** The runtime finds the session by device key (a hash of
   the device cookie's id, the deployment and the link's participant id:
   `coder-identity.md` §4) or creates it from the link secret, storing its
   coder and `$session` values (URL parameters, `source`, the coder's id;
   §6.1, §7; `runtime/sessionValues.ts`).
2. **`GET /session`** returns the coder codebook (the coders' view of the
   design), per-loop progress and the coder's variables (so client-side
   conditions can use drawn values).
3. **`GET /loop/:loop/next?count=k`** works out the coder's units from their
   session values (§6), giving the coder their groups in a crowd's group sets at their first unit block,
   and marks the loop as reached (`coder_sessions.assignments`, for
   progress). It picks the next k units (unfinished first); divided units it
   draws from their queue and leases (§6.3); it records the versions shown (`unit_serves`). The client
   asks for 5 and again before it runs out.
4. **`POST /variables/unit`** checks the unit was assigned to this coder,
   validates the answers and writes them, with the codings they finish. The
   client posts in the background, one at a time, in order
   (`StudyManager.save`); the coder goes on at once.

**Preview.** `POST /study/:studyId/deployment/preview` returns deployment id
`<publicId>.preview` and a token signed with `ANNOTINDER_SECRET` (random per
process if unset, so previews end at a restart). The runtime runs the latest
design version (checked on every request, so edits show at once) with the
draft units, sets and distribution, but keeps coders and answers in memory: a preview stores nothing.

**Status.** `GET /study/:studyId/deployment/status`: units complete, started
and leased; codings and coders (`runtime/status.ts`). One row per loop and
set, and one per queue of divided units, under the first loop where a coder
draws from it; the units coders drew in earlier loops are one row per loop
("drawn in earlier loops"). Coders with the same share have the same units,
so a share's units are counted once, however many coders have it; a unit in
several shares is listed in the first row of its loop that has it.

## 6. Distribution: the design describes the process

**Principle: the design names parameters but never binds them.** A design is
meant to be shared and reproduced, so it says *how* units are distributed,
never which unit ids or which people.

| Layer | Contains | Reproducible? |
| --- | --- | --- |
| Design | a list of blocks: coder blocks (survey questions, Random groups, branches: items only some coders get, with a condition, optionally a label and else items; end items in a branch; a block optionally has a label and a condition) and unit loops (optionally a condition; a part, placements of test units, checks, order; stop items), the session (URL parameters, the normal end, display). Refers to role columns' values (a part) by name, to coders only via `$session` values and their groups (`$coder.groups`) | yes |
| Distribution | which units the coders get: all units, units that still need coders (with its numbers) or a set per coder (`coder_set`), one way for the whole study (§6.3). A study setting (the Coders page), next to the design | yes |
| Who codes | a team, who sign in, or a crowd, by the link (§6.1). Fixed when the study is made | yes |
| Role columns | the units' `coder_set`, `part_set` and `test_set`: per value, its units in order | data |
| Group sets | a crowd's set columns without a role, each with its groups of units (§6.1) | data |
| Links | made by the first deploy (one per study), with their secrets and uses | no (server only) |

**Role columns** (contracts `sets.ts`). Three set columns have a fixed name
and meaning. A set column is not unit data: it is uploaded as set cells
(JSON objects), made from a field (which then leaves the data) or on the
Units page (§6.4):

| Column | Values | Used by |
| --- | --- | --- |
| `coder_set` | the study's coders who sign in, by their random id (stored), or as people write them in a column the set is made from: an email address or an id (`["anna@uni.nl","bob@uni.nl"]`: several; `coder-identity.md` §2) | coders with a set of their own: who codes the unit |
| `part_set` | parts of the study, e.g. `pre`, `post` (several per unit) | a loop shows one part |
| `test_set` | one of `overlap`, `practice`, `check`, or empty (a coding unit) | where loops place test units, and their checks |

Right answers of practice and check units are in unit columns the loop
names, one per checked question (§6.2).

One idea, *who is this session for*, decides a session's units: how its
coder gets units (all units, units that still need coders, or their
set in `coder_set`; §6.3), narrowed to the units of the coder's groups
(a crowd's group sets, below). Loops only select (a part) and place
test units within those. "My three coders, each their own units, with
some overlap" is then one setting and two columns (`coder_set`, and
`test_set` with a few `overlap` units).

### 6.1 A session's units

Decided per session, for the whole study (contracts `studyKind.ts`,
`distribution.ts`; `shareOf` in the runtime).

**Who the coders are is fixed when the study is made**, `kind` (contracts
`studyKind.ts`): a **team** or a **crowd**. The researcher chooses it in
the new-study dialog (`POST /study`, `kind`, required); `PUT /study/:id`
refuses it (400). To change it, the researcher copies the study
(`POST /study/:id/copy`, below). `GET /study/:id` gives it (`kind`), and
the studies list shows it. The design itself says nothing about who codes.

```yaml
kind: team
maxCoders: 50                                                      # optional: the most coders who sign in
```

```yaml
kind: crowd
participantParam: { param: PROLIFIC_PID, pattern: "[0-9a-f]{24}" }   # optional: individual links with a participant id
maxCoders: 200                                                     # optional: the most coders the study takes
groupBalance: each                                                 # each | combinations: how coders are balanced over group sets
contactUserId: 12                                                  # the contact person, a user with a role in the study
showContact: true                                                  # a crowd's coders see the contact person
```

A client sends them with `PUT /study/:id`. The most coders, the
participant id and a team's self sign-up (`studies.max_coders`,
`participant_param`, `self_sign_up`) are the Coders setup with the
distribution (§6.3): drafts, which deploying copies to the deployment
(`deployments.max_coders`, `participant_param`, `self_sign_up`;
`DeploymentResponse.setup`). Coders, links, the recruiter page and the
runtime read the deployed ones (`shared/studies.ts` `codersInEffect`);
the design editor and its validation the drafts; before the first deploy
the draft most coders caps the coders the researchers add. The others
apply when saved (`studies.group_balance`, `studies.contact_user_id`,
`studies.show_contact`). The researcher UI has
the Coders setup (who can join, the most coders, how coders take part,
how units are assigned) and the balance on the Coders page, and the
contact person in Settings (**Access**).
`participantParam` is a crowd's only (400 for a team). The contact person's
name and address are shown to coders where they may need them: on a
team's join screen, when their link was used on another device
(`coder_has_session`, its `details.contact`), and when the study is
closed to them (`GET /session`'s `contact`); to a crowd only with
`showContact` (`coder-identity.md` §2).

**Copying a study** (`POST /study/:id/copy`, `shared/studyCopy.ts`; the
row menu in the studies list, **Copy…**): a new study with a name and a
kind, and its latest design, its draft units with their columns with a
role but `coder_set`, or both. Coders, answers, settings and coder sets
stay with the original; the copy starts with its kind's distribution and
isn't deployed. It needs reading the design or the units, as copied.

Design validation takes the participant id as context
(`validateDesignItems(items, participantParam)`): a design referring to
`$session.participant_id` gets a warning when the link carries none. A
design of format 2 had `session.invite`; upgrading or importing it hands
that to the study (contracts `design/upgrade.ts`, `formatSettings`: a
kind, a participant id, the most coders); importing a design file without
one asks the researcher for the kind.

**How a coder came in** is fixed when the coder is made
(`coders.joined_by`: `invited`, `participant_id` or `public`;
`coder-identity.md` §2): a team's coders are `invited` and sign in, a
crowd's continue on their device or with their continue link.

**A team's coders sign in.** The researchers add them by email address
(`joined_by: invited`; `coder-identity.md` §2); nobody signs up. Coders
get in on the study's link and sign in (401 `auth_required` without a
login): the coder is the one whose email address (`coders.email`) the
login has, and their id is the session's coder. Any other login gets 403
`email_not_allowed`. **Sign in with another account** on the start screen
moves the device to the new login's session, so coders can share a
device. Coders who sign in have no continue link (403
`continue_not_allowed`): they sign in on the other device. `maxCoders`
caps the coders the researchers add (403 `limit_reached`).

**A crowd's coders come by the link** (also for surveys and survey
experiments): one link for everyone, without signing in.

- `participantParam`: individual links, each with a participant id in a
  URL parameter (`participant_id` by default), required (400
  `url_param_missing` / `url_param_invalid`): a link without it doesn't
  work. It finds the coder with that participant id
  (ignoring case); a new one becomes a coder of the study
  (`joined_by: participant_id`, with a random id). Without
  `participantParam` the link is a single link for anyone: every session
  gets a new coder (`joined_by: public`).
- `maxCoders`: the study takes at most this many coders; past it the link
  says the study is full (403 `study_full`; counted under the study's
  lock, `shared/limits.ts` `checkNewCoders`).
- Someone who is signed in takes part anonymously, and is told so first
  (409 `anonymous_start`; `coder-identity.md` §5).
- A deploy warns when a return link uses `$session.participant_id` and the
  link carries none (`participant_id_unset`).

**Who the coder is** (`$session.coder`): the coder's random id
(`coder-identity.md` §2); every session is of one of
the study's coders (`coders`). `$session.coder_name`,
`$session.participant_id`, `$session.email` and `$session.pseudo_id` say
more, for the coder's own session (read from the coder). A new
device for a coder who already has a session is asked first (409
`coder_has_session`, `coder-identity.md` §4).

**Without a unit loop** the unit settings are kept but unused (validation
warns); who the coders are still applies, e.g. a survey of a team.

**A crowd's group sets** (contracts `groups.ts`; server `runtime/groups.ts`)
divide the units into groups, to analyse or control for the units a coder
gets. A group set is a set column of the units without a role (any field
name): each set is a group, a unit can be in several groups, and a unit in
none is for every group. The researcher makes them from a column of the
units (§6.4) or divides the units (§6.4, "Dividing units"). Only a crowd has group sets (`PUT` of a team's 400; a
deploy error `groups_in_team`).

- A coder gets a group in each group set at their first unit block, so
  coders screened out before it never take a place. It is kept as the
  session's value `groups.<set>` (contracts `groupValueName`), fixed once
  given; the coder's other sessions get the same groups.
- Balanced by places, under the study's lock on groups: the group with
  the fewest places taken, ties at random. A place counts while the coder
  is active or finished; their time to finish running out frees it.
  `groupBalance` balances each group set on its own (`each`, the default)
  or the combinations of groups (`combinations`).
- The design reads a coder's group as `$coder.groups.<set>` (`.value`,
  `.label`, `.is(...)`, `.isAny(...)`); a design that reads a group set the
  deployed units don't have is a deploy error (`groups_unknown`).
- `GET /study/:id/coders` gives each coder's groups (`groups`), and
  `POST /loop/:loop/next` gives the coder theirs once given (`groups`).

**Random groups** (`type: "experiment"`, §7) assign a group when reached,
a design variable that never selects units.

A session's units are those its coder's way of getting units gives it
(§6.3), narrowed to the units of the coder's group in every group set
where the unit has a value. Test units are everyone's, not selected by
`coder_set` or a group set.

### 6.2 Unit loops

Defined in `contracts/src/design/unitLoop.ts`. A loop has one optional
`units` object (absent: all the session's units, once, test units where
they go by default: practice units before, overlap and check units spread;
`DEFAULT_PLACEMENT`)
and works within the session's units:

```yaml
type: unit_loop
label: News items        # optional: shown in the editor, progress and exports
order: random            # sequential (default, the set's order) | random per coder
units:
  part: post                                   # only the units with this value in part_set
  coding: true                                 # the coding units (default); false: only test units
  overlap: spread                              # ignore | before | after | spread
  practice: before
  check: spread
  practiceAnswers:
    questions: [{ question: sentiment, answer: sentiment_answer, message: "$unit.sentiment_why" }]
    retry: true
  checkAnswers:
    questions: [{ question: sentiment, answer: sentiment_answer }]
    health: { start: 5, wrong: -1, message: "Thank you." }
```

- **`part`**: only the units with this value in `part_set`, e.g. a pre and
  a post loop. One part per loop; without one, all parts. A test unit with
  a part is only in that part's loops; without one, in every loop.
- **`coding: false`**: only the test units (e.g. a practice round).
- Which units a coder codes, each once, is the distribution's (§6.3): a
  loop has no setting for it. `effectiveLoopUnits(loop, openEnded)` resolves the loop's
  settings (`openEnded`: divided units without `unitsPerCoder.max`).

**Order.** A set is ordered when its units have positions (`a#1`; all
or none, as `putSetGroup` writes them). The coder's units come in the
order of the first ordered set of: the loop's part, their groups (by
group set name), their coder set (own units); else the units' order. The
runtime's sets carry `ordered`. `order: random` shuffles them per coder
(the same order on every reload). With divided units the queue's order
applies instead (§6.3).

**Test units.** The units' `test_set` (`overlap`, `practice`, `check`; one
per unit) are placed among the coder's coding units: `ignore`, `before`,
`after`, or `spread` (by default practice units `before`, overlap and check
units `spread`). Overlap units are coded by every coder (to
compare coders); practice units give feedback; check units are checked
silently. Spreading needs the number of units a coder gets; with divided
units without `unitsPerCoder.max` it becomes a rate: about one in ten,
seeded per coder, never more than twenty apart (`DEFAULT_RATE`). Positions
(`{"practice": 2}` in the column the test set is made from) give practice units an order. `$unit.test_set` is a unit's
test set (null for a coding unit), e.g. for a note on practice units in the
layout: sent when the design uses it, and always with practice units.

- **Right-answer columns.** Each checked question names the unit column
  with its right answers (`answer`), of any name; practice and check
  questions may name the same column. Cells (contracts `answerKey.ts`):
  `positive` (exactly), `a;b` (together), `positive|neutral` (any of),
  `3..5` (a range). Check answers stay on the server; practice answers
  come with practice units. Deploying warns when the design also shows a
  right-answer column (`answers_shown`): it then comes with every unit.
- **Practice** (`practiceAnswers`) is checked in the browser per question. A
  wrong answer shows the question's `message` (a template, e.g.
  `$unit.sentiment_why`), else the loop's `message`, else the expected
  answer; the coder retries until right (`retry`, default) or goes on.
  Tries are stored with the answer's timing.
- **Check** (`checkAnswers`) is checked on the server; coders see nothing. With
  `health`, a score starts at `start` and changes by `wrong` and `right`
  (never above `start`); at 0 the session ends, screened out, with the
  health's own end: `message`, and `redirectUrl` or `redirectSetting`, as
  an end item has them.
- **The kind served.** `unit_serves.kind` keeps the kind a unit had when
  the coder got it (`practice`, `check`, `overlap`, `none`), in the
  exports as `unit_kind`.

**Nothing to route.** A coder's units follow from their session values,
recomputed per request; nothing about them is stored except which loops a
coder reached (`assignments`, by loop key, `{ "<loop>": { "at": <ms> } }`,
with divided units also `drawn` and `units`, §6.3).
A coder keeps units they coded in a loop even if their values, the loop's
settings or the distribution change.

**One `units` per loop.** Groups that need other units differ in session
values, not per-group loop settings (those would duplicate a loop's
questions under the same names). Per-group settings belong with value
branches (`plans/question-loops.md` §5).

**A loop has an id, not a name.** Every `unit_loop` has an `id` (`loop_1`,
`loop_2`, ...): the loop's key (`unitLoops`) in `/loop/:loop/...`, progress,
queues, leases, results and exports, in every version of the design. A new
loop gets the next number never used in the design (`nextLoopId`), so the
number says nothing about the loop's place, and a deleted loop's id is not
given to another loop. Whoever creates the loop gives it the id (the editor
does; a script must too): a loop without one is a validation error, the
server never fills it in. The id is never changed; the optional `label` is
for people. Deploying a design without a loop that coders reached
gives a warning. Answers and "finished" are keyed by the loop's questions
(§8.2).

### 6.3 The distribution: which units a coder gets

A study setting next to the design (contracts `distribution.ts`), the same
for every loop and every coder. The draft is `studies.distribution`,
chosen on the Coders page (a team: **How are units assigned to coders?**;
a crowd: **How are units divided?**;
`GET`/`PUT /study/:studyId/distribution`, MCP `set_distribution`);
deploying copies it to `deployments.distribution`, with the rest of the
Coders setup (§6.1), and makes a new deployment version when any of it
changed (`changes.distribution`). Unsaved, it
is the kind's default (`defaultDistribution`): a team's coders get the
units assigned to them, a crowd's all units. It can change while the
study runs; the change counts for every coder once deployed.

**Each kind has two ways** (contracts `STUDY_KIND_MODES`): a team **I
assign them** (`own`) or **Automatically divide units** (`divided`); a
crowd **Everyone codes all units** (`all`) or **Automatically divide
units** (`divided`). A way of the other kind is refused (`PUT` 400,
`distributionProblem`; a deploy error `distribution_invalid`, fixed on the
Coders page).

```yaml
mode: divided                                # all | own | divided
divide:
  codersPerUnit: { min: 2, max: 5 }
  unitsPerCoder: { max: 100 }
  batchSize: 20                                # left out: one batch of all units
  leaseSeconds: 900                            # the default
```

- **`all`**: the coder gets every unit.
- **`own`**: the coder gets the units of their set in `coder_set`. A coder
  without a set can't start (403 `email_not_allowed`), and the coder home
  doesn't list the study for them (`shared/coderStudies.ts`
  `unopenedStudies`). A survey (a design without unit blocks) needs no
  sets.
- **`divided`** (in the researcher UI: **Automatically divide units**):
  units are drawn while coders code, from queues that count every coding
  of a unit, whoever made it (below).

**A crowd's groups narrow every mode** (§6.1): a coder gets the units of
their group in every group set where the unit has a value (on the Coders
page: **Everyone codes all units in their group**, **Automatically divide
units within their group**).

**Divided units** (`runtime/shares.ts`, `picking.ts`, `distribution.ts`):

- **Queues.** One per part group and groups: each value of `part_set`
  and the units without a part (one group, all units, without a
  `part_set`), for each combination of groups of a crowd's group sets.
  Its key names it: `all | divided`, `all | part pre | divided`,
  `all | no part | divided`, `arm=a | divided` (group `a` of group set
  `arm`).
- **Drawn in one loop, reused later.** A coder draws a part's units in the
  first loop they reach that goes through that part (a loop with that
  part, or without a part) with coding units (a loop with only test units
  draws nothing); that loop's assignment lists the part groups drawn there
  (`drawn`). A loop the coder entered before the units were divided counts
  as drawing the groups it is the first loop through. A later loop through the same part gives the coder
  the units they finished in the drawing loop, in that order, fixed when
  they reach it (`assignment.units`, `drawnUnits`): e.g. a second round of
  questions on the same units. Of those, a loop shows the ones of the
  coder's current share.
- **Counting.** A queue's codings are those of every loop through its
  part, by sessions with its groups, once per session (`queueCodings`).
- A unit **has its coders** once `codersPerUnit.min` coders finished it
  (default 1). It is **full** once `codersPerUnit.max` coders finished it,
  or it has its coders and there is no `max`. A stopped unit (below) has
  its coders and is full.
- `unitsPerCoder.max` caps a coder's units per queue (test units aside);
  below `unitsPerCoder.min` a coder also gets units past
  `codersPerUnit.max` (never stopped units).
- **The order** (`queueBest`): a queue holds its units in one random
  order (`randomOrder`, seeded by the study id: stable across restarts,
  added units fall in without moving the others). The **batch** is the
  first `batchSize` units in that order that need coders (below
  `codersPerUnit.min`, leases counted; without
  `batchSize`, all of them). Among the units a coder may still take: (1)
  a unit in the batch, the least coded first; (2) none there: the first
  unit past the batch that needs coders; (3) no unit needs coders: any
  unit below `codersPerUnit.max` (finished and leased), the least coded
  first. A unit has its coders when finished codings and leases reach
  `min`, so a unit whose lease runs out needs coders again and is back in
  the batch. Without `max` there is no step 3.
- **Past that**, a coder gets any unit that isn't **full**, past others'
  leases (at most one coder past `max`), least coded first; so a coder
  gets nothing only when every unit is full or taken (`Reach` in
  `runtime/distribution.ts`).
- **Leases** (`unit_leases`) last `leaseSeconds` (default 900); a lease's
  `set` is the queue's key, its `loop` the loop the coder asked in. Asking
  "next" while holding leases returns the same units, so a reload is safe.
- A fixed set (`own`) keeps the coder's order (§6.2).
- **One lock.** Divided units are picked under one lock per study
  (`queue`, §3), in turns that serve every request waiting.

**Stop items** (contracts `design/stop.ts`, server `runtime/stops.ts`). A
`stop` item, directly in a unit loop, stops a unit when its rules
(`when`) all hold over the coders' current answers to the questions above
it: `{ question, agree: n }` (n coders gave the same answer; one
categorical answer) or `{ question, value, coders: n }` (n coders answered
that option). Its `reason` goes with the unit into the results. Scope:
`for` (for whom) `group` (default: the answers of the coders in the same
groups of a crowd's group sets, for that group only; without group sets
the same as everyone, `stopFor`), `everyone` (every coder's answers) or
`me` (the coder's own answers: every rule `coders: 1`, no `blocks`);
`blocks` `all` (default: every loop) or `this` (the item's loop). The
item is its own condition, not a branch: a branch's condition is the
coder's own values, checked in the browser; a stop rule counts other
coders' answers, so the server checks it at a save point.

- **Never stored.** Whether a unit is stopped is worked out from the
  live answers to the stop questions whenever it is needed: picking, a
  save point, the status, the session's open units, the results export
  (`stops.jsonl`). A changed answer brings a unit back at once.
- **Picking.** A stopped unit goes to no coder who has no answers to it
  (`UnitPool.closed`), in every pool of the coder's own units: queues
  and fixed units alike. Coders who have it keep it. Test units ignore
  stops (`CoderUnitResponse.ignoresStops` where the design has any).
- **For me.** A stop for me holding for the coder's own answers skips
  the unit for that coder in every loop after the item's
  (`UnitStops.skippedFor`), answered or not; nobody else's units change,
  and the results export doesn't list it.
- **A save point.** When the coder reaches a stop item whose rules count
  other coders' answers, the client posts the answers above it with
  `stop` (the item's number among the loop's stop items,
  `POST /variables/unit`); the server saves them, checks the rules and
  answers `stop: true` when they hold: the coder skips the rest, saved
  as skipped. A rule that only counts the coder's own answer (every
  rule `coders: 1`) is checked in the browser.
- **Returned units.** A session's open units (fixed units, `openUnits`)
  leave out stopped units the coder has no answers to; at the end the
  client loads the session again, so a unit that came back shows as one
  left to code.
- **Status.** A queue counts stopped units as complete and full, and
  apart (`stoppedUnits`).

### 6.4 Set columns are stored lists

Sets are stored lists, not recipes, so adding units never changes an
existing distribution. A set column (a role column or a crowd's group
set) is stored as a set group (`unit_sets`, `unit_set_members`, draft and
`live`), apart from the units' data: no unit field, and the design never
reads it as one. Changing sets makes no new unit version. A set column is
written whole (`PUT /study/:studyId/sets/:group`, `group` one of
`coder_set`, `part_set`, `test_set`, or a crowd's group set by its name),
or per unit:

- **Uploaded** with the units (`UnitCreate.sets`, server
  `shared/uploadSets.ts`): each unit's **set cell**, a JSON object of set
  names and the unit's position in each or null (`{"pre": 1}`,
  `{"overlap": null}`, `{}`: in none; contracts `SetCellSchema`), replaces
  the unit's sets in that column; the column's other units keep theirs.
  Positions are stored as given, so an upload in batches keeps one order.
  A team can upload its role columns, a crowd `part_set`, `test_set` and
  the group sets it has (400 `unknown_set_column` otherwise); `coder_set`
  only while the researchers assign the units (409 `not_assigning`). No
  unit field holds a JSON object, so a CSV column of them is a set column
  (the client's upload types it `set`). The data download's `units.csv`
  has the deployed set columns as set cells: uploaded again, they make
  the same sets.
- **Made from a unit field** (`POST /study/:studyId/sets/:group/from-column`,
  `setsFromColumn`): each value names the unit's sets, `x`, `["x","y"]`,
  or `{"x": 3}` (with a position); `test_set` one of `overlap`,
  `practice`, `check`. The field then leaves the units' data and the unit
  fields: it is a set column only. Refused while the deployed or latest
  design uses the field (409 `column_in_use`). A version holds only the
  fields the deployed design uses (§8.4), so removing an unused field
  makes no unit version.

`coder_set` names coders of the study who sign in only: a coder set naming
anyone else is refused, listing them (400 `unknown_coders`,
`checkCoderSet`); the Units page offers to add them.

A team with **I assign them** (mode `own`) makes `coder_set` on the
Coders page: per coder, a number of units to add or take away, or units
distributed over selected coders. `POST /study/:id/coders/assign`
applies a batch of such changes at once, or none (server
`shared/coderAssignment.ts`, with contracts `assignUnits.ts`
`Assignment`): additions take the units with the fewest coders first,
never more than the coders per unit (`own.codersPerUnit`, default 1);
removals take only units the coder hasn't coded. Test units are not
touched: they are for all coders, not the coders per unit. A test unit
that becomes a normal unit keeps its coders: each coder who coded it gets
it in their `coder_set`, also past the coders per unit
(`changeTestUnits`, on every change to `test_set`). Saving writes the draft; deploying applies it. Switching a team
between `own` and `divided` rewrites the draft `coder_set` to the units
each coder coded. **Import assignments**
(`POST /study/:id/coders/assignments`, server `shared/importAssignments.ts`)
replaces the draft `coder_set` from rows of unit id, coder email address
and optional order.

**Dividing units** (`POST /study/:studyId/sets/:group/divide`, server
`shared/divideUnits.ts`, contracts `divideUnits.ts`): units (all, by id,
or those a filter finds: contracts `unitFilter.ts`, done in SQL by
`shared/unitFilter.ts`) are divided over a column's sets: the parts, a
crowd's groups (test units aside), or the coders of `coder_set` (through
`Assignment.distribute`, mode `own` only, never past the coders per
unit). Order-by columns give the units their order, and the sets become
ordered; without, the units are shuffled. Stratify-by columns spread the
units of each combination of values evenly over the sets. The units
divided leave the column's other sets; the rest of the column stays.

**Deploy checks** (server `shared/deployChecks.ts`, `assignmentChecks`):

Deploy issues (contracts `deployIssues.ts`): data with a code, coders by
their coder id and units by database id, never names or unit data.

- errors: a set per coder without `coder_set` values
  (`no_coder_set`); a distribution
  that doesn't fit (`distribution_invalid`, §6.3); a design that reads
  coders' groups in group sets the units don't have (`groups_unknown`);
  group sets, or a design that reads coders' groups, in a team
  (`groups_in_team`);
- warnings: a team's coders who aren't linked to a login, with units or
  not (`coders_without_account`, contracts `coderSetChecks`: they can code
  once they've used their claim link); a return link that uses
  `$session.participant_id` while the link carries none
  (`participant_id_unset`); a
  loop's part `part_set` doesn't have; a part no loop shows (when every loop
  has a part); units no coder gets (not test units, and without a coder
  with own units, or a part a loop shows); loops that check practice or check
  units without such units, or without right answers (or with answers that
  can never be right).

## 7. Coder variables, URL parameters and links

**Experiments** (`type: "experiment"`, variable type `experiment`) give each
coder one of their conditions: assigned on the server, never asked, never
changed. The condition is assigned when the coder *reaches* the experiment:
the client saves the answers so far, calls `POST /experiment/:name` and
goes on with the condition. Coders screened out before one don't count.

- `draw: "random"`: a weighted draw from `options`.
- `draw: "balanced"`: the condition fewest coders have so far (ties at random),
  under a lock per variable (§3). With `stratify` (earlier coder-level
  questions, URL parameters, built-in `session.<name>` values) balanced
  within groups.
- `param` (optional): a URL parameter of the Study entry (by name, i.e.
  `$var.<param>`), which must list `values`: they are the conditions
  (with `options`, the same values). A link that carries it sets the
  condition, and nothing is drawn; a value that isn't a condition is
  refused. A coder without a value is drawn: a link without the
  parameter, a coder the researchers added, a coder who started before the
  parameter existed.
- How each condition was assigned is kept per session
  (`coder_sessions.condition_sources`: `link` or `drawn`), and is in the
  results (`<experiment>.assigned`).
- Random groups never select units: a crowd's group sets do (§6.1).
- **Per unit.** An experiment directly in a unit loop (only `draw:
  "random"`, no `param`) gives each unit a coder gets a condition: drawn
  when the server hands out the unit (`drawUnitConditions`, in `next` and
  the unit of a loop), stored as an answer on the unit (`assigned`), sent
  in the unit's `variables`. It is not a question of the loop (not needed
  to finish it); the whole loop reads it as `$var.<name>`.

The client can't overwrite assigned values.

**Frozen answers.** A coder-level answer a loop depends on (its layout,
questions or conditions refer to it: contracts `loopDependencies`) is
frozen once the coder coded a unit in that loop
(`annotation_values.frozen`); the coding screen shows it read-only.

**The session.** The design's `session` (the Study entry, edited above the
item tree) holds the URL parameters, the normal end, the public title and
the display settings. Who the coders are is the study's (§6.1).

```yaml
session:
  urlParams:
    - { name: study, param: STUDY_ID, pattern: "[0-9a-f]{24}" }
    - { name: wave, values: [{ value: "1" }, { value: "2" }], default: "1" }
  end: { message: "Thank you!", redirectSetting: panel_return }
```

- **`end`**: what coders see after the whole design, and where they are sent
  (`redirectUrl`, or `redirectSetting`: a deployment setting). Coders get it
  as an end item `_end` after the last item (`toCoderItems`; the name is
  reserved). End items in the design are for ending early.
- **URL parameters** (`urlParams`) are a crowd's (a team's study has no
  URL parameters: a validation error), added to a link by whoever shares it:
  URL key `param` (default the name), required unless they have a `default`,
  any value, a `pattern` or a list of `values`. A pattern is a regular
  expression the value must match in full (`[0-9a-f]{24}`), matched with RE2
  (`re2js`; contracts `design/urlPattern.ts`), in time linear in the value
  whatever the pattern: the value comes from anyone's link, before any
  login, so a backtracking pattern can't stall the server. RE2 has no
  backreferences (`\1`) and no lookahead (`(?=...)`): a design with such a
  pattern doesn't pass validation ("This pattern is not supported"). A value
  is at most 256 characters. Missing: 400
  `url_param_missing`; not fitting: 400 `url_param_invalid`.

A URL parameter is a design variable, `$var.<name>` (`.value`, and with
`values` `.label`), in one namespace with the questions and Random
groups (a name used twice is an error); its value is stored on the
session when it starts (the coder codebook's `urlParams`, contracts
`urlParamAnswers`). A URL parameter marked a coder detail (`coderDetail: {
personalData }`) is checked the same way, but stored with the coder
(`coders.url_details`, `coder-identity.md` §2), never a design value
(validation refuses `$var.<name>` for it). `$session` holds only the
built-in values:
`$session.source` (an optional `?source=` on any link), `$session.coder`
(the coder's id), and who the coder is (`$session.coder_name`,
`$session.participant_id`, `$session.email`, `$session.pseudo_id`; read
from the coder, not stored with the session); `coder`, `coder_name`,
`participant_id`, `email`, `pseudo_id` and `source` are reserved names. Reserved as keys
in the URL are `source` and the link's own query names `link`, `continue`
and `login` (contracts `RESERVED_URL_KEYS`): a URL parameter can't have one
as its key (`param`, or its name without one), nor can `participantParam`. The
coding page keeps those three for itself and never sends them to the server
as URL parameters. Experimental conditions come from experiments, never
session values.

**Links** (on the server, never in the design): the first deploy makes the
study's link, an "Open link" (server `shared/links.ts` `ensureLinks`),
for a team (who sign in on it) and a crowd alike. A **retired** link takes no new
coders (403 `link_inactive`; started coders go on); a study whose links are
all retired gets a new one at its next deploy. A
revoked link stays revoked through a redeploy until reopened. A link has no settings of its own: the researcher can only
revoke, reopen or renew its secret.

**The recruiter page.** A crowd's study can have one (else 409
`no_link_join`) (`recruiter_pages`, a
secret made like a link's): a read-only page for whoever recruits its
participants, `GET /recruit/:publicId` with the secret in a header
(`recruit.ts`, `shared/recruiter.ts`). The study is found by its public id
and the secret compared in constant time; anything else is the same 404.
It gives the study's public title, its links and their URL parameters, the
endings' redirects and counts of the sessions, by outcome, of the coders
who came by the link,
never who the coders are or what they answered.

**Sign-in** follows from how a coder came in (§6.1).
Details: `coder-identity.md` §5.

## 8. Resuming, and design updates

### 8.1 Resuming a session

When a coder comes back (reload, another device, next day) the client continues
where they left off:

- **Questions outside loops** with an answer that fits the current design are
  skipped (still reachable by going back).
- **Unit loops.** `GET /session` returns per loop the finished unit ids in
  order and `totalUnits` (`null` when it depends on other coders). The client
  rebuilds the loop's history from them ("unit 31 of 100") and loads units
  only when the coder navigates to them (`GET /loop/:loop/units/:unitId`,
  which serves only units the coder has answers for or holds). New units come
  from `GET /loop/:loop/next`.
- **The unit at the frontier** opens at its first question without a valid
  answer (after a mid-unit reload, or a design update that added a question).

Finished units are tracked by id, not position: positions shift when
distribution is dynamic.

**Changing a finished unit.** A coder who goes back to a finished unit and
changes an answer (or a comment) has the unit saved again at once, not only
when its last question is answered again: coders often change one answer
and leave. A question the change now shows is saved as skipped until it is
answered.

### 8.2 What happens when the design changes

Answers are keyed by question name and always checked against the
**current** design (`validateAnswer`, shared via contracts):

| Change | Units already finished | Unit in progress, new units |
| --- | --- | --- |
| Question added | reopened: only the new question to answer (warning on deploy) | asked |
| Question removed | old answers kept, not shown | not asked |
| Option value removed | stay finished; the answer is asked again if the coder goes back and resubmits | asked again |
| Question renamed | = removed + added | = removed + added |
| Conditions / order changed | stay finished | follow the new design |
| Distribution changed (§6.3) | for coders who get units that way: units follow the new settings; coded units stay the coder's (§6.2) | new rules; coders kept on another way keep theirs |

How:

- **Answers are stored per (unit, coder session, variable)** with `created`,
  `updated`, `designVersionId` and `retiredAt`. Only live rows (no
  `retiredAt`) count and must be unique. Writes upsert per variable, so
  answers to removed questions are never overwritten.
- **"Finished" is computed from the current design**: every question of the
  loop has a live value (hidden questions are stored as `skip`). Finished
  codings are rows of `unit_codings`, rederived by `listFinished` when the
  design or annotation epoch changes. A unit in two loops is finished in each
  separately.
- **Order** in progress is when the unit was first finished
  (`unit_codings.created`).
- **Adding a question to a loop reopens its finished units.** Coders get them
  back first, with earlier answers. The deploy returns a warning with the
  number of affected codings.
- **Reset** (`POST /study/:studyId/annotations/reset { variables, unitIds?,
  sessionIds? }`) retires live values instead of deleting them and bumps
  `annotationEpoch`.

### 8.3 Choosing what reopens (open)

Adding a question always reopens finished units. Still open: adding a
question *without* reopening (e.g. naming the variables that define
"finished" per loop). Wait for a real case. Also: `totalUnits` is unknown in
divided units without `unitsPerCoder.max`; the client counts units seen.

### 8.4 Units: drafts, versions and fields

Everything is a draft until deployed: the design, the units, the set
columns and the Coders setup (the distribution, §6.3, the most coders,
the participant id, self sign-up). A preview runs the draft; a deploy makes it live. The design
declares its unit fields (`units.fields`: name and type, e.g. `text`,
`image`, `list`); uploads are checked against them, and deploying checks every
field the design uses exists, and warns when its type doesn't fit the use
(contracts `fieldTypeMisfits`).

- **Values** (`unit_values`): each field value once per study, by content
  (sha256). Field names are numbered per study (`unit_field_names`).
- **The draft** (`unit_draft`): each unit's working copy, overwritten freely;
  `units.in_draft` says whether a unit is in it. Uploads, deletes, removes,
  restores and set changes only change the draft.
- **Versions** (`unit_versions`, `unit_version_fields`) are made only by
  deploys: a deploy that changes a unit closes its version (`to_deploy`) and
  opens a new one (`from_deploy`). A version holds the fields the deployed
  design uses (contracts `usedUnitFields`: every `$unit.<field>`, span
  questions' columns, right-answer columns), so a change to another
  column makes no version. A deploy of a design that uses another column
  makes new versions of the units with a value in it. A replaced version no answer points to is
  deleted, as are unreferenced values: only coded content is kept.
  `deployment_versions` records what each deploy changed.
- **Sets** (`unit_sets`, `unit_set_members`): the draft's and the deployed
  (`live`) ones. No history.
- **What coders get**: the current versions, with only the fields the
  codebook uses (`shownUnitFields`; metadata and check answers stay on the
  server). Every answer points to the unit version its coder saw
  (`annotation_values.unit_version_id`) and its design version.
- **Replacing a coded unit** needs `overwriteCoded`: a new version at the next
  deploy; earlier answers keep theirs, so spans always match their text.
- **Deleting and removing.** Deleting a unit takes it out of the draft and
  its draft sets. A unit without versions or answers is deleted; a coded
  or deployed one is *removed* (`in_draft` false): it keeps its draft copy,
  versions and answers. From the next deploy its version is closed, so no
  coder gets it and it counts for no distribution, progress or units left
  (those read the current versions and the deployed sets); a removed unit
  nobody coded is then deleted (`deleteReplacedUnits`). The Units page lists
  removed units apart (`?removed=true`). **Restore**
  (`POST /units/restore`) puts them back in the draft with their draft
  copy, in the current unit fields, without their sets (a set membership
  ends at removal, so the deployed sets never hold a removed unit); so
  does uploading a unit with the same id, with the uploaded content. A
  deploy counts them as `restored`. The results export marks a unit
  version whose unit is removed (`removed`).

### 8.5 Live updates

A study's pages update by themselves when anything in the study changes,
whoever changed it: a researcher in another browser, a script with an API
key, an AI assistant over MCP, coders at work. Server-Sent Events per study
(`GET /study/:studyId/events`, [api/researcher.md](api/researcher.md#studyevents)),
and the client asks again for what changed (`docs/client.md` §7).

- **Events** say only which topics changed (`study`, `design`, `units`,
  `coders`, `links`, `deployment`, `results`, `history`, `keys`; contracts `studyEvents.ts`) and
  how (`web`, `key`, `mcp`, `coder`): no content, no ids, so every page asks
  with its own permissions. The message has a `type`: `changed`, or
  `presence` (below).
- **Presence**: who else is at work in the study, and on which page ("Anna
  is active · Design"); no editing state, no locks. The web client sends
  `POST /study/:studyId/presence { tab, page }` (a random id per browser
  tab; a study page, contracts `STUDY_PAGE_IDS`) on the researcher's input,
  at most every 45 s, and `DELETE { tab }` when the tab leaves (`pagehide`:
  a `keepalive` fetch). READ is enough;
  web sessions only (API keys and MCP get 403 `not_with_api_key`); allowed
  in a suspended study; neither a `changed` event nor activity of the login
  session (`researcher/auth.ts`: the client reports activity as before, and
  sends presence only on input). `StudyPresence` (`shared/presence.ts`)
  keeps per study and per user's tab the user's name (`users.name`, else
  email), page and since when on it, in memory, and forgets a tab 90 s
  after its last heartbeat (`presenceMs`). Each change of who or where, and an expiry, is
  `{ type: "presence", who: [{ user, name, page, since }] }` to the study's
  streams; a stream opens with the current one. Each stream leaves its own
  user out. A user is one entry: two tabs on different pages show the one
  that sent last, and closing one leaves the user present in the other.
- **Publishing** happens in two places, not per route. Researcher writes: a
  middleware on `/study/*` (`researcher/events.ts` `publishStudyChanges`)
  publishes after a 2xx write, the topics from the path (`changedTopics` in
  `shared/studyEvents.ts`: a table of path prefixes; an unknown path changes
  everything), and `history` when the write got an entry in the study's
  history (§8.6). Coders: the coder API's session middleware (`coder.ts`), after
  a write or a new session, `results` at most once per 5 s per study,
  and only while someone listens. A server admin's change of a study
  publishes `study` (`admin.studies.ts`). New studies (created, imported,
  from an example) have no one listening yet.
- **In process.** `StudyEvents` (`shared/studyEvents.ts`) keeps the listeners
  in memory: the server is one process (§11.1). With several, publishing
  becomes a Postgres `NOTIFY` and each process `LISTEN`s and tells its own
  listeners; nothing else changes. Presence is per process as well: a
  restart forgets it until the next heartbeats.
- **The stream** is one request (one count against the rate limits), not
  activity of a login session, at most 10 per user. A comment every 25 s
  keeps proxies from closing it; before each, the credentials are checked
  again, so it ends with its login session, key or role.

**Coders** have a stream per coding session too (`GET /d/<deployment>/events`,
[api/coder.md](api/coder.md#coderevents); `coderStream.ts`,
`shared/coderEvents.ts`): the coding screen hears at once that the
researchers blocked or unblocked the coder, paused or resumed the study
or changed its time to finish (`access`), changed how the coder gets units (`units`), or deployed a new
version (`deployed`). The events carry no answers or units; the client asks
`GET /session` again (`docs/client.md` §2 "Live updates"). The same building
blocks as the researchers': the stream response with its retry hint and
keep-alive (`shared/eventStream.ts`), the listeners per study
(`shared/listeners.ts`), and in the client the reading and reconnecting
(`lib/api/eventStream.ts`).

- **Publishing** is where the change is made: `coders/update` (blocking,
  unblocking and how coders get units, to the coders named), the deploy
  (`deployed` for a new version, else `access` for a pause or a resume, to
  every coder of the study; `researcher/deployment.ts`). The Keep / Block
  answers and new units applied at a deploy come with `deployed`.
- **The stream** is a coder request like the others (`coder.ts`
  `admitCoder`: the device's session, the link, a login), never starts a
  session, and is not in previews. Its 25 s keep-alive shows a connection
  that died. A blocked coder may keep or open a stream, to hear that they
  were unblocked.
- **Coding now**: `CoderEvents` counts the open streams per study and
  coder; the coder list says who has one (`codingNow`), and a change is a
  `coders` event on the study's stream, at most every 5 s.
- **Capacity**: one mostly idle connection per coder at work.
  `ANNOTINDER_CODER_STREAMS` caps them (default 5,000; above it 503
  `streams_full`, and the client checks now and then instead); 10 per coder
  at most (429). Measured in `hosting.md` "Capacity". In process, as the
  researchers' events: with several processes, Postgres `LISTEN`/`NOTIFY`.

### 8.6 The study's history

Who changed what in a study, and how: a row per change in `study_changes`
(the study, when, the user, `via` (contracts `Via`: `web`, `key` or `mcp`,
as a deploy's `deployed_via`), the API key, a stable action name in
`what`, and `details`). It is part of the study, kept
as long as the study, and read by everyone with a role in it (`GET
/study/:id/history`, READ; a key needs `studies:read`), newest first, in
pages; the Overview shows it. The other logs (security log, key activity,
admin log) and their retention: `security.md` §7.

- **One writer.** The middleware that publishes live updates
  (`researcher/events.ts` `publishStudyChanges`) sees every researcher write
  that succeeded, whoever made it: the web client, a key, an AI assistant
  over MCP (its tools call the researcher API inside the server). After a
  2xx write it records an entry (`shared/studyChanges.ts`
  `recordStudyChanges`) named by the route: a table of method and path
  pattern to action (`ROUTE_CHANGES`; ids from the path, such as the design
  version, the set group or the coder id, go into `details`). A route
  that changes nothing (presence, a deploy's dry run, a preview, a results
  export, searching the deletion log) or deletes the study has none; an
  unknown write is `changed`, with its method and path pattern.
- **Handlers say more** (`noteChange`, `noteNoChange`): counts the route
  can't know (units uploaded and replaced, coders added or deleted, answers
  reset), what a request that may do several things did (key settings:
  scopes, AI access allowed or withdrawn, or nothing), what a deploy did
  (`deployed`, `paused`, `resumed`), and the new study of a request outside
  `/study/:studyId` (created, imported).
- **Never content**: no unit texts, no names or email addresses (coders by
  their random id), no request bodies. Who made a change is shown by their
  name, else their email address: researchers with a role in a study see
  each other already.
- **Deploys** are in both `deployment_versions` (what was deployed) and the
  history (a pause or resume makes no new deployment version): one table
  to read for the history, no join.
- **Export and import**: the history goes along without this server's
  users and keys (`user_id`, `api_key_id` cleared, as `deployed_by`); the
  import adds `study_imported`. `design_versions.updated_by` stays as it was
  (the last save's email address).
- A write whose history entry can't be written is still answered as done
  (the error is logged): the change was made.

## 9. The database

Postgres through [Drizzle](https://orm.drizzle.team). One `Db` type is the
database or a transaction, so functions also run inside a caller's
transaction.

- **Schema**: TypeScript, one file per area in `server/src/db/schema/`
  (accounts and settings; studies, design versions, deployments, links;
  units; coders, their sessions, devices and answers; distribution; logs and rate
  limits). camelCase in code, snake_case in the database.
- **Migrations** are generated from the schema
  (`pnpm --filter @annotinder/server db:generate`) into `server/migrations/`
  and applied when the database is opened (on Postgres under an advisory
  lock). `0001_seed.sql` is hand-written: `rate_limits` unlogged, the default
  plan and the settings row.
- **Upgrades** (`db/upgrade.ts`): after the SQL migrations, the **data
  steps** the database hasn't had run (`db/dataSteps.ts`: conversions in
  TypeScript, each once, recorded in `data_steps`, each belonging to the
  migration it follows; they run after all migrations, on the current
  schema, and keep to what the migrations decided), then every design version of an older format is
  brought to the current one by the design upgrade chain (contracts
  `design/upgrade.ts`), deployed versions too. SQL migrations never touch
  design JSON: the chain is the one place that converts designs, for the
  database, a study import (which runs the steps of the migrations after
  the export's) and a design file alike.
- **Queries** use the query builder; a few are `sql` templates (comparing
  draft and deployed units in `shared/units.ts`, bulk inserts with `unnest`,
  advisory locks). Long id lists go as one array parameter (`anyOf`).
- **SQL expressions** shared by queries are TypeScript functions in
  `db/sql.ts`, not database functions: role resolution (`roleApplies`,
  `accountRole`, `studyRole`) and unit data and hashes (`unitDraftData`,
  `unitVersionData`, `unitDataHash`, `unitValueHash`).

## 10. Code map

| Where | What |
| --- | --- |
| `contracts/src/design/unitLoop.ts` | a loop's `units`: part, coding units or not, placements of test units, practice and check answers (`effectiveLoopUnits`) |
| `contracts/src/design/stop.ts` | "Stop unit if" items: their rules, scope and when they hold (`stopHolds`) |
| `contracts/src/distribution.ts` | which units coders get (`DistributionSchema`, `DivideSchema`), the ways of each kind (`STUDY_KIND_MODES`), `defaultDistribution`, `distributionProblem` |
| `contracts/src/assignUnits.ts` | assigning units to a team's coders: `Assignment` (add, take away, distribute, the units by their number of coders), `CoderUnitsAssignSchema` |
| `contracts/src/studyKind.ts` | who the coders are (`StudyKindSchema`: team or crowd), how a coder came in (`JoinedBySchema`, `signsIn`) |
| `contracts/src/design/session.ts` | the Study entry: URL parameters, normal end, display; the participant id's URL parameter (`ParticipantParamSchema`) |
| `contracts/src/design/references.ts`, `condition.ts` | `$unit`/`$var`/`$session` references, templates, conditions, helpers |
| `contracts/src/sets.ts` | role columns (`coder_set`, `part_set`, `test_set`), `setsFromColumn`, `unitAssigned`, `addToSets` |
| `contracts/src/divideUnits.ts`, `unitFilter.ts` | dividing units over sets (order, strata), the Units page's filter |
| `contracts/src/groups.ts` | a crowd's group sets: a coder's groups in the session's values |
| `contracts/src/deployment.ts` | deployment, reset, status and preview schemas |
| `contracts/src/endpoints/` | the API registries ([docs/api](api/README.md)) |
| `server/src/app.ts` | the Hono app: all APIs under `/api`, the error response, `/api/health` and `/api/ready`, plus the built client (`ANNOTINDER_CLIENT_DIR`) |
| `server/src/config.ts`, `index.ts` | the settings, read and checked at start (the server doesn't start on settings that only fit development); the Node entry point |
| `server/src/coder.ts` | coder API routes: units, answers, the continue link and devices, the summary and names; each session route gets its runtime and coder from `runtime/requestCoder.ts` |
| `server/src/recruit.ts`, `shared/recruiter.ts`, `researcher/recruiter.ts` | the recruiter page (§7): its public data by secret, and making, renewing and turning it off |
| `server/src/researcher/` | researcher API, one file per path; `auth.ts`, `login.ts`; the admin API in `admin.ts` with a file per section (`admin.*.ts`) |
| `server/src/oidc.ts`, `shared/accounts.ts`, `shared/sessions.ts` | researcher login, users and API keys, sessions |
| `server/src/shared/` | queries shared by the APIs; `results/` (the results summaries), `deployChecks.ts` (a design against the role columns) |
| `server/src/shared/distribution.ts`, `researcher/distribution.ts` | the study's distribution (§6.3): the draft and its default, the deployed one, the deploy check, the route |
| `server/src/shared/studyCopy.ts` | copying a study (§6.1): its design and/or units, as a recipe |
| `server/src/shared/studyCoders.ts`, `pseudoIds.ts`, `coderDeletion.ts` | the study's coders (`coders`): random ids and pseudo-IDs, adding coders by email address, the coder of a new session by the link, blocking coders, the list with their units (and details), the units without a coder; deleting coders and sessions, the deletion log and its search |
| `server/src/shared/request.ts`, `http.ts` | reading a request (`parseJson`, `parseQuery`, `idParam`) and the one error shape |
| `server/src/shared/studyEvents.ts`, `researcher/events.ts` | live updates (§8.5): the event bus and what a write changes; the event stream and the middleware that publishes researcher writes |
| `server/src/shared/coderEvents.ts`, `coderStream.ts` | coders' live updates (§8.5): the events per study and coder, the open streams (coding now, the cap); the coding session's stream |
| `server/src/shared/eventStream.ts`, `listeners.ts` | what both streams share: the Server-Sent Events response (retry hint, keep-alive), listeners by study |
| `server/src/shared/presence.ts`, `researcher/presence.ts` | presence (§8.5): who is at work in a study and where, in memory; the heartbeat route |
| `server/src/shared/bodyLimit.ts`, `rateLimit.ts`, `clientAddress.ts`, `requestLog.ts` | body sizes per route, rate limits, whose address a request is from, the request log and request ids |
| `server/src/db/` | `schema/`, `index.ts` (open and migrate), `sql.ts`, `locks.ts` (every lock: `advisoryLock`, `lockUnits`, `inTurn`, the migration lock) |
| `server/src/shared/annotations.ts` | writing a unit's answers with the codings they finish (`putAnnotation`); `insertCodings` (codings in batches) |
| `server/src/runtime/registry.ts` | `Deployments`: one runtime per deployment, loaded for requests that belong there (`admit`), at most 200 (the least recently used goes); revisions, status, preview tokens |
| `server/src/runtime/requestCoder.ts` | a coder request, step by step: its runtime (`loadRuntime`, `proofOf`), the version guard, its coder (`resolveRequestCoder`); counts new sessions per address |
| `server/src/runtime/session.ts` | the device cookie, device keys, the CSRF header, the one 404 (`nothingHere`) |
| `server/src/runtime/runtime.ts` | `DeploymentRuntime`, the facade: loading and refreshing the deployment, keeping codings in step, and one-line methods for what the modules below do |
| `server/src/runtime/deployed.ts` | `Deployed`: the deployment as read (the spec and what is looked up in it per request); `RuntimeOptions` |
| `server/src/runtime/startSession.ts`, `sessionValues.ts` | a device's session, or a new one from its link (a coder who signs in by their login, a coder by the link by participant id, the anonymous start, the link's uses, at most 5 sessions per coder); a new session's `$session` values |
| `server/src/runtime/shares.ts` | which units are a coder's in a loop (`Share`, `Route`, `shareOf`): pure lookups in the sets; the queues of divided units (`Queue`, `queueCodings`) and the units drawn in earlier loops (`drawnUnits`) |
| `server/src/runtime/picking.ts` | a coder's next units; entering a loop (`drawn`, `units`); divided units under the study's lock, for every request waiting |
| `server/src/runtime/submit.ts` | answers coming in: validation, the unit version seen, check answers; coder-level answers |
| `server/src/runtime/coderUnit.ts` | a unit as a coder gets it (practice checks, `$unit.test_set`) |
| `server/src/runtime/experiments.ts` | an experiment's condition: from the link, random, or balanced under a lock (counting the coders who still take a place) |
| `server/src/runtime/sessionView.ts`, `sessionEnd.ts`, `continueLinks.ts` | the session as the client loads it (new units); ending, reopening, the time to finish, stopping for good and the deletion key; the continue link and devices |
| `server/src/runtime/status.ts` | a study's progress for its researchers |
| `server/src/runtime/store.ts`, `dbStore.ts`, `types.ts` | `Store` (what the runtime reads and writes), `DbStore` (in the database), and the types they share |
| `server/src/runtime/preview.ts` | previews: tokens, `PreviewStore` in memory |
| `server/src/runtime/distribution.ts` | `UnitPool` (units handed out whole, or a queue), `pickNext`, `Codings` |
| `server/src/runtime/designItems.ts` | loop and variable lookup (with each loop's stop items), answer validation |
| `server/src/runtime/stops.ts` | stopped units, worked out from the answers to the stop items' questions (`UnitStops`) |

Tests (`server/src/__tests__/`) run through the app's fetch handler on
PGlite (or Postgres with `TEST_DATABASE_URL`). The `coder.*.test.ts` files
run coders end to end, a file per subject (`coder.flow`, `.sessions`,
`.sharedQueues`, `.signedInCoders`, `.signIn`, `.experiments`, `.testUnits`, `.designUpdates`,
`.redeploy`, `.liveUpdates`, `.unitVersions`, `.endItems`, `.stops`, `.preview`,
`.deployChecks`, `.deployPlan`); what they share is in `coderHarness.ts` (the app on the
seeded demo study, coders as devices with cookies, deploying a design, a
restart, a record of the `Store` calls). `app.test.ts` runs the researcher
API, `researcherApi.test.ts` the API as a script uses it (checked against
the contract schemas), `login.test.ts` login against a mock provider. The
`*.pg.test.ts` files need a real Postgres and are skipped without
`TEST_DATABASE_URL` (`pnpm test:pg`, `packages/server/README.md`):
`concurrency.pg.test.ts` (locks and counters under parallel requests),
`coderHome.pg.test.ts` (the coder home's query plan), `pool.pg.test.ts`
(the connection pool).

## 11. Open questions and next steps

1. **Several server processes.** Built for it (§3), not run that way yet.
   Previews live in one process's memory, and a study's answer limit is
   counted per process (read once a minute). Rough load for 1000 coders at
   once (a unit per 20 s, batches of 5): ~50 submits, ~10 locked picks and
   ~60 session lookups per second, fine for one modest Postgres; keep all
   pools together under `max_connections`.
2. **Deploying.** A dry run, so reopen warnings (§8.2) show before
   confirming; choosing what reopens (§8.3).
3. **Local coding from R and Python** (`compositions.md`).
4. **Researcher API.** A webhook for new answers; per coder whether they are
   done; changing a unit field's type.
5. **Limits.** Quotas are built (`accounts.md`); open: storage in bytes.
6. **Unit preprocessing** at deploy (e.g. tokenizing), and a purge that
   blanks a value everywhere.
7. **History.** Unit versions and reset answers are kept; a coder's own edits
   update in place (no history).
8. **Waves**: a `wave` item (top level) with the number of waves and their
   settings (open from, until), and a `wave_set` column; `part_set` stays
   the split within a session.
9. **Multimedia** should not flow through JSON: units reference media by id,
   the server returns short-lived signed URLs to a blob store.
10. **Semantic validation.** Running conditions on the server to
    reject answers to questions the coder never saw. Conditions now run in the
    client, which keeps client-side encryption possible.
11. **Scale.** A turn of the lock on divided units reads the codings of the
    loops its queues count and their leases once and picks for every request waiting in that server process
    (up to 50, one per coder). Reading ~15k codings takes tens of ms, so a
    busy queue is limited by submits, not picks (`hosting.md` "Capacity").
    For very large queues: a per-unit summary kept up to date on submit.
    Researcher status is computed on demand.
12. **Unit cache** for the researcher UI (IndexedDB).
13. **Sample size targets**: coders per condition,
    shown on the Coders page.
14. **Planned** (`plans/README.md` lists them): question loops and value
    branches, the design viewer, the results viewer, final answers,
    projects, recruitment and the study report, file storage, encrypting
    answers.

Smaller: a swipe-card UI review; `VariableValue` as a discriminated union.
Client gaps: `client.md` §9.
