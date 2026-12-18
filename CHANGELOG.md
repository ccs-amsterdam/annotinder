# Changelog

What changed for the people who use AnnoTinder: researchers, coders and
those who run a server. Server, client and contracts are released together
under one version.

## 0.11.0 (unreleased)

### For those who run a server

- **A 0.9.0 server updates straight to this release.** 0.10.0 doesn't start
  on a 0.9.0 database (it runs the first migration again); this release
  applies the migrations of 0.10 and 0.11 to it.
- What changes for running studies, and how to try the update on a copy
  of the database first: `docs/plans/pilot-upgrade-0.11.md`.
- **Every study becomes a team or a crowd** (migrations `0004_joining`,
  `0006_link_ways` and `0010_team_or_crowd`). An expert study becomes a
  team (its coders sign in), as does a study with expert coders or with
  them in its latest design; a crowd study stays a crowd (with its
  participant id parameter and maximum of coders); expert coders become
  coders "added by you", a crowd's coders ones who came by the link. Each
  study has one way of getting units, of its kind's: a team's coders get
  their own units or units divided automatically, a crowd's all units or
  divided ones. A team's coders who came by a link keep their answers but
  are blocked; each study keeps one active link. No coder, session or
  answer is deleted.
- **Random groups that selected units become group sets of the units**
  (data steps `0005_condition_groups` and `0012_group_sets`), in the draft
  and the deployed units, keeping each coder's group; `condition_set`
  goes. Migration `0012_crowd_groups` adds how a crowd's coders are
  balanced over its group sets (`group_balance`), and makes a crowd's individual links always need the
  participant id: a crowd where it was optional gets a single link.
- **Pseudonyms become pseudo-IDs** (migration `0013_coder_pseudo_id`, data
  step `0013_pseudo_id`): `coders.pseudonym` is `pseudo_id`, the coders'
  details from the link are `url_details`, and `$session.pseudonym` in
  return links is `$session.pseudo_id` (a URL parameter named `pseudo_id`
  is renamed, with its sessions' values).
- **URL parameters become design variables** (data step
  `0017_url_param_variables`): return links read `$var.<name>.value`, and
  a URL parameter renamed because an item has its name takes its
  sessions' values along. Studies made before count as set up on the
  Coders page (migration `0017_coders_setup`).
- **The Coders setup is deployed** (migration `0019_deployed_coders_setup`):
  each deployment gets its study's most coders, participant id and self
  sign-up, so running studies don't change; from then on changing them is
  a draft that a deploy applies.
- **Units taken out of the draft are removed units** (migration
  `0018_removed_units`): each keeps its latest version as its content, so
  it can be restored from the Units page.
- **"Until coders agree" becomes a "Stop unit if" item** (migration and
  data step `0008_until_to_stop_items`) at the end of each unit block that
  asks the agreement question, in the latest and the deployed design
  (reason `agreed`). The agreeing coders become the least coders per unit.
- **New columns**: what a blocked coder is told (`0005_block_message`),
  the studies' time to finish (`0007_time_to_finish`: `finish_minutes`,
  `finish_by`), what a study's sensitive actions need (`0009_study_security`:
  `step_up`, `second_factor`; studies made before keep needing a recent
  login, new ones need neither unless chosen) and a coder's own most units
  (`0011_coder_max_units`). A data step (`0006_divide_without_priority`)
  takes the order out of stored numbers of units that still need coders:
  random ones lose it, batches keep their batch size.
- **Deployed designs are brought to format 14 at the start**; nothing needs
  a redeploy.
- **A new limit, `signInCodersPerStudy`**, in plans and users' own limits:
  the most coders who sign in a study can have (added by its researchers).
  `codersPerStudy` still counts all coders. No limit unless set.
- **Live updates for coders**: every open coding screen keeps one
  connection open (`GET /api/d/<study>/events`). `ANNOTINDER_CODER_STREAMS`
  (optional, in `.env.example`) caps them (default 5,000). A proxy in
  front must allow that many connections: nginx needs a higher
  `worker_connections`, Caddy has no limit (`docs/hosting.md`).
  `pnpm bench streams` and `pnpm bench streams-5000` measure them.
- **The second factor is needed only for server admin access**, and in
  a study that asks for it. Sensitive actions of an account (API keys,
  deleting it) need a recent login, without a second factor: the
  researcher signs in again; those in a study need what the study asks.
  `AUTH_INSECURE_DISABLE_2FA` turns off the second factor for admin access
  and for studies.
