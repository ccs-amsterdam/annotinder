# Server architecture

One server, `packages/server`, on Postgres: `pg` against a Postgres server in
production, PGlite (Postgres in WebAssembly, in process) in development and
tests. How server and client combine into products: `compositions.md`.

## 1. Why a server with logic

Two things can't live in the client:

- **Distributing units over coders** ("code each unit until 5 coders agree,
  at most 100 units per coder") needs a live, shared queue.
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

**The runtime** (`src/runtime/`) runs a deployed study. It resolves coder
sessions, decides which units a coder gets next (following the coder
invitation and the unit loops), validates answers and writes them. It reads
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
   first made), per participant id (a crowd's coder is made once), per
   coder (the count for the most sessions of a coder, `coder-identity.md`
   §4). The locks are in one
   file, `db/locks.ts`: `advisoryLock` (a database lock on a text key, until
   the transaction ends), `lockUnits` (a study's unit writes and deploys
   against answer writes), `inTurn` (a line per key within one process, so
   requests waiting for a database lock don't hold the connection pool) and
   the lock under which a starting server applies the migrations.
4. **Finished codings are derived and kept in step.** A unit is finished in
   a loop when the coder answered every question of it (§8.2).
   `unit_codings` has a row per finished (loop, unit, coder session), with
   the answers to the loop's agreement questions, written with the answers.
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
`{ designVersionId, units, active }` deploys a design version, with the draft
units and sets (new unit versions, §8.4) or the deployed ones, and the
draft distribution (§6.3). The server bumps the deployment `version` when
any of these changed and freezes the design version. Other changes runtimes must see (study settings, resets) bump
`deployments.revision`. Coders' browsers send the version their codebook
belongs to; an older one gets 409 `design_changed` and the client reloads
the session (`api/coder.md`).

**Links** are made by deploying: one, or one per coder of the units'
`coder_set` (§7). They open the client with the deployment id and the link's
secret.

**A coder session:**

1. **First request.** The runtime finds the session by device key (a hash of
   the device cookie's id, the deployment and a crowd's participant id:
   `coder-identity.md` §4) or creates it from the link secret, storing its
   coder and `$session` values (URL parameters, `source`, the coder's id;
   §6.1, §7; `runtime/sessionValues.ts`).
2. **`GET /session`** returns the coder codebook (the coders' view of the
   design), per-loop progress and the coder's variables (so client-side
   conditions can use drawn values).
3. **`GET /loop/:loop/next?count=k`** works out the coder's units from their
   session values (§6), drawing the condition of an experiment that selects units if the loop needs it,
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
| Design | questions, experiments, branches (items only some coders get: a condition, optionally a label and else items; end items only in a branch), unit loops (optionally a condition; a part, placements of test units, checks, order), the session (URL parameters, the normal end, display). Refers to role columns' values (a part, conditions) by name, to coders only via `$session` values | yes |
| Distribution | which units a coder gets: all units, divided from a shared queue (with its numbers) or a set per coder (`coder_set`) (§6.3). A study setting (the Coders page), next to the design | yes |
| Role columns | the units' `coder_set`, `condition_set`, `part_set` and `test_set`: per value, its units in order | data |
| Links | made by the first deploy (one per study), with their secrets and uses | no (server only) |

**Role columns** (contracts `sets.ts`). Four unit columns have a fixed name
and meaning; any other column is data, and a column with one of these
names is always that role's column (uploads, the Units page, validation):

| Column | Values | Used by |
| --- | --- | --- |
| `coder_set` | the study's expert coders, by their random id (stored), or as people write them in a CSV: an email address or an id (`anna@uni.nl;bob@uni.nl`: several; `coder-identity.md` §2) | expert coders with their own units: who codes the unit |
| `condition_set` | an experiment's conditions (several per unit) | the experiment that selects units |
| `part_set` | parts of the study, e.g. `pre`, `post` (several per unit) | a loop shows one part |
| `test_set` | one of `overlap`, `practice`, `gold`, or empty (a coding unit) | where loops place test units, and their checks |

Right answers of practice and gold units are in the unit columns
`answer_<q>` (and practice feedback in `feedback_<q>`), one per question
`q` (§6.2).

One idea, *who is this session for*, decides a session's units: the
study's distribution (all units, units divided from a shared queue, or a
set per coder in `coder_set`; §6.3), narrowed to the condition of the experiment
that selects units (`condition_set`). Loops only select (a part) and place
test units within those. "My three coders, each their own units, with
some overlap" is then one setting and two columns (`coder_set`, and
`test_set` with a few `overlap` units).

