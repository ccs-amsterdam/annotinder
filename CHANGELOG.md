# Changelog

What changed for the people who use AnnoTinder: researchers, coders and
those who run a server. Server, client and contracts are released together
under one version.

## Unreleased

### For those who run a server

- **A 0.9.0 server updates straight to this release.** 0.10.0 doesn't start
  on a 0.9.0 database (it runs the first migration again); this release
  applies the migrations of 0.10 and 0.11 to it.
- What changes for running studies, and how to try the update on a copy
  of the database first: `docs/plans/pilot-upgrade-0.11.md`.
- **A migration (`0004_joining`) and a data step replace the kind of
  coders by how coders join.** A study with expert coders becomes one whose
  coders sign in, a crowd study one joined by a link (with its participant
  id parameter and maximum of coders); expert coders become coders "added
  by you", a crowd's coders ones who joined by the link. Every coder gets
  units as their study's deployed distribution says. No coder, session or
  answer is deleted. Deployed designs are brought to format 6 at the
  start; nothing needs a redeploy.
- **A migration (`0005_block_message`)** adds what a blocked coder is
  told. **A data step (`0005_condition_groups`)** lists every value of
  the units' `condition_set` as a group of the Random groups that selected
  units (the deployed units for a deployed design; listed groups keep
  their weight), so the format upgrade can link each to its condition set.
- **A migration (`0006_link_ways`) and a data step
  (`0006_mixed_distribution`) give each link a way of getting units.** A
  deployed study whose coders (not blocked) get units in more than one
  way becomes **Mixed**: they keep their way, and it gets a link for all
  units (and one for units that still need coders, where those are
  deployed). Other studies keep their one way. Answers saved to the
  question about coders who are in for a new way of getting units go
  with that question.
- **A data step (`0006_divide_without_priority`)** takes the order out of
  stored numbers of units that still need coders: random ones lose it,
  batches keep their batch size.
- **A migration (`0007_time_to_finish`)** adds the studies' time to
  finish (`finish_minutes`, `finish_by`). No study has one until it is
  set.
- **A migration and a data step (`0008_until_to_stop_items`) turn "until
  coders agree" into a "Stop this unit" item** at the end of each unit
  block that asks the agreement question, in the latest and the deployed
  design (reason `agreed`). The agreeing coders become the least coders
  per unit. Deployed designs are brought to format 7 at the start;
  nothing needs a redeploy.
- **A new limit, `signInCodersPerStudy`**, in plans and users' own limits:
  the most coders who sign in a study can have (added by its researchers,
  or signed up). `codersPerStudy` still counts all coders. No limit unless
  set.
- **Live updates for coders**: every open coding screen keeps one
  connection open (`GET /api/d/<study>/events`). `ANNOTINDER_CODER_STREAMS`
  caps them (default 5,000). A proxy in front must allow that many
  connections: nginx needs a higher `worker_connections`, Caddy has no limit
  (`docs/hosting.md`). `pnpm bench streams` and `pnpm bench streams-5000`
  measure them.
- **The second factor is needed only for server admin access**, and in
  a study that asks for it. Sensitive actions of an account (API keys,
  deleting it) need a recent login, without a second factor: the
  researcher signs in again; those in a study need what the study asks.
  `AUTH_INSECURE_DISABLE_2FA` turns off the second factor for admin access
  and for studies.
- **A migration (`0009_study_security`)** adds what a study's sensitive
  actions need (`step_up`, `second_factor`). Studies made before keep
  needing a recent login; new ones need neither unless chosen.

### For researchers

- **The Design page is called Questions.** The navigation: Overview,
  Units, Questions, Coders, then Deploy, Links, Results and Settings. Its
  address stays `/design`.

- **Making a study asks three things**: its name, how coders join and how
  they get units, each saying what can change later. Both settings are in
  **Settings**, under **Coders**; the Coders page says them in one line
  ("Coders sign in · All units · Change in Settings").

- **Plainer words in the design editor, the help and the guide.** A unit
  loop is a **Unit block**, a
  question outside it a **Survey question** and inside it an **Annotation
  question**, a branch **Only for some coders**, an experiment **Random
  groups**, an end item **End here**, a layout **How the unit looks**, and
  overlap units **Units everyone codes**. The design format (JSON) keeps
  its names.
- **The design is a list of blocks**: coder blocks (survey questions and
  Random groups, optionally with a label and a condition) and unit
  blocks. Existing designs are converted: their survey questions go in
  coder blocks, and **Only for some coders** around unit questions becomes
  the condition of the blocks inside it (its otherwise part: the opposite
  condition).
- **The Questions editor shows the blocks.** **Add a block** (at the end,
  or between blocks) adds a coder block or a unit block; inside a block,
  **+** offers what fits there. Each block folds and sums itself up; a
  study opens with its blocks folded, and the editor remembers which are
  open while the tab is open. Items move within their block or to another
  block of the same kind; blocks move whole. A block's condition (**Only
  for some coders**) is in its form. A unit block's **Units** lists the
  kinds of units the study has (normal, units everyone codes, practice,
  gold), each ticked, and can be added before there are units. The
  selection only deletes.
- **Random groups list every group**, each with the condition set whose
  units it gets, and **Add groups from the condition sets** gives each
  group the units of one condition set. Two Random groups
  items (a crossed design) each give their own condition sets: a coder gets
  the units of the sets of all their groups, and the units without a
  condition set. A group without a set gets no units of its own; a
  condition set goes to one group at most.
- **Practice units come before the coding units** unless the unit
  block says otherwise. Existing unit blocks keep their placement.

- **Confirming it's you needs no second factor.** Sensitive actions of
  your account (API keys, deleting it) ask you to sign in again, without a
  second factor; only managing the server needs one.