- **A team's coders are linked to accounts** (migration
  `0015_coder_accounts`): each coder with an address is linked to the
  account of that address (the most recently active one), else to a new
  invitation (shadow user) its owner's first login takes over. Coders
  sign in by account from then on, not by the address the login has.
  Invitations made only for coders don't show in the admins' list of
  users, and go when their coder does.
- **Personal links of coders without an address become claim links**
  (migrations `0003_release_0_11` and `0015_coder_accounts`): a coder
  linked to no account whose personal link wasn't revoked opens their old
  link, signs in, presses **Join** and goes on with their answers. It works
  once, for 90 days after the update; a claim link made later replaces it.
  The database keeps only its hash. Such a coder can also go on from the
  device they coded on: it asks them to sign in and join.
- **The log says what the update did** at the start: the migrations
  applied (and how many in all) and the data steps that ran.
- **Joining, connections and the contact person** (migration
  `0016_connections`): a team's coder who started a session joined at its
  start (`coders.joined_at`); the others join on the join screen. The
  people of each team study are connected (`connections`: each joined
  coder with an account and the study's researchers, the researchers
  among themselves). Each study's contact person (`contact_user_id`) is
  its creator, or its first admin; a crowd shows them to coders
  (`show_contact`) only once turned on.
- **Gold units become check units** (migration `0014_check_units`): the
  units' `gold` test sets are named `check`, sessions that a check ended
  keep it, and each unit served so far gets the kind its test set has.

### For researchers

#### A team or a crowd

- **Making a study asks who its coders are**: **a team** (expert coders
  in 0.10) or **a crowd**, which can't change later. A team's coders are
  the ones you add by email address; they sign in, and find the study on
  their **Code** page. A crowd takes part by the study's link, optionally
  with a participant id. The Coders page says it in one line ("Coders: a
  team: coders sign in · Contact person in Settings").
- **Copy a study** (the "⋯" menu of a study in the studies list): its
  design, its units or both, into a new study, which can be of the other
  kind. Coders, answers and settings stay with the original.
- **Settings › Coders** has a **contact person**, one of the study's
  people (at first who made it), whose name and address coders see on a team's join screen,
  when their link was used on another device and when the study is closed
  to them; a crowd only with **Show the contact person to coders**. It
  applies when saved. Taking away the contact person's role asks to choose
  another first.
- **Connections** (the account menu): the people you did team studies
  with, with their name and address while you may see them, the studies
  you share and your own private tags to find them again. **Add coders**
  and **Who has access** suggest them while you type, marked _known_.
- **A signed-in person on a crowd's link** takes part anonymously,
  after a notice: the session isn't linked to their account.
- **Your own study's link** asks first: "You're a researcher on this
  study", with **Join as a coder** or **Preview**.
- **Security per study.** A study's sensitive actions (exporting or
  deleting it, deleting answers or coders' data, changing its team,
  letting keys or AI assistants do more) ask what the study says: signing
  in again, a second factor, both, or neither. A new study asks for
  neither; **Extra security for sensitive actions** in the new-study
  dialog asks for both. The study's admins change it in **Settings** ›
  **Security**; turning a part off asks for it once more. Studies made
  before ask you to sign in again, as they did. Sensitive actions of your
  account (API keys, deleting it) ask you to sign in again, without a
  second factor; only managing the server needs one.

#### How coders get units

- **The Coders page has a setup**, chosen once in a dialog and shown as
  a summary (**Set up**, then **Change setup**): who can join a team, the
  most coders (of a team: coders who sign in), how coders get units and a
  crowd's unit groups and way of taking part. At the top, the study's
  link to copy, with its status. A study not set up deploys with its
  kind's default, and a warning. All of the setup is a draft: coders and
  links get it when you deploy.
- **How coders get units is in the Coders page's setup**, one way for the whole
  study: a team **I assign them** (the default) or **Automatically divide
  units**; a crowd **Everyone codes all units** (the default) or
  **Automatically divide units** (was "Divided from a shared queue"). It
  can change while the study runs; a deploy applies it, for every coder.
- **A team: I assign them.** A table counts the units by their number of
  coders (unassigned, assigned, done) and the test units per kind; the
  setup's **Max coders per unit** caps them. Each coder's **Uncoded** has
  a popover that sets it (a number, **Remove all**, **Max**), and **Distribute units over the selected
  coders** divides units evenly or to who has fewest uncoded. Changes stay a draft until
  **Save**, shown as +n/−n; leaving the page asks to save them. Switching
  to **Automatically divide units** says what it does, and keeps only the
  units each coder coded. The form **A set per coder** is gone.