### 6.1 A session's units

Decided per session, for the whole study (contracts `design/session.ts`,
`distribution.ts`; `shareOf` in the runtime).

**Who codes is the study's choice, which the first deploy fixes**: expert
coders or a crowd. The study's `coderKind` (`studies.coder_kind`) is
`expert`, `crowd`, or null (not chosen yet); a crowd's settings are the
study's `crowd` (`studies.crowd`: the participant id from a URL parameter,
`participantParam`, and the most coders, `maxCoders`). The researcher
chooses on the Coders page (two cards: **Expert coders** and **Crowd (one
link)**), or a client sets both with `PUT /study/:id` (`coderKind`,
`crowd`). The kind can be changed until the study's first deploy; after it,
another kind is refused (409 `coder_kind_fixed`, `shared/coderKind.ts`).
A crowd's settings stay editable, and apply without deploying.

The runtime and design validation use the study's **invitation**, made from
the two (contracts `studyInvite(coderKind, crowd)`): `{ mode: "coders" }`
for expert coders, `{ mode: "crowd", ...crowd }` for a crowd, null while
not chosen. Validation takes it as context (`validateDesignItems(items,
invite)`, `deployErrors(items, invite)`): without it a design saves and
previews (as a crowd with one open link), and deploying is refused
("Choose who codes first, on the Coders page: expert coders or a crowd
(one link)", `NO_INVITE`). The design itself says nothing about who codes.
Both kinds stay in the data model (`coders.kind`). A design of format 2
had `session.invite`; upgrading or importing it hands that to the study
(contracts `design/upgrade.ts`, `formatSettings`).

Expert coders made before a first deploy as a crowd aren't used: that
deploy deletes them (their rows with their names and email addresses, and their
units in `coder_set`; they have no sessions yet; `deleteUnusedExperts`).
Before that they are never out of sight: the Coders page says that N expert
coders (with email addresses) aren't used by a crowd, with a way to delete
them, and the Deploy page says that deploying will.

```yaml
coderKind: crowd
crowd:
  participantParam: { param: PROLIFIC_PID, pattern: "[0-9a-f]{24}" }   # optional: the panel's participant id
  maxCoders: 200                                                     # optional: the link's sample size
```

**Expert coders** (`mode: "coders"`): the study's expert coders (the
`coders` table, made by the researchers: `coder-identity.md` §2) code.
With their own units (distribution `own`, the default for expert coders)
the coders with a set in the units' `coder_set` code, each their set; an
expert coder without one can't start, and until the units have a
`coder_set` deploying is refused (`no_coder_set`). With all units or
divided units every expert coder of the study may start
(`SessionRules.coders` null).

Expert coders get in on the study's one link and sign in (required): the
coder is the one whose email address (`coders.email`) the login has, and
their id is the session's coder. Every coder who may start (of
`coder_set`, or every expert coder) needs an address (deploying is refused
otherwise: `coders_without_email`); other logins get 403
`email_not_allowed`. **Sign in with another account** on
the start screen moves the device to the new login's session, so coders
can share a device. Expert coders have no continue link (403
`continue_not_allowed`): they sign in on the other device.

**Crowd (one link)** (`mode: "crowd"`, also for surveys and survey experiments): one
link for everyone.