- **Security per study.** A study's sensitive actions (exporting or
  deleting it, deleting answers or coders' data, changing its team,
  letting keys or AI assistants do more) ask what the study says: signing
  in again, a second factor, both, or neither. A new study asks for
  neither; **Extra security for sensitive actions** in the new-study
  dialog asks for both. The study's admins change it in **Settings** ›
  **Security**; turning a part off asks for it once more. Studies made
  before ask you to sign in again, as they did.
- **One kind of help icon.** Every help icon opens a short explanation;
  where the help has more, it ends with **More in help**.

- **No more expert studies and crowd studies.** A study has two settings
  in **Settings**, which can both change while it runs:
  - **How coders join**: **Sign in by email** (you add coders by email
    address; optionally anyone with the link can sign up) or **By a link,
    without signing in** (optionally with a panel's participant id and a
    maximum of coders). The first deploy fixes nothing, and no deploy
    deletes coders.
  - **How coders get units**: **All units** (the default), **Units that
    still need coders** (was "Divided from a shared queue") or **A set per
    coder** (only where coders sign in and can't sign up), one way for
    every coder; or **Mixed** once coders are in.
- **A coder who is in stays in.** A coder keeps how they joined (the
  Coders table: Added by you, Signed up, Participant id, Public link) and
  gets back in that way, whatever the study's setting is by then. A new
  setting is for coders who join after the deploy that applies it.
- **Once coders are in, they keep their way of getting units.** One way
  for every coder can then be chosen only if every coder who can still
  continue has it; else the change is to **Mixed**: coders who are in keep
  their way, coders you add get the way you choose, and coders who join by
  a link get that link's way (a link per way). In a Mixed study the Coders
  table shows each coder's way, and you can change it per coder, at once.
  Back to one way once every coder who can still continue has it.
- **Turning sign-in on while coders joined by the link asks what happens
  to them** when you save it: keep them as they are, or block them. The
  deploy shows the answer and applies it. Asked about coders who can still
  continue; coders who finished are only counted.
- **Blocking a coder** (the Coders table): they can't continue, their
  answers stay; it can be undone. You write what they see (it starts with
  a default text), also when turning sign-in on blocks coders.
- **An Access column** in the Coders table: Open, Finished, Screened out,
  Blocked or Paused.
- **The Coders table: a menu per coder, and several coders at once.** Each
  coder's actions (edit, give units, how they get units, block or unblock,
  delete) are in a menu: the "⋯" button, a right-click on the row,
  Shift+F10 or the menu key. Tick coders (Shift-click for a range,
  Ctrl- or Cmd-click for one, a long press on a phone) to change how they
  get units, block, unblock or delete them all at once from the bar above
  the table; Escape clears the selection.
- **The same menus and selection in the design tree, the options of a
  question, the units and the links.** Each item, option, unit and link
  has a "⋯" menu (also a right-click, Shift+F10 or the menu key) with its
  actions; the old buttons on the rows are in it. Design items and
  options get **Move up** and **Move down** and a drag handle; tick items,
  options or units to act on several at once from the bar above the
  list: move or delete items, remove options, and reset, delete or put
  units in a set. Units can be deleted several at once.
- **The Coders page starts simple**: once coders are in, one line says how
  many, and how many can still continue. The table's Units column shows
  only in a Mixed study.
- **A gold check has its own end**: under **At 0: screened out**, a
  message and where to send coders, as **End here** has them. A gold
  check that named an end item gets that item's message and redirect;
  the end item stays.
- **Units that still need coders counts every coding of a unit**, whoever
  made it and however they got the unit.
- **A signed-in person on a link without sign-in** takes part anonymously,
  after a notice: the session isn't linked to their account. One of the
  study's coders who sign in continues as that coder.
- **Experiments: a URL parameter can set the condition** of an experiment
  drawn at random or balanced; a coder whose link carries no value is
  drawn one. "Condition from a URL parameter" as a way of drawing is gone:
  such experiments become balanced ones with the parameter, where a link
  without a value was refused.
- **Results**: sessions and coders have `joined_by`, `coder_units` (how
  the coder gets units) and `coder_blocked`; sessions have
  `first_completed` (it stays when a coder reopens a finished session, so
  later answers can be told apart); an experiment has `<name>.assigned`:
  `link` or `drawn`.
- **A deploy warns** when a return link uses the participant id and the
  link coders join by carries none.
- **Plans can limit the coders who sign in** per study, apart from all
  coders.
- **Recruiter page.** A study coders join by a link can have a read-only page for whoever
  recruits its participants (a panel company, a research assistant),
  reached by a secret address without signing in: the public title, the
  link and its URL parameters, where participants are sent at the end, and
  how many started, completed, were screened out or stopped. Made, given a
  new address or turned off under **Links**.
- **Finished sessions close after three hours** in a new study, was a
  day (**When coders finish** in the study's **Settings**; the first deploy
  of a study joined by a link recommends it). Existing studies keep their setting.
- **Units that still need coders go out in one random order, from a
  rolling batch.** A queue holds its units in one random order, the same
  for all coders. Coders get the least-coded units of the batch: the next
  **Units in a batch** units that still need coders (empty: all units, so
  every unit gets a first coder before any gets a second). A unit whose
  coder left without finishing needs a coder again and is back in the
  batch. Existing queues: "cover all units first" has no batch size,
  "finish units first" becomes batches of 1.
- **At most coders per unit is a second round.** Once every unit has
  _at least_ coders, coders still get units, up to _at most_, the least
  coded first. Without _at most_, _at least_ is the limit.
- **The numbers of units that still need coders are on the Coders page**,
  next to their progress (how many units have their least coders, and
  the most), and can change while the study runs. Settings and making a
  study only choose the way; a new study's units that still need coders
  start with one coder per unit. A deploy that finds the numbers wrong
  points to the Coders page.
- **Giving a coder's units to other coders** takes a unit that is also in
  other coders' sets (`anna;bob`) out of this coder's set only: the
  others keep it, and the dialog says who ("Also in: bob").