- **Import assignments…** on **Coders** (a team that assigns its units):
  a CSV file with `id`, `email` and optionally `order` replaces the coder
  set; addresses without a coder can be added there.
- **Automatically divide units**: its numbers are in the setup, each
  with a help icon, and can change while the study runs; the Coders page
  shows their progress (how many units have their least coders, and the
  most). It
  starts with one coder per unit. **Set a custom max…** gives a team's
  selected coders their own most units (the **Max units** column). A
  deploy that finds the numbers wrong points to the Coders page.
- **A crowd's setup asks three questions.** **Assign coders to
  unit groups?**: make the groups from a column of the units or with
  **Make groups** (**Assign groups…**); each coder gets a
  group in each group set at their first unit block, balanced by places,
  and codes its units. Several group sets can be balanced each on its own
  or by their combinations; a group filters the coders table; the design
  reads a coder's group as `$coder.groups.<group set>`; a group set can
  be deleted while the design doesn't read it. **How are units
  divided?**: everyone all units, or divided automatically (within their
  group). **How do coders take part?**: individual links with a
  participant id (a link without it doesn't work), or a single link.
- **Random groups list every group, and never choose units**: unit groups
  do.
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
- **Units that still need coders count every coding of a unit**, whoever
  made it and however they got the unit.

#### Units and sets

- **Set columns are not unit data.** A column of JSON objects in an
  uploaded file is a set column (type **set column**): `{"pre": 1}` (a
  position), `{"overlap": null}`, empty for none, named `coder_set`,
  `part_set`, `test_set` or a group set the study has. It sets the
  uploaded units' sets there. Every other column is data, whatever its
  name (`coder_set`, `answer_<question>` and the like are ordinary
  names). Uploading picks the id column from a list, with **Make random
  ids**, and per column a field the study has or a new one, with its
  type. A column is suggested as a number only if every value reads back
  as written (`007` stays text); a cell that starts with `[` is a list.
- **Sets are made from a column** on **Units** (**Create special set…**
  → **From a column**): each value names a unit's sets (`x`,
  `["x","y"]`, `{"x": 1}` with a position), and the column leaves the
  units' data: it is a set column (not while the design uses it). The
  design reads no sets. After an upload with a column of other values
  named like a set, the page offers this.
- **The Units page filters the units** by their columns (a value, a text
  in it, a range of numbers), next to the sets.