- `participantParam`: the panel's participant id from a URL parameter,
  required (400 `url_param_missing` / `url_param_invalid`) unless
  `optional: true`. It finds the coder with that participant id (ignoring
  case); a new one becomes a coder of the study (kind `crowd`, with a
  random id). Without one, every session gets a new coder.
- `maxCoders`: the link starts at most this many sessions (contracts
  `linkMaxCoders`).
- A crowd has no coder sets: every coder gets all units, or the units are
  divided (§6.3).

**Who the coder is** (`$session.coder`): the coder's random id, an expert
coder's or a crowd's (`coder-identity.md` §2); every session is of one of
the study's coders (`coders`). `$session.coder_name`,
`$session.participant_id`, `$session.email` and `$session.pseudonym` say
more, for the coder's own session (read from the coder). A new
device for a coder who already has a session is asked first (409
`coder_has_session`, `coder-identity.md` §4).

**Without a unit loop** the unit settings are kept but unused (validation
warns); the invitation still applies, e.g. a survey of known experts.

**Experiments** (`type: "experiment"`, §7) assign a condition when reached;
with `selectsUnits: true` they also select units for the loops after it: those
with the condition in `condition_set`. At most one experiment selects units,
and only with one link (validation errors).

A session's units are those the distribution gives it (§6.3) with its
condition in `condition_set` (an experiment that selects units), plus the
test units: test units are everyone's, not selected by `coder_set` or
`condition_set`.

Expert coders must sign in (contracts `loginRequired`); only there do
researchers see the email. A crowd never signs in: a login in the browser
has no effect on its study (`coder-identity.md` §5).

### 6.2 Unit loops

Defined in `contracts/src/design/unitLoop.ts`. A loop has one optional
`units` object (absent: all the session's units, once, test units spread)
and works within the session's units:

```yaml
type: unit_loop
label: News items        # optional: shown in the editor, progress and exports
order: random            # sequential (default, the set's order) | random per coder
units:
  part: post                                   # only the units with this value in part_set
  coding: true                                 # the coding units (default); false: only test units
  overlap: spread                              # ignore | before | after | spread (default)
  practice: before
  gold: spread
  practiceCheck: { questions: [sentiment], retry: true }
  goldCheck: { questions: [sentiment], health: { start: 5, wrong: -1, end: screened_out } }
```

- **`part`**: only the units with this value in `part_set`, e.g. a pre and
  a post loop. One part per loop; without one, all parts. A test unit with
  a part is only in that part's loops; without one, in every loop.
- **`coding: false`**: only the test units (e.g. a practice round).
- Which units a coder codes, each once, is the distribution's (§6.3): a
  loop has no setting for it. `effectiveLoopUnits(loop, openEnded)` resolves the loop's
  settings (`openEnded`: divided units without `unitsPerCoder.max`).

**Order.** The coder's units come in the order of the first ordered
condition set (`condition_set`, values with a position `a#1`), else of
their coder set if it is ordered (own units), else the units' order; the
runtime's sets carry `ordered`. `order: random` shuffles them per coder
(the same order on every reload). With divided units the queue's order
applies instead (§6.3).

**Test units.** The units' `test_set` (`overlap`, `practice`, `gold`; one
per unit) are placed among the coder's coding units: `ignore`, `before`,
`after`, or `spread` (default). Overlap units are coded by every coder (to
compare coders); practice units give feedback; gold units are checked
silently. Spreading needs the number of units a coder gets; with divided
units without `unitsPerCoder.max` it becomes a rate: about one in ten,
seeded per coder, never more than twenty apart (`DEFAULT_RATE`). Positions
(`practice#2`) give practice units an order. `$unit.test_set` is a unit's
test set (null for a coding unit), e.g. for a note on practice units in the
layout: sent when the design uses it, and always with practice units.

- **Answer columns.** For each checked question `q`, the right answer is in
  unit column `answer_<q>`, practice feedback in `feedback_<q>` (optional);
  one column for practice and gold alike (the unit's test type says how it
  is used). Never served to coders: a layout or script that uses
  `$unit.answer_*` or `$unit.feedback_*` is a validation error. Cells
  (contracts `answerKey.ts`): `positive` (exactly), `a;b` (together),
  `positive|neutral` (any of), `3..5` (a range).