- **Coding now**: the Coders table marks each coder who has the coding
  screen open (`codingNow` in the coder list).
- **Stop this unit**: a new item in a unit block stops a unit early when
  coders' answers say so: "3 coders gave the same answer to sentiment",
  "1 coder answered relevant = no", or both. It has a reason (kept in the
  results) and, under **More**, a scope: this unit block or all, every
  coder or the coder's group. When a coder gets to it, the answers so
  far are saved; when the rules hold, the coder skips the rest of the
  unit and new coders don't get it. A changed answer can bring a unit
  back. It replaces "until coders agree" in Units that still need
  coders: existing rules become stop items. Test units never stop. The
  results export has `stops.jsonl`, the units table a `stopped` column.

- **Time to finish**: a new card in Settings, **Time limits**, holds a
  time after starting (for example 3 days) and/or a date to finish before,
  next to the reopen time. After it, coders who haven't completed see
  "Time's up"; their answers stay. The Coders page shows them as _Time's
  up_. Going back after finishing ends at the time to finish at the latest.
- **Balanced Random groups count only coders who take a place**: still
  coding, or completed. Coders who stopped, were screened out, blocked or
  ran out of time free their place.

### For coders

- **A menu on the coding screen** with who you are (your email address,
  your participant id, or "Anonymous"), the settings (theme, keyboard),
  **Stop for now** and **Stop for good**.
- **Stop for now** shows how to continue later: by signing in on any
  device, or with your continue link.
- **Stop for good gives a deletion link.** With it you can ask for your
  answers to be deleted, then or later, on any device and without signing
  in. It replaces "quit and ask to delete my answers".
- **A blocked coder** sees the researchers' message (by default "You
  can't continue in this study. Your answers are saved.") in the coding
  screen, with the user menu: they can still stop for good and ask for
  their answers to be deleted.
- **A closed study shows where the unit would be**: blocked, paused (with
  **Check again**), or screened out on a later visit (the end's message,
  and a button to go on to the panel).
- **A time to finish**, where the study has one: told at the start ("Please
  finish by …"), what is left in the user menu ("3 days left"), and "Time's
  up" after it.
- **Asking for deletion** needs ticking "I want my answers deleted".
- **The coding screen follows changes at once**: a block, a pause, new
  units or a new version show without a click, also on the end screen.

### Breaking changes (API)

- **Studies**: `coderKind`, `crowd` and `coderSignup` are gone from
  `GET` and `PUT /study/:id` and from recipes. `join` replaces them
  (`{ "signIn": true, "signup"?: … }` or `{ "signIn": false,
  "participantParam"?: …, "maxCoders"?: … }`): a draft that a deploy
  applies, where a crowd's settings applied when saved. A study also has
  `deployedJoin`. Setting `join` with an API key needs `studies:deploy`.
  The 409 `coder_kind_fixed` is gone.
- **The question about coders who are in**: `PUT /study/:id` turning
  sign-in on answers 409 `existing_coders_choice`, with the change and its
  choices in the body, until the request has `existingCoders` (`keep` or
  `block`). New: `GET /study/:studyId/coder-changes` (`{ join }`).
- **Making a study**: `POST /study` takes `join` and `distribution`
  (`StudyCreateSchema`).
- **A study's security**: `POST /study` and `PUT /study/:id` take
  `security` (`{ stepUp, secondFactor }`), and studies have it. A study's
  sensitive actions answer 403 `step_up_required` only when it asks for
  step-up, and 403 `second_factor_required` when it asks for a second
  factor and the login had none.
- **Distribution**: a distribution is one way (`all`, `own`, `divided`)
  or `{ "mode": "mixed", "divide"?: … }`. The body of
  `PUT /study/:studyId/distribution` is `{ "distribution": … }`; one way
  is refused with 409 `coders_other_way` while coders who are in get
  units another way. `GET` has `inUse`, the ways of the coders who are
  in. `own` is refused where coders don't sign in or can sign up (400; at
  a deploy `distribution_invalid`). `divide` has no `priority`:
  `batchSize` is optional (left out: one batch of all units). `divide`
  has no `until`: a `stop` item in a unit block takes its place (design
  format 7). The deployment status has `fullUnits` and `stoppedUnits`
  beside `completeUnits`.