- **Coded units can be removed**: **Remove…** on the Units page takes a
  coded or deployed unit out of the study from the next deploy (no coder
  gets it, and it counts for no one's units or progress); its answers
  stay. Removed units are listed under **Removed**, where **Restore** brings
  them back with their last content (not their sets) from the next deploy;
  uploading one again also restores it. A selection of both deletes the
  uncoded units and removes the others, after one question. Pending
  changes and the deploy history say how many units are removed and
  restored, and the download's units.csv has a `removed` column.
- **One dialog divides units**: **Distribute units over coders** (a
  team), **Make groups** (a crowd) and **Split into parts**, in
  **Create special set…** on **Units**. It takes all units, the selected
  ones, the filter's or those without a value, optionally ordered by
  columns (the sets keep that order) and stratified by columns (each
  coder, group or part gets the same mix). It replaces the part set
  panel, the random division in **Assign groups…** and the popover of
  **Distribute units over the selected coders** on **Coders**, which
  opens it too (the changes save at once; **Uncoded** changes stay a draft).
- **The order of a coder's units** comes from the first set with
  positions: the part set, then the group sets, then the coder set; with
  none, the units' order.
- **A unit version holds the fields the design uses**: changing another
  column makes no new version; a design that starts using a column makes
  new versions of the units with a value in it.
- **A deploy warns when a unit field's type doesn't fit its use**: options
  from a field that isn't a list, spans in one that isn't text, `::image`
  (`::audio`, `::video`) on one that isn't that kind or text.
- The data download (format 3) has the deployed set columns in
  `units.csv`, as set cells: uploaded again, they make the same sets.
  `annotations.csv` has `unit_assigned`: whether the coder would get the
  unit now.

#### The coders

- **Coders sign in with their account.** Adding a coder by address links
  them to the account of that address (or to the address, until its
  owner first logs in); changing the address links them to the new one.
  A coder whose account changes its address at the login provider stays
  the same coder.
- **Coders join a team's study**: added coders are _Invited_ until they
  sign in and press **Join**, after seeing the study's researchers; they
  can leave it later (_Left_), and ask for their data to be deleted.
- **Claim links**: **Copy claim link…** in the menu of a coder without an
  account gives a link that makes whoever signs in through it and presses
  **Join** that coder.
  It works once, for 30 days. Deploying warns of a team's coders who
  aren't linked yet (it used to refuse coders without an address).
- **Anyone with the link can join** (the Coders page's setup, a team): whoever
  signs in on the link and presses **Join** becomes a coder (_Signed up_), optionally only
  with an address at one domain, up to the most coders, which now counts
  all of a team's coders.
- **The Coders page starts simple**: once coders are in, one line says how
  many, and how many can still continue.
- **Pseudonyms are called pseudo-IDs**: the **Pseudo-ID** column,
  `pseudo_id` in `coders.csv`, and `$session.pseudo_id` in the design. A
  crowd's new coder with a participant id gets it as their pseudo-ID;
  existing coders keep theirs. Changing a pseudo-ID warns that analyses
  made with the old one can break.
- **A participant id can be marked personal data** (**The participant id
  is personal data** in the Coders page's setup), for ids that tell who someone
  is: new coders then get a random pseudo-ID, and the participant id is
  shown only to who may see coders' personal data.
- **URL parameters are a crowd's, and design variables**: `$var.<name>.value`
  (with a list of values also `.label`), in the editor's pickers, in one
  namespace with questions and Random groups; `$session` has only the
  built-in values. A team's study has no URL parameters.
- **A crowd's URL parameter can be a coder detail** (**Use** in the
  Study entry): kept with the coder, shown in **Edit…** and as
  `detail.<name>` in `coders.csv`, not usable in the design. **Personal
  data** (on by default) shows it only to who may see coders' personal
  data, and in a download only when chosen.
- **The Coders page has no Sessions tab.** The coders table shows each
  coder's **Last session** (or **Coding now**, while they have the coding
  screen open); **Sessions…** in a coder's menu lists their sessions.
  Deletion requests, **Reset answers…** and **Delete a coder's data…** are
  under **Coders' data** at the bottom, with a notice at the top when
  coders ask for deletion.
- **Blocking a coder** (the Coders table): they can't continue, their
  answers stay; it can be undone. You write what they see (it starts with
  a default text).
- **An Access column** in the Coders table: Open, Finished, Screened out,
  Blocked, Paused or Time's up.
- **The Coders table: a menu per coder, and several coders at once.** Each
  coder's actions (edit, sessions, give units, block or unblock, delete)
  are in a menu: the "⋯" button, a right-click on the row, Shift+F10 or
  the menu key. Tick coders (Shift-click for a range, Ctrl- or Cmd-click
  for one, a long press on a phone) to block, unblock or delete them all
  at once from the bar above the table; Escape clears the selection.
- **Giving a coder's units to other coders** takes a unit that is also in
  other coders' sets out of this coder's set only: the
  others keep it, and the dialog says who ("Also in: bob").
- **Recruiter page.** A crowd's study can have a read-only page for whoever
  recruits its participants (a panel company, a research assistant),
  reached by a secret address without signing in: the public title, the
  link and its URL parameters, where participants are sent at the end, and
  how many started, completed, were screened out or stopped. Made, given a
  new address or turned off from **Recruiter page** next to the link on
  **Coders**.

#### The design

- **The Design page is called Questions.** The navigation: Overview,
  Units, Questions, Coders, then Deploy, Results and Settings. Its
  address stays `/design`.
- **Plainer words in the design editor, the help and the guide.** A unit
  loop is a **Unit block**, a question outside it a **Survey question**
  and inside it an **Annotation question**, an **If/else
  branch**, an experiment **Random groups**, an end item **End here**, a
  layout **How the unit looks**, and overlap units **Units everyone
  codes**. The design format (JSON) keeps its names.
- **The design is a list of blocks**: coder blocks (survey questions and
  Random groups, optionally with a label and a condition) and unit
  blocks. Existing designs are converted: their survey questions go in
  coder blocks, and **If/else branch** around unit questions becomes
  the condition of the blocks inside it (its else part: the opposite
  condition).
- **The Questions editor shows the blocks.** A row's menu lists what
  fits there to add right away: **Add inside** a block or a branch (and
  the Start row's blocks), **Add below** an item (each with an ↑
  button that inserts it above instead), and on a block **New block
  below** (↑ the same); a line in the tree shows where it goes. A branch's else part (its row **ELSE**, as
  the branch's row starts with a bold **IF**) is begun with the **Else**
  switch in its form. A unit block's items are on a line of
  their own that forks off at a repeat knot. Each block folds and sums itself up; a
  study opens with its blocks folded, and the editor remembers which are
  open while the tab is open. Items move within their block or to another
  block of the same kind; blocks move whole. A block's condition (**Only
  for some coders**) is in its form. A unit block's **Units** lists the
  kinds of units the study has (normal, units everyone codes, practice,
  check), each ticked, and can be added before there are units. The
  selection only deletes.