- **Practice** (`practiceCheck`) is checked in the browser per question. A
  wrong answer shows the unit's feedback, the loop's `message` or the
  expected answer; the coder retries until right (`retry`, default) or goes
  on. Tries are stored with the answer's timing.
- **Gold** (`goldCheck`) is checked on the server; coders see nothing. With
  `health`, a score starts at `start` and changes by `wrong` and `right`
  (never above `start`); at 0 the session ends at end item `end` (a
  screen-out).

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
for every loop. The draft is `studies.distribution`, saved on the Coders
page (`GET`/`PUT /study/:studyId/distribution`, MCP `set_distribution`);
deploying copies it to `deployments.distribution` and makes a new
deployment version when it changed (`changes.distribution`). Unsaved, it
is the default for the study's kind of coders (`defaultDistribution`:
expert coders `own`, a crowd `all`; not chosen yet: `own`).

```yaml
mode: divided                                # all | own | divided
divide:
  until: { agree: 2, questions: [sentiment] }  # or codersPerUnit: { min: 1 }
  codersPerUnit: { max: 5 }
  unitsPerCoder: { max: 100 }
  priority: batch                              # random | batch (required)
  batchSize: 20                                # required with batch, only then
  leaseSeconds: 900                            # the default
```

- **`all`**: every coder gets every unit.
- **`own`**: an expert coder gets the units of their set in `coder_set`
  (expert coders only: for a crowd `distributionProblems` gives an error,
  and `PUT` 400 once the study is a crowd's). An expert coder without one
  can't start (403 `email_not_allowed`), and the coder home doesn't list
  the study for them (`shared/coderStudies.ts` `unopenedStudies`).
- **`divided`**: units are drawn while coders code, from queues every
  coder's codings count in (below).

**Experiments narrow every mode.** With an experiment that selects units,
a coder gets only the units with their condition in `condition_set`. Its
conditions are the values it lists (`options: [{ value, weight? }]`, or
the values of its URL parameter with `draw: url_param`) and
`condition_set`'s values; a listed value without units is a condition
whose coders get none.

A deploy checks the distribution against the design and the kind of
coders (`distributionProblems`, error `distribution_invalid`): `own` for a
crowd, and agreement questions that can't be (below). Until coders agree,
a loop that draws units without an agreement question is a warning
(`loopsWithoutAgreement`, `agreement_missing`): there a unit is done once
`until.agree` coders coded it.

**Divided units** (`runtime/shares.ts`, `picking.ts`, `distribution.ts`):

- **Queues.** One per part group and condition: each value of `part_set`
  and the units without a part (one group, all units, without a
  `part_set`), for each condition of the experiment that selects units.
  Its key names it: `all | divided`, `all | part pre | divided`,
  `all | no part | divided`, `condition_set=a | divided`.
- **Drawn in one loop, reused later.** A coder draws a part's units in the
  first loop they reach that goes through that part (a loop with that
  part, or without a part) with coding units (a loop with only test units
  draws nothing); that loop's assignment lists the part groups drawn there
  (`drawn`). A loop the coder entered before the units were divided counts
  as drawing the groups it is the first loop through. A later loop through the same part gives the coder
  the units they finished in the drawing loop, in that order, fixed when
  they reach it (`assignment.units`, `drawnUnits`): e.g. a second round of
  questions on the same units. Of those, a loop shows the ones of the
  coder's current share (an experiment that selects units may have narrowed
  it since).
- **Counting.** A queue's codings are those of every loop through its
  part, by sessions with its condition, once per session (`queueCodings`).