- **Stop items while coding**: `POST /variables/unit` takes `stop` (the
  stop item's number in its unit block) with the answers above it: a
  save point, answered with `stop: true` when the coder skips the rest. A
  test unit has `ignoresStops`. The results export (format 3) has
  `stops.jsonl`.
- **Coders**: a coder has `joinedBy` (`invited`, `signup`,
  `participant_id`, `public`), `distribution` and `blockedAt` instead of
  `kind`, and `blockMessage` and `access`; `GET /study/:studyId/coders` takes `?signedIn=true|false`
  instead of `?kind=`. New: `POST /study/:studyId/coders/update` (how
  these coders get units, only in a Mixed study, and whether they are
  blocked, with `blockMessage`). `POST /study/:studyId/coders` takes
  `distribution`, required in a Mixed study. Links have `distribution`. `existingCoders: "block"` takes a `blockMessage`. Sessions have
  `joinedBy`, `distribution`, `blocked`, `firstCompleted` and
  `conditionSources`.
- **Deploying**: the plan's `firstDeploy` is a boolean, and it has
  `coderChanges`; `changes` and the pending changes have `join`; a new
  warning `participant_id_unset`.
- **Recruiter page**: 409 `no_link_join` replaces `not_crowd`.
- **Designs** are format 6: an experiment's `draw` is `random` or
  `balanced`, with an optional `param`; `url_param` is gone. A gold
  check's `health` has `message`, `redirectUrl` and `redirectSetting`
  instead of `end`. The top level is a list of blocks: `coder_block`
  (survey questions, Random groups, branches and end items, with an
  optional `label` and `condition`) and `unit_loop`. Random groups always
  list their groups, and a group can get the units of a condition set
  (`options[].units`); `selectsUnits` is gone, and so is the deploy warning
  `conditions_not_listed`. A design of an older format is converted.
  A design file or recipe whose Random groups took their groups from the
  units' `condition_set` without listing them is refused (400): it has no
  units to take them from.
- **Coder API**: `POST /quit` takes no body and returns
  `{ "deletionKey": … }`; `requestDeletion` is gone. New: `POST /deletion`
  with `{ "key": … }`, which needs no session (404
  `deletion_key_invalid`). Starting a session while logged in on a link
  without sign-in answers 409 `anonymous_start` until the request has the
  header `x-anonymous-start: 1`. A blocked coder's requests answer 403
  `coder_blocked`, with the researchers' message, except `GET /session`,
  `POST /quit`, the continue link, devices and `POST /deletion`.
  `GET /session` has `joinedBy`, `access`, `blockMessage` and `goldEnd`.
  A gold unit that ends the session answers `goldEnd` instead of `end`.
- **Limits**: `signInCodersPerStudy`. A researcher adding coders over a
  limit gets 403 `limit_reached`; someone signing up or opening the link
  403 `study_full`.
- **MCP**: `list_studies` gives `join` instead of `coderKind`;
  `list_coders` gives how each coder joined and gets units and whether
  they are blocked; `set_distribution` takes one way or Mixed.

## 0.10.1 (2026-12-07)

### Updating a 0.10.0 server

No migration and no new settings: change `ANNOTINDER_VERSION` to `0.10.1`
and pull (`docs/hosting.md`, "Updating"). Going back to 0.10.0 is possible
as long as no study uses a unit field of type `image`, `audio` or `video`:
0.10.0 doesn't know these types and reads such a study as having no unit
fields at all.

A coder's browser loads images, audio and video from the host in the link,
so that host sees the coder's IP address (as with images before). Mention
this in your privacy statement if studies link to media elsewhere.

### Changes

- **Audio and video in unit layouts.** `$unit.clip::audio` and
  `$unit.clip::video` (or a `::: audio` / `::: video` block) show a player
  for the media file at an `https://` URL in the unit. Nothing is uploaded:
  the files are hosted elsewhere. Clips don't autoplay, and their controls
  don't swipe the card.
- **Unit fields of type `image`, `audio` and `video`**: links to such files.
  A CSV column of https links ending in `.jpg`, `.mp3`, `.mp4` and the like
  is suggested as one; the upload checks that every value is an `https://`
  link. The simple layout puts these fields in the body as a picture or a
  player. API: `POST /units` takes `fields` with the types of new link
  columns.
- **AI assistants**: a help topic, "Working with an AI assistant" (also
  for the assistant, as `annotinder://help/ai-assistant`), linked from the
  keys, the AI policy and the consent page. When a study's AI policy
  refuses a request, the message names the setting that would allow it.
  The Sessions and API keys page shows its sections as cards and makes a
  new API key in a dialog.

## 0.10.0 (2026-12-04)

**Licence: AGPL-3.0 (or later), was MIT.** A server running a changed version
must offer its users that version's source: `ANNOTINDER_SOURCE_URL`, linked
from the About page (default: AnnoTinder's repository).

### Before updating a 0.9.0 server

1. **Take a database dump and keep it** (`docs/hosting.md`, "Backups"). The
   update rewrites every study's coders and designs (migration
   `0002_release_0_10`): going back to 0.9.0 needs that dump.
2. **Change the client at the login provider first** (`docs/hosting.md`,
   "Login provider"). On Keycloak:
   - add `<ANNOTINDER_PUBLIC_URL>/` (with the trailing slash) to **Valid
     post logout redirect URIs**;
   - assign the client scopes `profile` and `offline_access` to the client;
   - set the client's **Client Offline Session Idle** to at least 30 minutes
     and **Client Offline Session Max** to at least 24 hours (at least
     `AUTH_SESSION_IDLE` and `AUTH_SESSION_MAX`);
   - keep `offline_access` in the realm's default roles (it is there by
     default): users need that role.

   For a provider without `offline_access`, set `OIDC_SESSION_CHECK=false`.
3. **Check the proxy** (`docs/hosting.md`, "The HTTPS proxy"):
   - it passes `/.well-known/oauth-*`, `/api/oauth/*` and `/api/mcp` to the
     app (Caddy does). Cloudflare's Bot Fight Mode blocks them: AI
     assistants and the R and Python packages can't connect;
   - it doesn't buffer the live-updates stream (`/api/study/<id>/events`;
     nginx: `proxy_buffering off`, or the `X-Accel-Buffering: no` the server
     sends) and doesn't close it within a minute idle.
4. **Check `ANNOTINDER_TRUST_PROXY`** and **update your privacy statement**:
   the server now stores client IP addresses (in the security log, with
   login sessions and with keys' activity per day). With a wrong
   `ANNOTINDER_TRUST_PROXY` every record has the proxy's address.
   `docs/legal/privacy-statement.md` has the text.
5. **`.env.example` changed**: new optional settings, each with a default
   (`AUTH_SESSION_IDLE`, `AUTH_SESSION_MAX`, `OIDC_SESSION_CHECK`,
   `OIDC_SESSION_CHECK_INTERVAL`, `AUTH_STEP_UP_IDLE`,
   `ANNOTINDER_SECURITY_LOG_DAYS`, `ANNOTINDER_ADMIN_LOG_DAYS`). The admin
   log is no longer kept forever: by default entries go after 730 days, the
   security log's after 365.
6. **`AUTH_STEP_UP_MAX_AGE`**: the 0.9.0 example set it to 600. Remove it
   from `.env` for the new default (an hour), or keep it: an unset
   `AUTH_STEP_UP_IDLE` is then 600 too. An `AUTH_STEP_UP_IDLE` longer than
   `AUTH_STEP_UP_MAX_AGE` keeps the server from starting.
7. **Tell researchers that logins are shorter** (below, "Logins"): everyone
   logs in again more often.
8. **Coder ids of existing studies are personal data.** Coders keep their
   ids, so results from before and after the update match: an expert
   coder's id is their former name or email address, a crowd's coder's id
   their participant id. Such ids show wherever coder ids show: the
   results' `coder` column (also in `coders.csv`, whatever is chosen for
   the details), the API, `$session.coder`, the MCP endpoint's
   `list_coders` and deploy issues. Coders made after the update get random
   ids (`docs/coder-identity.md` §2).