- **The same menus and selection in the design tree, the options of a
  question, the units and the links.** Each item, option, unit and link
  has a "⋯" menu (also a right-click, Shift+F10 or the menu key) with its
  actions; the old buttons on the rows are in it. Design items and
  options get **Move up** and **Move down** and a drag handle; tick items,
  options or units to act on several at once from the bar above the
  list: move or delete items, remove options, and reset, delete or put
  units in a set. Units can be deleted several at once.
- **Stop unit if**: a new item in a unit block stops a unit early when
  coders' answers say so: "3 coders gave the same answer to sentiment",
  "1 coder answered relevant = no", or both. Its form starts with for whom
  (the coder's group, the default, which without group sets is everyone;
  everyone; or only this coder: then the coder skips the unit in their
  later unit blocks) and in which unit blocks (every one, the default, or
  this one); then its rules and a reason (kept in the results). It is its
  own condition, directly in the unit block. When a coder gets
  to it, the answers so far are saved; when the rules hold, the coder skips the rest of the
  unit and new coders don't get it. A changed answer can bring a unit
  back. It replaces "until coders agree" in Units that still need
  coders: existing rules become stop items. Test units never stop. The
  results export has `stops.jsonl`, the units table a `stopped` column.
- **Random groups in a unit block** give each unit a coder gets a
  condition, drawn at random (by weight) when the coder gets it, and read
  as `$var.<name>` in that block.
- **Random groups: a URL parameter can set the condition** of Random
  groups drawn at random or balanced; a coder whose link carries no value is
  drawn one. "Condition from a URL parameter" as a way of drawing is gone:
  such Random groups become balanced ones with the parameter, where a link
  without a value was refused.
- **Balanced Random groups count only coders who take a place**: still
  coding, or completed. Coders who stopped, were screened out, blocked or
  ran out of time free their place.
- **One kind of help icon.** Every help icon opens a short explanation;
  where the help has more, it ends with **More in help**.

#### Running the study

- **No Links page.** The study's one link is at the top of **Coders**:
  **Copy link**, its status, and its menu (**New link…**, **Revoke…**,
  **Reopen**, **Earlier links**); a crowd's also has **Link with values…**
  and **Recruiter page**. Before the first deploy a line says deploying
  makes it.
- **The Deploy page says how coders join** under "The study is live": a
  crowd's link to share, with the participant id or URL parameters it
  must carry; a team's Code page or the link; with **More on the Coders
  page**.
- **Deploy changes.** While changes wait, the menu's **Deploy** is a
  filled **Deploy changes** button (hover: what waits; a red dot: what
  blocks the deploy). The banner at the top of pages is gone; the first
  draft in a browser session shows "Saved as draft. Deploy to apply."

- **Time to finish**: a new card in Settings, **Time limits**, holds a
  time after starting (for example 3 days) and/or a date to finish before,
  next to the reopen time. After it, coders who haven't completed see
  "Time's up"; their answers stay. The Coders page shows them as _Time's
  up_. Going back after finishing ends at the time to finish at the latest.