- A unit is **done** once `codersPerUnit.min` coders finished it (default
  1), or `until.agree` coders gave the same answer to the queue's
  agreement question, or `codersPerUnit.max` coders finished it (`max` is
  required with `until`). A queue's agreement question is the one chosen
  in the first loop through its part. `until.questions` has at most one
  per loop, each in a loop every coder gets (no condition, not in a
  branch) that no earlier loop goes through the same part in, not in a
  branch of the loop, with one categorical answer (`agreementCandidates`).
  Finished codings keep its answer (`unit_codings`, §3).
- `unitsPerCoder.max` caps a coder's units per queue (test units aside);
  below `unitsPerCoder.min` a coder also gets units past
  `codersPerUnit.max` (never units coders agreed on).
- **Open slots** are codings still needed (capped by `codersPerUnit.max`)
  minus active leases. Without open slots a coder gets any unit that isn't
  **full**, least coded first; so a coder gets nothing only when every unit
  is full (`Reach` in `runtime/distribution.ts`).
- **Leases** (`unit_leases`) last `leaseSeconds` (default 900); a lease's
  `set` is the queue's key, its `loop` the loop the coder asked in. Asking
  "next" while holding leases returns the same units, so a reload is safe.
- **`priority`** (required, no default): a queue holds its units in one
  random order (`randomOrder`, seeded by the study id: stable across
  restarts, added units fall in without moving the others). `random`
  hands out the least-coded unit first, in that order. `batch` works on a
  rolling batch: the first `batchSize` units that aren't done, least coded
  first; a done unit makes room for the next. A coder who can start
  nothing in the batch gets the first unit past it they can start. A fixed
  set (`own`) keeps the coder's order (§6.2).
- **One lock.** Divided units are picked under one lock per study
  (`queue`, §3), in turns that serve every request waiting.

### 6.4 Role columns are stored lists

Sets are stored lists, not recipes, so adding units never changes an
existing distribution. A role column is a unit field (`units.fields`; type
`set`, `test_set` type `test_set`), stored as a set group (`unit_sets`,
`unit_set_members`, draft and `live`). Each unit's cell names its values:
`anna`, `anna;bob`, `anna#3` (with a position); `test_set` one of
`overlap`, `practice`, `gold`. Sets aren't unit data: changing them makes no
new unit version. Only the role columns can be written
(`PUT /study/:studyId/sets/:group`, `group` one of `coder_set`,
`condition_set`, `part_set`, `test_set`); an upload can't give them as
data.

`coder_set` names expert coders of the study only: a coder set naming
anyone else is refused, listing them (400 `unknown_coders`,
`checkCoderSet`); the researcher UI checks an uploaded file before it
uploads anything.

The Coders page's form **A set per coder** makes `coder_set` (client
`admin/coderSet.ts` `planCoderSet`, with `distributeUnits`, contracts
`sets.ts`) for the coders listed in it: units a coder already coded stay
theirs; the rest is shuffled with a seed and divided over the coders,
with a number of coders per unit, leaving a number of units without a
coder. It keeps the existing test units, or adds or removes units of each
type at random. Saving writes the draft; deploying applies it. The Units page's split tooling makes `condition_set` or `part_set`
(`splitIntoSets`).

**Deploy checks** (server `shared/deployChecks.ts`, `assignmentChecks`):

Deploy issues (contracts `deployIssues.ts`): data with a code, coders by
their coder id and units by database id, never names or unit data.

- errors: expert coders with their own units without `coder_set` values
  (`no_coder_set`); expert coders who may start without an email address
  (`coders_without_email`, contracts `coderInviteChecks`); a distribution
  that doesn't fit (`distribution_invalid`, §6.3); an experiment that
  selects units without `condition_set` (`no_condition_set`);
- warnings: listed conditions without units; conditions of `condition_set`
  a URL parameter's values don't include; a
  loop's part `part_set` doesn't have; a part no loop shows (when every loop
  has a part); units no coder gets (not test units, and without a coder
  with own units, a condition, or a part a loop shows); loops that check practice or gold
  units without such units, or without right answers (or with answers that
  can never be right).

## 7. Coder variables, URL parameters and links