9. **Tell researchers about AI assistants**: after the update every study's
   AI policy is **AI can design and manage**; AI deploying and AI reading
   data (answers, unit data) are off until one of the study's admins turns
   them on (the study's **Settings** → **API and MCP keys**).
10. **Replace `compose.yml`** with the one of `v0.10.0` (`docs/hosting.md`,
    "The files"), in the same folder (the database volume is named after
    it). It no longer needs a checkout of the code: the backup script is in
    the file. It needs Docker Compose 2.23 or newer.

### Breaking changes

0.10 removes and renames some API fields (a coder's `id`, `emails`, the 409
`coder_is_expert`, the deploy code `assignment_invalid`, logout's 204, the
shapes of the admin's studies and log lists; all listed below) without an
`/api/v2`: AnnoTinder is before 1.0 and runs only on pilot servers.

Coders get random ids. A new coder's id (`coder`: the API, `$session.coder`,
every file of the results) is 8 random characters, local to the study, e.g.
`k7m2q9xt`, and says nothing about the person. Names, email addresses and a
crowd's participant ids are columns of their own, personal data, shown only
to who may see them (`docs/coder-identity.md` §2).

For those who run a server:

- **Existing studies are converted when the server starts** (migration
  `0002_release_0_10`): coders keep their ids (see above), which also
  become an expert coder's name or a crowd's coder's participant id, and
  get a pseudonym;
  crowd sessions without a coder get one; designs' `coderParam` becomes
  `participantParam`, and in a crowd's designs (and the study's redirect
  settings) `$session.coder` becomes `$session.participant_id`. A URL
  parameter named `coder_name`, `participant_id`, `email` or `pseudonym`
  (built in now) gets `_param` after its name (its key in links stays). A
  crowd's deletion log gets the deleted participant ids, and expert coders
  who signed in with their address where the study requires it have it
  confirmed. Study exports and design files from 0.9.0 are converted the
  same way when imported; in an expert coders' design from 0.9.0,
  `$session.coder` (the name the researcher gave) becomes
  `$session.coder_name`.
- **Roles**: email domains in roles are lowercase, and of two roles for the
  same target (a domain or everyone, twice on a study) the oldest stays.
- **Scripts that read the database directly**: `coders.id` is gone; `name`,
  `participant_id`, `pseudonym` and `email_verified_at` are new; a coder
  session always has a coder.
- **Images are tagged only with releases and branches**, no longer with
  each commit: a test server on a commit tag moves to a release or a
  branch.

For API and script users:

- **The API names coders by id only.** `GET /study/:id/coders` gives
  `coder`, `kind`, `pseudonym` and the units; `?details=true` also `name`,
  `email`, `emailVerifiedAt` and `participantId` (a role in the study, and
  for an API key the scope `coders:details`). Its pages go by `after=<coder
  id>`; `id` is gone. `POST /study/:id/coders` takes `{ coders: [{ name,
  email? }] }` and returns the new coders with their ids, in the order
  given (409 `coder_exists` for a name, address or participant id taken
  meanwhile); `PATCH /study/:id/coders/:coder` changes `name`, `email` or
  `pseudonym` by id. `POST /study/:id/coders/delete` takes `sessionIds` and
  `coders` (ids; `emails` is gone) and `participantIds: "keep" | "hash"`,
  required where a deleted coder has a participant id (400
  `participant_ids_choice`). The deletion log has `participantId` and
  `participantIdHash`; `POST /study/:id/coders/deletions/search` finds
  pasted participant ids in it. The 409 `coder_is_expert` is gone.
- **The units' `coder_set` holds coder ids.** Uploading a CSV still takes
  what people write: each value is an email address, else a name, else an
  exact coder id, found however it is written (`Anna`, `anna`,
  `anna@uni.nl`: one coder). Recipes (`POST /study/from-recipe`) name their
  coders and `coder_set` by name (`coders: [{ name, email? }]`).
- **API keys have scopes and may expire.** `POST /me/keys` takes `{ label,
  scopes, expiresInDays }`; a key gets 403 `insufficient_scope` for what its
  scopes don't allow (`studies:read`, `studies:create`, `studies:write`,
  `studies:deploy`, `units:read`, `results:read`, `coders:details`;
  `docs/api/researcher.md` "Scopes"). Creating a study (also from an
  example, a recipe or an export) needs `studies:create`; unit texts and
  fields wherever they appear (units, unit versions, previews, a unit with
  its answers) `units:read`; the answers, links and the results export
  `results:read` (its `units.jsonl` has the units' `data` only with
  `units:read` too, and spans in the answers, here and in `GET
  /annotations`, their text); coders' names, email addresses and participant ids
  `coders:details`, also to change an expert coder's name or email
  address; setting a study's `redirectUrls` `studies:deploy`, and an
  imported study comes paused without it. Coders by id and pseudonym,
  sets, progress, agreement and counts of closed answers need only
  `studies:read` (coders' sessions without their coder-level answers and
  `$session` values, which need `results:read`). Errors don't show what a
  key may not see: a unit field's misfit value only with `units:read`,
  another coder's name, address or participant id only with
  `coders:details`. Existing keys get every scope but `coders:details`,
  and no expiry.