- **Finished sessions close after three hours** in a new study, was a
  day (**When coders finish** in the study's **Settings**; the first deploy
  of a crowd's study recommends it). Existing studies keep their setting.
- **Results**: sessions and coders have `joined_by` and `coder_blocked`;
  sessions have `first_completed` (it stays when a coder reopens a
  finished session, so later answers can be told apart); Random groups
  have `<name>.assigned`: `link` or `drawn`.
- **A deploy warns** when a return link uses the participant id and the
  study's link carries none, and stops on group sets the design reads but
  the units don't have, and on group sets or coder details in a team.

#### Test units and right answers

- **Gold units are check units**, in the editor, the Units page, the
  results and the API.
- **Test units can be assigned at any time.** **Assign test units** (or
  **Reassign test units**) on a team's Coders page, and **Create special
  set…** → **Test set** on the Units page, take the units with the most
  coders. A unit's menu on the Units page has **Kind…** (normal, units
  everyone codes, practice or check; also for the selected units) and, on
  a practice or check unit, **Right answers…**. For handing out, a test
  unit is for all coders; one that becomes a normal unit keeps the coders
  who coded it, also past the coders per unit.
- **Practice units come before the coding units** unless the unit
  block says otherwise. Existing unit blocks keep their placement.
- **A check has its own end**: under **At 0: screened out**, a message
  and where to send coders, as **End here** has them. An upgraded gold check that
  named an end item gets that item's message and redirect; the end item
  stays.
- **Right answers are in a column of any name**: a practice or check
  question names the column with its right answers. A practice question
  has its own message when wrong, a template that can use any unit value
  (e.g. `$unit.why`). Designs that used `answer_<question>` and
  `feedback_<question>` keep those columns.
- **Each annotation says the kind its unit had when the coder got it**:
  `unit_kind` in `annotations.csv` (`practice`, `check`, `overlap`,
  `none`), `unitKind` in the API. For answers from before, whose unit
  wasn't recorded as handed out, it is the unit's test set now.
- **Deploying warns when the design shows a right-answer column**: coders
  would get it with every unit.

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
  and a button to go on to the panel), with the study's contact person
  where it shows one.
- **A link used on another device** says so, with how to continue on your
  own device and the study's contact person.
- **Joining a team's study**: the first time, a join screen shows the
  study and its researchers: "To join, you and the researchers will see
  each other's name and email address.", with **Join** and **Not now**
  (nothing is stored). The same with a claim link, and on a device
  with a session of a coder the researchers haven't linked to an account
  ("Sign in to go on"). A new coder whose
  units are assigned by the researchers sees "You've joined. The
  researchers haven't given you units yet."
- **The Code page has tabs**: **Team studies** (with their researchers,
  **Leave** and **Leave and ask to delete my data**), **Crowd studies**
  ("Studies you took part in anonymously on this device") and **Team
  settings**: whether researchers you've worked with see your name and
  address while you share a team study (the default) or always, and the
  researchers you know.
- **In an anonymous study** a signed-in person is told so first: "This is
  an anonymous study: your account details stay hidden in it."
- **A time to finish**, where the study has one: told at the start ("Please
  finish by …"), what is left in the user menu ("3 days left"), and "Time's
  up" after it.
- **Asking for deletion** needs ticking "I want my answers deleted".
- **The coding screen follows changes at once**: a block, a pause, new
  units or a new version show without a click, also on the end screen.

### Breaking changes (API)

- **Sets are no unit fields**: the field types `set`, `test_set` and
  `group` are gone (designs drop such fields on upgrade), and a field may
  have any name: `answer_` and `feedback_` are no longer reserved.
  A unit's `sets` in `POST /study/:id/units` (`UnitCreate.sets`, set
  cells per set column) sets its sets; `POST
  /study/:id/sets/:group/from-column` makes a set column from a field and
  takes the field out of the data (409 `column_in_use` while the design
  uses it). A unit version holds only the fields the deployed design uses.
  The results export's `sets.jsonl` holds the deployed sets.
- **Removed units**: `DELETE /study/:id/units/:id` removes a coded or
  deployed unit (it keeps its content); `POST /study/:id/units/restore`
  (`{ ids }`) restores removed units; `GET /units` and `GET /units/page`
  take `removed=true`. `UnitResponse` and `UnitMeta` have `deployed`,
  `UnitChanges` has `restored`, a unit version (`unit-versions`, the
  results export's `units.jsonl`) and a result unit (`results/units`)
  have `removed`. History entries `unit_removed`, `units_restored`.
- **Dividing units**: `POST /study/:id/sets/:group/divide`
  (`DivideUnitsSchema`) divides units over a column's sets or the coder
  set's coders; `GET /study/:id/units/page` takes `filter` (JSON,
  `UnitFilterSchema`); `POST /study/:id/coders/assignments` imports a
  team's assignments. Contracts `splitIntoSets`, `distributeUnits`,
  `divideIntoGroups` and `parseGroupNames` are gone (`divideUnits`,
  `divideOrder` and `stratumOf` divide); `Assignment.distribute` takes
  the units first.