**Experiments** (`type: "experiment"`, variable type `experiment`) give each
coder one of their conditions: drawn, never asked, never changed. The
condition is drawn when the coder *reaches* the experiment: the client saves
the answers so far, calls `POST /experiment/:name` and goes on with the
condition. Coders screened out before one don't count.

- `draw: "random"`: a weighted draw from `options`.
- `draw: "balanced"`: the condition fewest coders have so far (ties at random),
  under a lock per variable (§3). With `stratify` (earlier coder-level
  questions, `session.<name>` values) balanced within groups.
- `draw: "url_param"`: the value of a URL parameter of the Study entry
  (`param`: its name, i.e. `$session.<param>`), which must list `values`:
  they are the conditions (with `options`, the same values). Nothing is
  drawn; weights and `stratify` don't apply.
- With `selectsUnits: true`, the condition also selects the coder's units in later
  loops: those with it in `condition_set`. Its conditions are then the
  listed ones (`options`, optional; or the URL parameter's values) and
  `condition_set`'s values; a listed condition without units gives its
  coders none. At most one experiment selects units, only with
  one link. Not yet reached when a loop needs it, it is assigned then.

The client can't overwrite drawn values.

**Frozen answers.** A coder-level answer a loop depends on (its layout,
questions or conditions refer to it: contracts `loopDependencies`) is
frozen once the coder coded a unit in that loop
(`annotation_values.frozen`); the coding screen shows it read-only.

**The session.** The design's `session` (the Study entry, edited above the
item tree) holds the URL parameters, the normal end, the public title and
the display settings. Who codes is the study's (§6.1).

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
- **URL parameters** (`urlParams`) are added to a link by whoever shares it:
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

All are `$session.<name>`, stored on the session when it starts. Built in:
`$session.source` (an optional `?source=` on any link), `$session.coder`
(the coder's id), and who the coder is (`$session.coder_name`,
`$session.participant_id`, `$session.email`, `$session.pseudonym`; read
from the coder, not stored with the session); `coder`, `coder_name`,
`participant_id`, `email`, `pseudonym` and `source` are reserved names. Reserved as keys
in the URL are `source` and the link's own query names `link`, `continue`
and `login` (contracts `RESERVED_URL_KEYS`): a URL parameter can't have one
as its key (`param`, or its name without one), nor can `participantParam`. The
coding page keeps those three for itself and never sends them to the server
as URL parameters. Experimental conditions come from experiments, never
session values.

**Links** (on the server, never in the design): the first deploy makes the
study's one link, an "Open link" (server `shared/links.ts` `ensureLink`),
for expert coders and a crowd alike. A **retired** link takes no new
coders (403 `link_inactive`; started coders go on); a study whose links are
all retired gets a new one at its next deploy. A
revoked link stays revoked through a redeploy until reopened. A link has no
settings of its own: its `maxUses` is the deployed design's crowd limit. The researcher can only revoke,
reopen or renew its secret.