- **Access is managed in the web client only**: changing a study's users
  (`PUT /study/:id/users`, also READ and WRITE), listing one's keys (`GET
  /me/keys`) and asking to become a researcher answer an API key 403
  `not_with_api_key`.
- **Keys have an audience.** An API key works on the API. An MCP key (made
  through OAuth for an AI assistant, for the resource `<public URL>/api/mcp`)
  works only through `/api/mcp`: 403 `wrong_audience` elsewhere; the MCP
  endpoint answers an API key 401 `wrong_audience`. Applications that
  connect through OAuth must name the resource (`resource`, RFC 8707; else
  `invalid_target`): `<public URL>/api` gets an API key (e.g. for an R
  package). Such an API key may get `coders:details` (with `results:read`),
  only when the application asks for it and the researcher ticks it on the
  consent page (unticked, with a warning; never asked for by default); an
  MCP key never can (`invalid_scope`). Each resource's metadata lists its
  scopes. A key made through OAuth can only lose scopes and studies when
  edited: asking for more answers 403 `reconnect_required`.
- **A key's scopes in a study are also the study's.** A study's ADMINs set
  which scopes API keys may use there, and its AI policy for MCP keys
  (`PUT /study/:id/key-settings`), so a key may get 403
  `insufficient_scope` in one study for what it may do in another. A key
  limited to studies (`studies` on `POST /me/keys`) gets 404 for other
  studies; with `studies:create` it may create studies, and reaches each
  one it creates.
- **Deploy checks are data.** A refused deploy answers 400 `deploy_invalid`
  with `deployIssues` (`{ code, severity, params, coders?, units? }`;
  coders by their coder id, never by name), and a deploy's `warnings` are
  such issues too, no longer texts. `assignment_invalid` and
  `undeclared_fields` as codes of a refused deploy are gone
  (`undeclared_fields` is an issue's code now).
- **`POST /auth/logout`** answers `200 { redirect: string | null }` instead
  of 204: where the browser goes to end the provider's session, or null.
- **`GET /me`**: `twoFactor.setupUrl` is gone; use `accountUrl` (also in
  `GET /auth/options`).
- **The deletion log**: `GET /study/:id/coders/deletions` answers
  `{ deletions, next? }` instead of an array (entries have an `id`), read
  in pages. `GET /study` and `GET /study/:id/sessions` come newest first.
- **Admin lists**: `GET /admin/studies` and `GET /admin/log` answer
  `{ studies, next? }` and `{ entries, next? }` instead of arrays, read in
  pages with `q`, `limit` and `after`, as `GET /admin/users`
  (`docs/api/admin.md`).

For design files and results:

- **Design format 2.** `participantParam` replaces `coderParam` (the URL
  parameter with a crowd's participant id). `$session.coder` is the coder's
  id; new are `$session.coder_name`, `$session.participant_id`,
  `$session.email` and `$session.pseudonym`. A crowd's return link uses
  `$session.participant_id`. Designs of format 1 (0.9.0's design files,
  recipes, the design API with `formatVersion: 1`) are converted when they
  come in.
- **Results export format 2** (`export_format: 2` in the download's
  `README.txt`, `formatVersion: 2` in the raw export's manifest): `coder`
  in every file is the coder's id, no longer a name, email address or
  participant id. `coders.csv` has `pseudonym` and `kind`, and the name,
  the email address (with `email_verified_at`) and the participant id (or
  its hash) only as chosen when downloading. The raw export's
  `coders.jsonl` has `coder`, `kind`, `pseudonym` and `created`, and
  `name`, `email`, `emailVerifiedAt` and `participantId` for who may see
  them. `deleted_coders.csv` has `participant_id` and
  `participant_id_hash`; ids that looked like email addresses are no longer
  logged as `sha256:<hash>`. Without coders' details, `sessions.csv` and
  `sessions.jsonl` have no email addresses either.

### For researchers

- **Long lists stay fast.** The studies list and the Sessions panel search
  on the server and show more on request (newest first); units, links,
  coders and the deletion log are read a page at a time.

- **AI assistants (MCP)**: connect Claude or another assistant to
  `<server>/api/mcp` (`docs/api/mcp.md`). It reads your studies, creates
  and edits them as drafts (designs, units, sets), and deploys or pauses
  them: deploying shows a dry run first, and happens only after you agree.
  It also follows coding: progress, how often each option was chosen, and
  agreement; where the study's AI settings let it read answers, the units
  coders disagree on and each coder's answers on the units you name; where
  they let it read unit data, the units themselves, also as coders saw
  them. You choose on a consent page what it may do and for 30 or 90
  days, after ticking that you started this connection yourself and
  confirming it's you with a second factor (the page asks for both
  first); the page says who vouches for the assistant, and you choose
  its studies (all, or some). Everything it asks for is ticked but creating
  studies; what it can do in a study is also limited by that study's AI
  policy. It gets an MCP key you can narrow or revoke. It never sees
  coders' names, email addresses or participant ids: coders only by their
  coder id and pseudonym.
- **The R and Python packages connect through OAuth** with client ids
  built into the server (`annotinder-r`, `annotinder-python`): API keys
  only, sent back only to your own computer. The consent page first asks
  you to confirm, with a checkbox, that you started this yourself with the
  official package (`annotinderr` for R, `annotinder` for Python), then
  shows the package's name and logo. Every other client gets that step by
  the name it states, and the server refuses to allow any client without
  the confirmation.
- **Answers, units and unit versions by unit**: `GET /annotations`, `GET
  /unit-versions` and `GET /units/page` take `units` (your unit ids) and
  the first two `unitVersions` (as answers give them), each repeated per
  value (`?units=news-02&units=news-05`), for the answers on or the text of
  some units without reading them all.
- **Sessions and API keys**: a page (from the account menu) with
  - the browsers you are logged in on (which browser, the address it
    logged in from, when you logged in and were last active), to end any
    of them or all others at once;
  - your API and MCP keys, which were in a dialog before. Keys have scopes
    (what the key may do), may be limited to some studies (a key limited
    to studies also reaches the ones it creates), have an expiry, and say
    which assistant they were made for (MCP keys). **Edit** changes a
    key's scopes and studies (a key made through OAuth only loses them).
    Each key shows how much it was used on each of the last 7 days
    (requests, and how many changed something) and the address it was last
    used from (`GET /me/keys`: `usage`, `lastAddress`);
  - **Recent account activity**: your logins (browser, second factor,
    address), keys made, changed and revoked, and sensitive actions of the
    last 90 days, in plain words, so you notice what you didn't do (`GET
    /me/activity`).

  Creating and revoking keys needs a login with a second factor: without
  one, the page says so and where to set one up, instead of sending you
  back to the login provider again and again. A step-up login that didn't
  work says why. A study's ADMINs see the keys that reach the study, with
  their counts of use, not where they were used from.
- **API and MCP keys in study settings** (ADMIN): which scopes API keys
  may use in the study at most, and the study's **AI policy** for AI
  assistants: **No AI** (assistants don't see the study), **AI can design
  and manage** (the default, also for a study an assistant creates) or
  **AI can also deploy and pause**, and on their own **AI can read
  answers** and **AI can read unit data**. Coders' personal data is never
  for AI. Deploying and each kind of data need an admin to confirm a
  statement and to log in with a second factor recently, as does letting
  API keys use more scopes; the page shows who allowed each and when, and
  the security log records it. A study export doesn't take the AI policy
  along.
- **Logins**: a login ends after 30 minutes without activity and 24 hours
  after it began, instead of 14 days after its last use. Typing, clicking
  and changes count as activity; pages that refresh on their own don't.
  When a login ends during work, the page stays and offers to log in
  again; unsaved design edits are kept. Sensitive actions (API keys,
  deleting data, admin changes, letting AI deploy or read data) work for
  an hour after a login with a second factor, as long as at most 15
  minutes passed since that login or the last sensitive action; the
  account menu shows how many minutes are left. A step-up login always
  asks the provider for a new login.
- **Account settings**: the account menu shows your name (from the login
  provider) above your email address, and always links to the provider's
  account page (password, second factor, other devices). The admin's user
  list and a study's Team list show names too.
- **Questions in AnnoTinder's own dialogs**: confirming a deletion, a
  revoke or another step opens a dialog in the app, not the browser's.
- **Live updates**: a study's pages update by themselves when it changes
  elsewhere: a colleague in another browser, a script with an API key, an
  AI assistant, or coders answering (their progress, at most every 5
  seconds). The pages no longer refresh every 10 or 30 seconds. The
  Results page marks its views out of date and keeps its Refresh button. An
  open design without unsaved edits shows a colleague's save; with unsaved
  edits it keeps them, and saving asks what to do, as before. Scripts can
  follow a study too: `GET /api/study/<id>/events`
  (`docs/api/researcher.md`).
- **Who else is active**: the study's header shows who else is at work in
  the study and on which page ("Anna · Design"; the tooltip says since
  when). Someone who stops typing and clicking for 90 seconds, or closes
  their last tab of the study, is no longer shown.
- **The design editor says when someone saved**: a colleague's newer save
  shows at the top of the editor right away. With unsaved changes: "Anna
  saved a newer version at 10:42. Your unsaved changes are kept; when you
  save you choose whose to keep." Without: "Updated with Anna's changes
  from 10:42". It also says who else is on the Design page.
- **The study's history** on the Overview: who changed what, and how (the
  web, an API key, an AI assistant): designs saved, units uploaded, coders
  added or deleted, deploys, pauses, who has access, what keys may do, the
  AI policy, and more; counts, never contents. Everyone with a role in the
  study sees it (`GET /study/:id/history`; live updates send `history`),
  and a study export takes it along without who did it.
- **The deploy history** says who deployed each version, and how (the web,
  an API key, an AI assistant).
- **Coders have names you can change** and a **pseudonym** ("fast blue
  heron"), also changeable, and made from the name or email address if you
  like (`k***s@uni.nl`). The Coders, Units, Links, Results and Preview
  pages show coders as `[id] name` (or email address, participant id,
  pseudonym, whichever they have and you may see). **Add coders** takes
  names; with "these are email addresses" the address is what the coder
  signs in with, and a shortened form of it their name.
- **Confirmed email addresses**: an expert coder's address counts as
  confirmed once they sign in with it where the study requires sign-in;
  changing the address makes it unconfirmed again. The Coders page says
  "confirmed" or "not confirmed" next to each address.
- **Downloading results** asks per detail of the coders (name, email
  address, participant id) whether it goes along, with no default: include
  or leave out, a participant id also as its SHA-256 hash, to match it with
  the panel's. The browser remembers your choice per study. The README says
  how the hash is made (with R and Python).
- **Deleting coders** asks what the deletion log keeps of their participant
  ids (the ids, or only their hash), and lists them to copy for the panel.
  **Delete all requests** deletes every open deletion request at once. The
  deletion log can be searched by pasted participant ids.
- **Uploading units whose `coder_set` names new coders** offers to add them
  as expert coders, by name, or as email addresses (to sign in with).
- Script conditions list the coders they name, and offer
  `$session.coder is <name>`.
- **Exporting a whole study** takes the coders as they are (names, the
  email addresses you gave, participant ids); only the addresses coders
  signed in with for themselves stay out unless the deployed design
  requires sign-in.
- **Examples**: up-to-date texts; the list of examples shows one line each,
  and the chosen one with its description.

### For coders

- **Sign in with another account** (when the signed-in account has no
  access to the study) now also logs out at the login provider, so it
  doesn't sign the same account in again, and comes back to the study.
- Coders who signed in keep coding when their login ends.

### For those who run a server

- **One database migration** (`0002_release_0_10`), applied at start. A
  0.9.0 database becomes:
  - **API keys**: every scope but `coders:details` (`studies:read`,
    `studies:create`, `studies:write`, `studies:deploy`, `units:read`,
    `results:read`), the audience API, no expiry, no limit to studies;
  - **studies**: API keys may use every scope there; the AI policy is
    "AI can design and manage" (`ai_level` `design`, `ai_data` empty), so
    AI deploying and reading data are off until an admin allows them;
  - **coders and designs**: converted as under "Breaking changes" (coders
    keep their ids and get names or participant ids and pseudonyms; crowd
    sessions without a coder get one; designs become format 2);
  - **roles**: email domains lowercase; of duplicate roles the oldest stays.

  New in the schema: login sessions keep the provider's tokens
  (encrypted), the browser, the client address, the last activity and the
  step-up; users get a name; API keys get scopes, an expiry, an audience,
  the client they were made for and the studies they are limited to, with
  tables for OAuth clients and requests; deploys record who deployed and
  how; studies get the scopes keys may use there and an AI policy
  (`ai_level`, `ai_data`, and who allowed what in `study_ai_consents`);
  the study's history (`study_changes`), keys' activity per day
  (`api_key_usage`) and client addresses in the security log.
- **Logs are kept for a set time** (`docs/security.md` §7): the hourly
  sweep deletes the security log after `ANNOTINDER_SECURITY_LOG_DAYS`
  (default 365), the admin log after `ANNOTINDER_ADMIN_LOG_DAYS` (default
  730) and keys' activity after 90 days. A value that isn't a positive
  number of days keeps the server from starting.
- **Client addresses are stored**: in the security log, with login sessions
  and as a key's last address per day, kept as long as those records, for
  the security of accounts. They come from `ANNOTINDER_TRUST_PROXY`, as
  for the rate limits: with a wrong value every record has the proxy's
  address. Mention them in your privacy statement
  (`docs/legal/privacy-statement.md` has the text). Coders' addresses are
  still not stored.
- **Keys' last use** (`api_keys.last_used`) is written at most once a
  minute per key, with its counts, instead of at every request.
- **The session check** (the lab's Authentication standard): AnnoTinder
  asks for the scopes `openid email profile offline_access`, and keeps the
  provider's refresh token with the session, encrypted with a key derived
  from `ANNOTINDER_SECRET`. While a session is used, the server refreshes it
  every 5 minutes (`OIDC_SESSION_CHECK_INTERVAL`): a session ended at the
  provider (a user disabled, a device signed out in the account settings)
  ends in AnnoTinder too, and the user's email address (only when the
  provider confirms it) and name are updated. When AnnoTinder's session
  ends, the token is revoked at the provider. Without `offline_access`:
  `OIDC_SESSION_CHECK=false` (a hardening warning says so). Changing
  `ANNOTINDER_SECRET` now also logs researchers out. Sessions from 0.9.0
  log out at AnnoTinder only, aren't checked with the provider, and show
  as "Unknown browser".
- **Logging out ends the login provider's session too** (OpenID Connect
  RP-Initiated Logout), when the provider publishes an
  `end_session_endpoint` (Keycloak does), so the next login asks again.
  This also logs the user out of other applications in that browser that
  share the provider's session.
- **Login limits** (the times under "For researchers", "Logins"):
  `AUTH_SESSION_IDLE` (default 1800) and `AUTH_SESSION_MAX` (default
  86400), in seconds; `AUTH_STEP_UP_MAX_AGE` (default 3600, was 600) and
  the new `AUTH_STEP_UP_IDLE` (default 900, or `AUTH_STEP_UP_MAX_AGE` if
  that is shorter). The session cookie is sent once, at login. Coders sign
  in only with a confirmed address (unless
  `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`).
- **New endpoints** for the client: `POST /api/auth/activity` (the user is
  at work), and `GET /me/sessions`, `DELETE /me/sessions/:id` and `POST
  /me/sessions/end-others` (web sessions only; `security_log`:
  `session_ended_by_user`). `POST /api/auth/activity` and `POST
  /api/auth/logout` are rate-limited as the researcher API, per address.
- **AI assistants**: the server is a small OAuth authorization server for
  its MCP endpoint: `/.well-known/oauth-protected-resource/api/mcp`,
  `/.well-known/oauth-authorization-server`, `/api/oauth/*` and `/api/mcp`,
  with their own rate limits (`docs/security.md` §3). The proxy must pass
  them to the app (Caddy does); Cloudflare's Bot Fight Mode blocks them.
  Client metadata documents are fetched from public addresses only,
  checked at the connection itself. Assistants that registered themselves
  and got no key within a week are deleted. The image copies the help
  topics and the glossary for assistants to read (`ANNOTINDER_GUIDE_DIR`).
  The MCP endpoint has no setting to turn it off: an assistant can do only
  what a key of the researcher who allowed it may.
- **Live updates** keep a request open per study page (Server-Sent Events,
  a keep-alive comment every 25 seconds). Caddy and Cloudflare pass it as
  is; a proxy must not buffer it nor close it within a minute idle
  (`docs/hosting.md`, "The HTTPS proxy").
- **Images**: untagged images older than 30 days are deleted weekly;
  releases are kept.
- The smoke test also checks the OAuth metadata and that `/api/mcp` asks
  for a key.
- **Server admin**: the Users, Studies and Log pages read a page at a time
  and have a search box (the admin API: "Breaking changes"); the open
  requests are the oldest 200. **Add user** (in 0.9.0: Invite) gives an
  email address a role at its first login; no email is sent: tell them
  yourself.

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