- **Studies**: `coderKind` (`expert`, `crowd`), `crowd` and
  `coderSignup` are gone from `GET` and `PUT /study/:id` and from recipes.
  `kind` (`team`, `crowd`) replaces `coderKind`: required in `POST /study`
  and recipes (`StudyCreateSchema`), never changed (`PUT` with `kind`:
  400, where 409 `coder_kind_fixed` was). `maxCoders` and
  `participantParam` (a crowd's only; with an API key it needs
  `studies:deploy`) replace the crowd's settings; `contactUserId`, `showContact` and
  `groupBalance` are new. `POST /study` takes `distribution` too.
- **Copying a study**: `POST /study/:id/copy` (`{ name, kind, design,
  units }`).
- **A study's security**: `POST /study` and `PUT /study/:id` take
  `security` (`{ stepUp, secondFactor }`), and studies have it. A study's
  sensitive actions answer 403 `step_up_required` only when it asks for
  step-up, and 403 `second_factor_required` when it asks for a second
  factor and the login had none.
- **Distribution**: one way for the study (`all`, `own`, `divided`), of
  the two its kind has (a team `own` or `divided`, a crowd `all` or
  `divided`; another is refused, 400, and at a deploy
  `distribution_invalid`). The body of `PUT /study/:studyId/distribution`
  is `{ "distribution": … }`; `own` takes `codersPerUnit`, and a team's
  switch of way rewrites the draft's coder set to the units each coder
  coded. `divide` has no `priority`: `batchSize` is optional (left out:
  one batch of all units). `divide` has no `until`: a `stop` item in a
  unit block takes its place. The deployment status has
  `fullUnits` and `stoppedUnits` beside `completeUnits`.
- **Assigning units**: `POST /study/:id/coders/assign` adds or takes away
  units per coder in the draft's coder set, all or none.
- **Coders**: a coder has `joinedBy` (`invited`, `signed_up`, `participant_id`,
  `public`), with details `account` (`registered`, `address`, `none`), and `blockedAt` instead of `kind`, `pseudoId` instead of
  `pseudonym`, and `blockMessage`, `access`, `maxUnits`, `groups`,
  `urlDetails`, `lastSession` and `codingNow`; `GET /study/:studyId/coders`
  takes `?signedIn=true|false` instead of `?kind=`. New: `POST
  /study/:studyId/coders/update` (whether these coders are blocked, with
  `blockMessage`, and/or their `maxUnits`). `PATCH
  /study/:studyId/coders/:coder` takes `pseudoId`. `POST
  /study/:studyId/coders` is a team's only (400 for a crowd). Links have
  no `maxUses`: past a crowd's `maxCoders` its link answers 403
  `study_full` (`link_used_up` is gone). Sessions have `joinedBy`,
  `blocked`, `firstCompleted` and `conditionSources`.