**The recruiter page.** A crowd study can have one (`recruiter_pages`, a
secret made like a link's): a read-only page for whoever recruits its
participants, `GET /recruit/:publicId` with the secret in a header
(`recruit.ts`, `shared/recruiter.ts`). The study is found by its public id
and the secret compared in constant time; anything else is the same 404.
It gives the study's public title, its links and their URL parameters, the
endings' redirects and counts of the participants' sessions by outcome,
never who the coders are or what they answered.

**Sign-in** is required for expert coders; a crowd never signs in.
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
| Distribution changed (§6.3) | units follow the new settings; coded units stay the coder's (§6.2) | new rules |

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
columns and the distribution (§6.3). A preview runs the draft; a deploy makes it live. The design
declares its unit fields (`units.fields`: name and type, e.g. `text`,
`image`, `set`); uploads are checked against them, and deploying checks every
field the design uses exists.

- **Values** (`unit_values`): each field value once per study, by content
  (sha256). Field names are numbered per study (`unit_field_names`).
- **The draft** (`unit_draft`): each unit's working copy, overwritten freely;
  `units.in_draft` says whether a unit is in it. Uploads, deletes and set
  changes only change the draft.
- **Versions** (`unit_versions`, `unit_version_fields`) are made only by
  deploys: a deploy that changes a unit closes its version (`to_deploy`) and
  opens a new one (`from_deploy`). A replaced version no answer points to is
  deleted, as are unreferenced values: only coded content is kept.
  `deployment_versions` records what each deploy changed.
- **Sets** (`unit_sets`, `unit_set_members`): the draft's and the deployed
  (`live`) ones. No history.
- **What coders get**: the current versions, with only the fields the
  codebook uses (`shownUnitFields`; metadata and answer columns stay on the
  server). Every answer points to the unit version its coder saw
  (`annotation_values.unit_version_id`) and its design version.
- **Replacing a coded unit** needs `overwriteCoded`: a new version at the next
  deploy; earlier answers keep theirs, so spans always match their text. A
  unit with versions or answers is never deleted, only taken out of the draft.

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
  migration it follows), then every design version of an older format is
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
| `contracts/src/design/unitLoop.ts` | a loop's `units`: part, coding units or not, placements of test units, practice and gold checks (`effectiveLoopUnits`) |
| `contracts/src/distribution.ts` | which units coders get (`DistributionSchema`, `DivideSchema`), `defaultDistribution`, `agreementCandidates`, `distributionProblems` |
| `contracts/src/design/session.ts` | the Study entry: URL parameters, normal end, display; who codes (`CoderKindSchema`, `CrowdSettingsSchema`, `studyInvite`) |
| `contracts/src/design/references.ts`, `condition.ts` | `$unit`/`$var`/`$session` references, templates, conditions, helpers |
| `contracts/src/sets.ts` | role columns (`coder_set`, `condition_set`, `part_set`, `test_set`), `distributeUnits`, `splitIntoSets` |
| `contracts/src/deployment.ts` | deployment, reset, status and preview schemas |
| `contracts/src/endpoints/` | the API registries ([docs/api](api/README.md)) |
| `server/src/app.ts` | the Hono app: all APIs under `/api`, the error response, `/api/health` and `/api/ready`, plus the built client (`ANNOTINDER_CLIENT_DIR`) |
| `server/src/config.ts`, `index.ts` | the settings, read and checked at start (the server doesn't start on settings that only fit development); the Node entry point |
| `server/src/coder.ts` | coder API routes: units, answers, the continue link and devices, the summary and names; each session route gets its runtime and coder from `runtime/requestCoder.ts` |
| `server/src/recruit.ts`, `shared/recruiter.ts`, `researcher/recruiter.ts` | the recruiter page (§7): its public data by secret, and making, renewing and turning it off |
| `server/src/researcher/` | researcher API, one file per path; `auth.ts`, `login.ts`; the admin API in `admin.ts` with a file per section (`admin.*.ts`) |
| `server/src/oidc.ts`, `shared/accounts.ts`, `shared/sessions.ts` | researcher login, users and API keys, sessions |
| `server/src/shared/` | queries shared by the APIs; `results/` (the results summaries), `deployChecks.ts` (a design against the role columns) |
| `server/src/shared/distribution.ts`, `researcher/distribution.ts` | the study's distribution (§6.3): the draft and its default, the deploy check, the route |
| `server/src/shared/studyCoders.ts`, `pseudonyms.ts`, `coderDeletion.ts` | the study's coders (`coders`): random ids and pseudonyms, making expert coders by email address, letting them register (`coderSignup.ts`), a crowd's coder for a new session, the list with their units (and details), the units without a coder; deleting coders and sessions, the deletion log and its search |
| `server/src/shared/request.ts`, `http.ts` | reading a request (`parseJson`, `parseQuery`, `idParam`) and the one error shape |
| `server/src/shared/studyEvents.ts`, `researcher/events.ts` | live updates (§8.5): the event bus and what a write changes; the event stream and the middleware that publishes researcher writes |
| `server/src/shared/presence.ts`, `researcher/presence.ts` | presence (§8.5): who is at work in a study and where, in memory; the heartbeat route |
| `server/src/shared/bodyLimit.ts`, `rateLimit.ts`, `clientAddress.ts`, `requestLog.ts` | body sizes per route, rate limits, whose address a request is from, the request log and request ids |
| `server/src/db/` | `schema/`, `index.ts` (open and migrate), `sql.ts`, `locks.ts` (every lock: `advisoryLock`, `lockUnits`, `inTurn`, the migration lock) |
| `server/src/shared/annotations.ts` | writing a unit's answers with the codings they finish (`putAnnotation`); `insertCodings` (codings in batches) |
| `server/src/runtime/registry.ts` | `Deployments`: one runtime per deployment, loaded for requests that belong there (`admit`), at most 200 (the least recently used goes); revisions, status, preview tokens |
| `server/src/runtime/requestCoder.ts` | a coder request, step by step: its runtime (`loadRuntime`, `proofOf`), the version guard, its coder (`resolveRequestCoder`); counts new sessions per address |
| `server/src/runtime/session.ts` | the device cookie, device keys, the CSRF header, the one 404 (`nothingHere`) |
| `server/src/runtime/runtime.ts` | `DeploymentRuntime`, the facade: loading and refreshing the deployment, keeping codings in step, and one-line methods for what the modules below do |
| `server/src/runtime/deployed.ts` | `Deployed`: the deployment as read (the spec and what is looked up in it per request); `RuntimeOptions` |
| `server/src/runtime/startSession.ts`, `sessionValues.ts` | a device's session, or a new one from its link (an expert coder by login, a crowd's coder by participant id, the link's uses, at most 5 sessions per coder); a new session's `$session` values |
| `server/src/runtime/shares.ts` | which units are a coder's in a loop (`Share`, `Route`, `shareOf`): pure lookups in the sets; the queues of divided units (`Queue`, `queueCodings`) and the units drawn in earlier loops (`drawnUnits`) |
| `server/src/runtime/picking.ts` | a coder's next units; entering a loop (`drawn`, `units`); divided units under the study's lock, for every request waiting |
| `server/src/runtime/submit.ts` | answers coming in: validation, the unit version seen, gold checks; coder-level answers |
| `server/src/runtime/coderUnit.ts` | a unit as a coder gets it (practice checks, `$unit.test_set`) |
| `server/src/runtime/experiments.ts` | an experiment's condition: fixed, random, or balanced under a lock |
| `server/src/runtime/sessionView.ts`, `sessionEnd.ts`, `continueLinks.ts` | the session as the client loads it (new units); ending, reopening and quitting; a crowd's continue link and devices |
| `server/src/runtime/status.ts` | a study's progress for its researchers |
| `server/src/runtime/store.ts`, `dbStore.ts`, `types.ts` | `Store` (what the runtime reads and writes), `DbStore` (in the database), and the types they share |
| `server/src/runtime/preview.ts` | previews: tokens, `PreviewStore` in memory |
| `server/src/runtime/distribution.ts` | `UnitPool` (units handed out whole, or a queue), `pickNext`, `Codings` |
| `server/src/runtime/designItems.ts` | loop and variable lookup, answer validation, agreement keys |

Tests (`server/src/__tests__/`) run through the app's fetch handler on
PGlite (or Postgres with `TEST_DATABASE_URL`). The `coder.*.test.ts` files
run coders end to end, a file per subject (`coder.flow`, `.sessions`,
`.sharedQueues`, `.expertCoders`, `.experiments`, `.testUnits`,
`.designUpdates`, `.redeploy`, `.unitVersions`, `.endItems`, `.preview`,
`.deployChecks`); what they share is in `coderHarness.ts` (the app on the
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
    shown on the Links page.
14. **Planned** (`plans/`): question loops and value branches, the design
    viewer, templates and an examples library, encrypting answers.

Smaller: a swipe-card UI review; `VariableValue` as a discriminated union.
Client gaps: `client.md` §9.