- **Claim links and self sign-up**: `POST
  /study/:studyId/coders/:coder/claim-link` (WRITE and coders' details;
  never through MCP); joining a team's study with `POST
  /api/coder/join/check` and `POST /api/coder/join` (a link's secret or a
  claim link's token), before which a session answers 409
  `join_required`; a claim link opened as the study's link answers 409
  `claim_link`, and a device with the session of a coder linked to no
  login 409 `claim_device` (`POST /api/d/:deployment/claim/check` and
  `POST /api/d/:deployment/claim`); leaving with `POST /api/coder/team/:deployment/leave`
  (then 403 `coder_left`), `GET /api/coder/team` and `PUT
  /api/coder/team/settings`; `GET /me/connections` and `PUT
  /me/connections/:userId/tags` (web session only); a study's
  `contactUserId` and `showContact` (no `contactEmail`), and its users'
  `userId`; a study's `selfSignUp` (`{ emailDomain }`, a team's
  only, `studies:deploy` for a key). A team's coder without units of
  their own gets 403 `no_units_yet` (was `email_not_allowed`). The deploy
  error `coders_without_email` is the warning `coders_without_account`.
- **Group sets**: a set column of any name but the role columns'
  (`PUT /study/:studyId/sets/:column`); `condition_set` is gone. The coder's next units carry their `groups`.
- **Deploying**: the plan's `firstDeploy` is a boolean. New warning
  `participant_id_unset`; new errors `groups_unknown`,
  and `groups_in_team`, where `no_condition_set`
  and `conditions_without_units` were; new warning `coders_not_set_up`; new warning `answers_shown` (a
  right-answer column the design shows).
- **Recruiter page**: 409 `no_link_join` replaces `not_crowd`.
- **Distribution**: `GET /distribution` says whether the Coders page is
  set up (`setUp`).
- **The Coders setup is a draft**: a study's `maxCoders`, `participantParam`
  and `selfSignUp` (`PUT /study/:id`) apply when deployed, with the
  distribution (`PUT /deployment`'s `distribution`, default true; false
  keeps the deployed setup). `GET /deployment` has the deployed ones
  (`setup`); `changes.distribution` and the pending changes'
  `distribution` say whether any of the setup differs.
- **Designs** are format 14: an experiment's `draw` is `random` or
  `balanced`, with an optional `param`; `url_param` is gone. Check units
  replace gold units: a loop's `units.gold`, `goldCheck` and
  `practiceCheck` are `check`, `checkAnswers` and `practiceAnswers`,
  whose `questions` are `{ question, answer, message? }` (`answer`: the
  right-answer column; `message`: a practice question's template), and
  `test_set` takes `check` instead of `gold`. A check's `health` has
  `message`, `redirectUrl` and `redirectSetting` instead of `end`. A
  `stop` item's `scope` is `{ blocks, for }` (`for`: `group`, the
  default, `everyone` or `me`; `blocks`: `all`, the default, or `this`). An `experiment` can be directly in a `unit_loop` (per unit:
  `draw: "random"` with weights). Unit fields have no set types. The top level is a list of blocks: `coder_block`
  (survey questions, Random groups and branches, with an optional `label`
  and `condition`) and `unit_loop`; an `end` item goes only in a branch; a
  branch's `elseChildren` may be empty (an else part with no items yet). Random groups always
  list their groups and never select units: `selectsUnits` is gone, and
  so is the deploy warning `conditions_not_listed`; conditions on such
  groups read `$coder.groups.<name>`. `$session.pseudonym` is
  `$session.pseudo_id`; a URL parameter is a design variable,
  `$var.<name>` (was `$session.<name>`), or a coder detail
  (`coderDetail`), and only a crowd's design has them. A design of an older format is converted. A design
  file or recipe whose Random groups took their groups from the units'
  `condition_set` without listing them is refused (400): it has no units
  to take them from.
- **Coder API**: `POST /quit` takes no body and returns
  `{ "deletionKey": … }`; `requestDeletion` is gone. New: `POST /deletion`
  with `{ "key": … }`, which needs no session (404
  `deletion_key_invalid`). Starting a session while logged in on a
  crowd's link answers 409 `anonymous_start` until the request has the
  header `x-anonymous-start: 1`. A blocked coder's requests answer 403
  `coder_blocked`, with the researchers' message, except `GET /session`,
  `POST /quit`, the continue link, devices and `POST /deletion`.
  `GET /session` has `joinedBy`, `access`, `blockMessage`, `contact` (`{
  name, email }`; also in `coder_has_session`) and `checkEnd`. A check unit that ends the session answers `checkEnd`
  instead of `end`; the session's `ended` has `check`.
- **Stop items while coding**: `POST /variables/unit` takes `stop` (the
  stop item's number in its unit block) with the answers above it: a
  save point, answered with `stop: true` when the coder skips the rest. A
  test unit has `ignoresStops`.
- **Answers** have `unitKind` (`practice`, `check`, `overlap`, `none`).
  The results export is format 4: `stops.jsonl`, `unassigned.jsonl` (the
  answers whose coder wouldn't get the unit now) and `unit_kind` in
  `annotations.csv`.
- **Limits**: `signInCodersPerStudy`. A researcher adding coders over a
  limit gets 403 `limit_reached`; someone opening a crowd's link 403
  `study_full`.
- **MCP**: `list_studies` gives `kind` instead of `coderKind`;
  `create_study` takes `kind`; `list_coders` gives how each coder came in
  and whether they are blocked; `set_distribution` takes one way of the
  study's kind; `set_sets` also writes a crowd's group sets.
- **Coders' addresses in coder sets**: a key needs `coders:details` to import assignments, and for `from-column` to read addresses in `coder_set`.
- **Upper limits**: an `own` distribution's `codersPerUnit` is at most 1000, a coder's `maxUnits` at most 1,000,000.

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
