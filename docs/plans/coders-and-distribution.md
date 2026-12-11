# Plan: coders, sign-in and unit distribution

Status: §2 (expert coders and a crowd), §3 (distribution), §4.8, §6.1
and §9 are built; `docs/` describes them. §4.5–4.7 (named coder sets,
more sets) are replaced by ui-simplification.md (one set per coder). The
rest of §4, and §5, are not built.

**Superseded by [joining-and-distribution.md](joining-and-distribution.md)**
(built): a study has no kind of coder. Where this plan says "expert
coders" read "coders who sign in", and for "a crowd" read "coders who
join by a link". In particular:

- §2 "One kind per study", fixed by the first deploy: a study has a
  setting for how coders join, which can change while it runs; a coder
  keeps how they joined. §2.3 and §2.4 follow the coder, not the study.
- §3.1 and §3.5: which units a coder gets is the coder's own, given from
  the study's distribution when they join; the choices don't depend on a
  kind of coder ("a set per coder" needs sign-in without sign-up), and
  "Divided from a shared queue" is called "Units that still need coders".
- §4.4 "assigned by the link": an experiment is always drawn at random
  or balanced, and a URL parameter can set the condition instead.
- §6: the upgrade of existing studies continues in that plan's §8.

## 1. Why

Two problems a colleague ran into with expert coders invited by email
address:

- **The job didn't show on their coders page until they opened the link.**
  The coder home lists *sessions* linked to a login, not *assignments*: a
  session only exists once the link is opened.
- **A job opened on a desktop while signed in didn't show on their phone.**
  With a link per coder, signing in is optional: being signed in counts only
  where the study requires it or the coder clicks **Log in** on the coding
  screen. So the session got no email, and the phone had nothing to find.

Looking into this showed that two questions are tangled in the current
model, each answered differently for expert coders and a crowd:

1. **Who is the coder?** (identity: how someone gets in, and is recognised)
2. **Which units does a coder get?** (distribution)

This plan gives each kind of coder one simple story for identity, and one
model for distribution that works the same for both.

## 2. Two kinds of coder

| | Expert coders | Crowd |
| --- | --- | --- |
| Who | a limited number of known coders | many anonymous coders |
| Gets in by | the study's one link, **always signed in** | the study's link, never signed in |
| Is recognised by | **email address** | participant id and/or device |
| On another device | sign in there | the **continue link** |
| Coming back | any time the job is open | a limited time after finishing (the reopen window) |
| Coders page | all their jobs, also ones not started | not listed |
| Typical use | classic annotation | crowd annotation, experiments |

**One kind per study.** Who codes is set on the **Coders page**, not in
the design: it is how the study is deployed. A design file therefore
doesn't say who codes (a study export does), and checks between the two
run at deploy.

**Plan limit**: the number of signed-in (expert) coders a plan allows.

### 2.1 Expert coders

- **Always signed in, always an email address.** Signing in is the one way
  in; the login provider lets anyone sign in, and every expert coder has an
  address. Internally a coder keeps its random id (results show the id and
  pseudonym; changing an address doesn't touch the units).
- **One link per study.** Signing in finds the coder's place by their
  (verified) email. There is no picking from a list. A coder whose address
  the researcher got wrong is fixed on the Coders page by changing the
  address.
- **The start screen** says who you are: "Signed in as anna@uni.nl (40
  units)", with **Sign in with another account**.
- **The coders page** lists every job you have units in, also before you
  opened it. Opening one starts your session there.
- **Any device**: signing in is enough, so there is no transfer link for
  expert coders.
- **Goes**: links per coder (`link: per_coder`), picking your name
  (`pick_name`, `nameDevices`), the optional sign-in and its header
  (`x-use-login`), and the 409 `coder_has_session` flow for them.

### 2.2 Crowd

- **No sign-in.** Being signed in has no effect on a crowd job: the account
  appears nowhere, and a crowd job is not on the coders page.
- **The continue link** replaces signing in. One per session, usable more
  than once, with **no expiry of its own**: it works as long as the session
  can be reopened (the reopen window, the job's end date). Coders can copy
  it, or **Email it to yourself** (a `mailto:` link: the server sends no
  email).
- **Devices**: in the job's menu, "This job is on 2 devices", with
  **Remove** per device, and **New continue link** (the old one stops
  working). Enough for a leaked link.
- **Opening the link again** on the same device: a different participant id
  is a new session (so a shared lab computer works); other parameters
  update the coder's details (§4.2).
- **Goes**: crowd sign-in, the plan setting `crowdSignIn`, and the privacy
  rules around a crowd's email.

### 2.3 Sign-in

One sign-in for the researcher and coder pages (technically it already is
one login; it should look like one).

### 2.4 Opening a link as a researcher

A signed-in researcher of the study who opens its crowd link gets one notice
at the start: "You're a researcher in this study. Answers here count as a
real coder." **Preview instead** or **Code anyway**; a session coded anyway
is marked as a researcher's, so it is easy to leave out of the results.
(Opening the expert link: the researcher is only a coder if their address
is one of its expert coders.)

A coder coming back to a crowd study gets "Welcome back: you continue where
you left off (12 of 40 done)". Information only.

## 3. Distribution

### 3.1 Each coder has one list of units

Which units a coder gets is chosen on the **Coders page**, once for the
study, not per loop:

| | Expert coders | Crowd |
| --- | --- | --- |
| **All units**: every coder codes every unit | yes | yes |
| **Own units**: each coder codes the units of their coder set | yes | no |
| **Divided**: units are handed out while coders code | yes | yes |

- **All units**: nothing is drawn or counted; every coder gets every unit.
- **Own units**: each expert coder codes the units of their coder sets.
  The `coder_set` column holds per unit the sets it is in (`set01;set04`);
  which coder has a set is a live assignment (§4.5). Two coders code the
  same units by having those units in two sets.
  There is no coder set for a crowd: fixed bundles of units for a crowd
  are an experiment that selects units (§3.4).
- **Divided**: no column. Units are drawn while coders code, until each
  unit has enough coders:
  - min/max coders per unit, max units per coder;
  - optionally **until coders agree on: [question]** (§3.3);
  - counted **per condition and per part** (§3.3).

  A unit once drawn stays the coder's for the whole study.

An explicit choice, never decided by whether a column happens to exist.

**On top of any of these**, an experiment that selects units (§3.4)
narrows a coder's list to their condition's units, and a loop shows only
one part (§3.2).

**Reassigning** (own units), on the Coders page:

- **Move uncoded units** to another coder (exists).
- **Copy a coder's set**: all its units, or only the uncoded ones, in its
  order, are added to another coder's set.
- Both go to an existing coder or to a new one (name, optional address). Answers are not copied: the new coder
  codes them anew, the first coder's answers stay. For a second opinion, or
  to have a new coder redo everything while keeping the old codings.

Answers always stay with the coder who gave them.

### 3.2 Unit loops go through the coder's list

A unit loop goes through the coder's list with its own questions. By
default every loop shows the same units: span annotations first, questions
about them in a later loop, and so on. A loop can:

- **filter** by part (`part_set`) and by kind of unit (normal units; per
  test type, where it goes: left out, before, after, spread);
- **shuffle** the order, or keep it.

That is all: no sharing numbers per loop, no "same as previous", no loop
that draws new units. (A design where a coder answers question A on some
units and question B on others uses two parts or an experiment.)

**Order.** Without shuffling, a loop shows the units in this order, the
first that applies:

1. the condition set's order, when an experiment selects the units and the
   condition set has positions (`a#3`);
2. the coder set's order (`anna#2`), with own units;
3. the units' order.

Divided units come in the order they are drawn.

**Divided units are drawn per part.** A coder's units of a part are drawn
the first time a loop needs that part; later loops over the same part
reuse them. Without parts that is simply "the first loop draws, the others
reuse". With loop 1 over part 1 and loop 2 over parts 1 and 2, loop 2
shows the coder's part 1 units, then starts drawing part 2.

**Test units** (`test_set`: `overlap`, `practice`, `gold`) are outside the
coder's list: every coder gets them, as set in the test set. Dividing
doesn't apply to them.

### 3.3 Counting coders per condition and part

Coders per unit are counted per group: the same condition values and the
same part. An experiment needs 3 codings per unit *per condition*, and
"until coders agree" should not mix answers under different treatments.
Always so, no setting; the Coders page notes "counted per condition" when
an experiment selects units.

**Until coders agree.** The simple case, without parts: pick a question
in the first unit loop; a unit is done once N coders gave the same answer
(within its condition). Explain this case first on the page and in the docs;
the case with parts is rare and comes after.

With parts: one or more agreement questions; each is the stopping rule for
the parts where it is asked. An agreement question must:

- be in the **first loop that goes through a part** (without parts: the
  first unit loop), so a unit is drawn and answered in the same loop; it
  counts for the parts that loop is the first for;
- **not be conditional**: not in a branch, no show-if, so every coder who
  draws the unit is asked it (in every condition);
- be the only agreement question in its loop (so also in its part).

The editor checks these, and the Coders page offers only questions that
pass. A unit is done once the given number of coders gave the same answer,
within its group. Every coder who drew a unit counts toward the most coders
per unit (answered or not); only answers count toward agreement. The most
coders per unit is required, so a unit can't stay open forever.

### 3.4 Experiments that select units

An experiment item with `selectsUnits` narrows the coder's list to their
condition's units (`condition_set`), from that item on. Allowed for both
kinds (today: crowd only), with all units, own units or divided units.
Condition sets are for experiments only. One experiment selects units per
design.

**Options**: every value in the `condition_set` column is an option;
listing an option only adds a weight. Options without units are allowed,
with a warning. Colour, order and label go: an option is `{value, weight}`.

### 3.5 Coders page wording

> Each coder gets a list of units: **all units**, **their own units**
> (their coder set; expert coders), or **divided**: drawn while they code,
> until each unit has N coders, counted per condition and per part.
> An experiment that selects units narrows the list to the coder's
> condition. Every unit loop goes through this list; a loop can show only
> one part or kind of unit, and can shuffle the order.
> Test units (practice, gold, overlap) are added as set in the test set;
> dividing doesn't apply to them.

### 3.6 Making the coder sets

One dialog (most of it exists):

- the coders (from the Coders page) the units go to;
- **each unit for how many coders** (`perUnit`): 1 is no overlap; 2 or
  more gives a chain of partial overlap (units 1–10, 5–15, …), shuffled
  and balanced;
- **test units** (exists): kept as they are, or drawn anew with a number
  per type (overlap, practice, gold). Overlap test units are units every
  coder gets, for agreement; `perUnit` above is overlap inside the coders'
  own sets;
- **keep what has been coded** when redistributing;
- any other pattern: upload the column in a CSV.

**A CSV's `coder_set` column** holds set names. A value that matches a
coder's name or email address on the Coders page assigns that set to the
coder (§4.5).

## 4. Invitations, sets and recruitment

### 4.1 No URL parameters in the design

The design has no URL parameter items: `session.urlParams` goes (format
3), and with it `$session.<param>`. The one exception is an experiment's
condition from the link (§4.4). What a panel knows about a participant
(gender, age) is better asked again in the design; the panel's value can
be kept as a coder detail to compare.

Later, an item that computes a variable from coder details can be the
escape hatch: not checked at deploy, computed from the details at the
moment it runs.

### 4.2 Coder details

- **One JSON object of name–value pairs per coder** (`coders.details`).
- **Links fill them**: a link's parameters update them as an upsert: new
  keys are added, keys in the link overwrite, other keys stay. At most 20
  keys per coder and 200 characters per value; more is ignored, and the
  start log notes it. The parameters AnnoTinder uses itself (the
  participant id, the condition) are not details.
- **The researcher edits them** on the Coders page, for any coder.
- **Used only in end items** (e.g. a panel's return link), never elsewhere
  in the design. Deploy checks that an end item names details links can
  give, or warns.
- **`?source=`** is an ordinary detail.
- **Personal data**: in downloads only with coder details, and the API
  and MCP see them only with that scope.

**`participant_id`** keeps its own column, unique within the study. It
identifies the participant, as now: a different id on the same device
starts a new session (a shared lab computer), and the same id on another
device is the same coder. Crowd coders always also get a random coder id.

### 4.3 The start log

One entry each time a coder starts or opens the study through a link, not
on every reload:

- the time;
- how: the study link, the coder home, the continue link;
- the link's parameters as JSON.

It follows the rules of coder details: deleted with the coder's data, in
downloads only with coder details. Together with "details take the latest
values" it is the recruitment trail.

### 4.4 Conditions

An experiment is drawn Random or Balanced, with weights, as now, or
**assigned by the link** when it has a parameter and a link value per
option:

- the form has a button **Assign from the link**, which generates the
  parameter and the values; only then do their inputs show. **Remove**
  clears them, and the condition is drawn again;
- the parameter is **random by default** (a letter and 4 letters or
  digits, e.g. `k3x9p`, so its name doesn't give away what it is about);
  each value too: 4 lowercase letters and digits, without look-alikes
  (`0`/`o`, `1`/`l`), drawn again on a clash. Generated once and stored,
  so a rename or a new order doesn't change them; a participant can't
  guess another condition. The researcher can overwrite both (a panel
  with its own values);
- "If the link has no valid value: **Refuse link** (default) / **Draw**".
  With Refuse, the draw settings say they are not used.

**Expert coders** can get their condition on the Coders page instead,
per coder. A required condition a coder lacks is a deploy error.

**Frozen once started**: the coder's condition is fixed when they start,
whatever later links say. The Coders table shows it, and from then on it
can't be changed.

**Case**: parameter names and link values are matched without regard to
case (`MALE`, `male`, `Male` are one value); uniqueness checks ignore
case too. Generated names and values are lowercase.

**Wording**: the editor calls the experiment item a **Condition** item;
the format keeps `experiment`.

### 4.5 Named coder sets, assigned live

With own units, sets have names of their own and the coder who has a set
is a live assignment:

- `coder_set` holds **set names** (`set01`), from a CSV or "Make coder
  sets". They are deployed with the units, as now.
- **A live table holds set → coder**: each set has at most one coder; a
  coder can have several, in order. A set is never coded by two coders;
  two coders code the same units by having them in two sets.
- **Assigning is live**, no deploy: the set's units are deployed already.
  The runtime picks it up the way it picks up a changed coder. A coder
  who gets a set while coding gets its units appended to their list
  (§4.8 shows them what is new).
- **Taking a set back is live** while the coder hasn't started it.
- **A started set** stays with its coder. Its uncoded units can be made
  into a **new set, live**: units the coder holds right now (opened or
  leased) stay with them, so no unit is coded twice. The coder's total
  drops; if they come back, the new-units message tells them.
- **A CSV** value that matches a coder's name or email address assigns
  that set to them.

Why not several coders with the same address: that splits one person into
several coder ids, so results, agreement and progress count them as
different coders, and signing in would need a "which set?" choice.

### 4.6 Self-registration and more sets

For expert coders, settings on the Coders page:

- **Self-registration**: anyone who signs in through the study's link
  becomes an expert coder (optionally only addresses of a domain), up to
  a **maximum number of coders**. A link's parameters fill their details.
- **With own units**, a coder without a set who opens the link (made by
  the researcher or self-registered) gets the next unassigned set. No
  unassigned set left: "This study is full". A coder with sets goes to
  their sets.
- **Coders can take another set**: the finish screen offers **Code
  another set**; its units are appended (§4.8).
- **Idle sets come back**: with either setting on, a set that is assigned
  but not started goes back to the unassigned sets after a time without
  activity (a study setting the researcher switches on, 48 hours when on).

### 4.7 The Coders page: what is live and what is a draft

The rule: **about a person, live; about the study, a draft** that
deploying applies.

- **Coders** tab (live): the coders and their details, their sets, their
  condition until they start. Each coder shows their sets as small boxes:
  the name, "12 / 40", a gradient fill as progress, a lock once started.
  An unstarted set has a handle to drag it to another coder and an
  **Assign to…** menu (for the keyboard and long lists). Unassigned sets
  are a compact, wrapping row of chips ("set07 · 40"); dropping a set
  there unassigns it. Drag and drop is the browser's own.
- **Distribution** tab (draft): which units coders get and its numbers,
  a note when units are split by condition, and a link to the help on
  giving groups of coders their own units. The sets themselves (which
  units are in them) are in the Units page, a draft as now.

### 4.8 Show unanswered

A coder can have gaps: new units in a loop they already left, a question
added to finished units, questions left empty. Resuming already goes to
the first loop with new units; while coding, the coder only notices after
a reload or at the finish. So:

- **An icon in the menu bar**, shown while there are gaps. Tapping it
  opens a popover: how many, and why where that is known ("6 new units in
  Loop 1, 2 questions added to finished units"), one line of explanation
  and the button **Show unanswered**.
- **The mode** goes to the first gap; after each answer it jumps to the
  next, and the icon stays lit. Navigating by hand ends it. It is the
  resume mode (skip what is answered until something needs input), kept
  on.
- **The finish screen** says what is unanswered and points to the button.
  Finishing anyway is possible, after a confirmation.
- **New units while coding** are noticed after each unit (the counts the
  session reports).

The reasons: units never opened are new units (the server knows how many
a loop expects); finished units that are open again had a question added;
empty questions the client knows. Divided units have no fixed total: their
gaps are only units the coder started and left.

### 4.9 Testing a link

- **`#test`** after any invitation link shows only whether it works, or
  which kind of problem it has (no participant id, an invalid value, the
  study closed): no condition and no details, as a participant can add it
  too. The fragment never reaches the server; the page asks it.
- **Test runs** of a real link (the deployed study, its values, through to
  the end redirect) store nothing, like previews.
- Preview links (signed, expiring, the latest design, nothing stored) stay
  for test users.

### 4.10 The Recruitment role and page

A study role **RECRUITMENT**, below READ, for a panel company or a lab
assistant who hands out links. It gives one page of its own (researchers
can open it too):

- **links**: a link builder (a value per condition, or all combinations as
  a table);
- **check a link**: works or not, the values it sets, problems, the end
  date;
- **test run** (§4.9);
- **progress**: started and finished, per condition;
- **participants**, per participant id: started and finished (by day
  only), how it ended, the condition, the links they came in through
  (from the start log, by day), and a **quality summary**: median seconds
  per unit, the share of units faster than a limit, the gold score and
  whether they were screened out (attention checks join it later). As
  CSV.

No answers, no units, no design, no coder details, no names or addresses.
The panel knows its participant ids already, so it learns how they did in
this study, not who they are. The help says the study's information sheet
should mention that this is shared. An API key scope gives the same data.
The account needs no researcher role; their home page lists "Studies you
recruit for".

### 4.11 ANNOTINDER_SECRET

It signs only short-lived things (login cookie, session tokens, previews,
deploy confirmations, download links): rotating it means everyone logs in
again, nothing lasting breaks. Rotate after a suspected leak or when
someone with server access leaves; the hosting docs get the steps. Nothing
long-lived may depend on it.

### 4.12 The study report

Replication needs the design (the instrument: what one coder sees and
answers, experiments and their conditions included) and how it was run.
The second only exists after running, so it is not in the design file: a
**study report**, generated from the deployment settings and what
happened:

- **the settings**: the kind of coder, how units were distributed (the
  mode, the numbers), the invitations (without addresses, secrets or link
  values);
- **the course**: deploy history and dates, coders started and finished
  per condition, units per coder, coders per unit, drop-outs, agreement;
- a page and a download (Markdown or PDF, and JSON), to cite with the
  design in a paper or a replication package.

Most numbers exist already (overview, results, deploy history); the report
brings them together.

## 5. Later

- **Variables computed from coder details** (§4.1), not checked at
  deploy.
- **Attention checks**, in the quality summary (§4.10).
- **Looking at other coders' answers**: a study setting (not allowed,
  researchers only, all coders of the study); reviewing is read-only;
  changing someone else's answers is for researchers, and each changed
  answer records who changed it and when.
- **Help for a wrong address**: e.g. a coder who signs in with an address
  that has no place sees which studies they were expected in, if the
  researcher allows it.
- **Crowd coders who must authenticate**, as a design item, if needed.

## 6. Existing studies (pilot servers)

- Links per coder already sent out keep working: they lead to the sign-in
  and the coder's place.
- Expert coders without an email address: deploying says which ones need
  one; studies already running go on for sessions that exist.
- Crowd sessions linked to an email: the link is kept, but nothing reads it.
- `pick_name` studies: running sessions go on; new coders need an address.
- Designs, job settings and sets are converted once, as below.

### 6.1 How designs and studies are upgraded

- **The design upgrade chain** in contracts (`upgradeDesign`) is the only
  place where design JSON changes: format 3 gets an `upgradeFormat2` step,
  with tests, as format 2 has.
- **SQL migrations never touch design JSON** (0.10 did, in
  `0002_release_0_10.sql`, next to the same logic in TypeScript). They change
  tables and columns only.
- **At server start, after the SQL migrations**, every stored design with an
  older `formatVersion` is upgraded by the chain and saved, in one
  transaction; deployed versions too (how a design is written, not what it
  means). A study import does the same.
- **Conversions beyond the design** (a loop's sharing numbers to the
  study's choice on the Coders page, coder set values to coder ids) are
  numbered data steps in TypeScript, recorded as done, like the SQL
  migrations.
- **A design file** of an older format has no study settings: the upgrade
  returns what belongs to the study (e.g. a loop's sharing numbers) as
  suggested study settings, and the import fills them in on the Coders page.
- Steps stay; they can be removed once no files of that format matter.

## 7. Order of work

Each step can be released on its own.

1. **Expert coders**: always signed in, one link, the coders page lists
   assignments, the start screen confirms the account. Fixes the
   colleague's problems.
2. **Crowd**: no sign-in, the continue link with devices and rotation, the
   researcher's notice, the welcome-back line.
3. **Distribution**: the coder's list on the Coders page (all units, own
   units, divided), loops as filters, drawing per part, counting per
   condition and part, until coders agree, experiment options as
   `{value, weight}`.
4. **Show unanswered** (§4.8).
5. **Named coder sets, assigned live**, and the Coders and Distribution
   tabs (§4.5, §4.7).
6. **Self-registration and more sets** (§4.6).
7. **Coder details, the start log and conditions**: no URL parameter
   items, conditions from the link or per coder, frozen once started
   (§4.1–4.4).
8. **`#test`, test runs and the Recruitment page** (§4.9, §4.10).
9. **The study report** (§4.12).
10. Later (§5).

## 8. Open questions

(None at the moment.)

## 9. Other topics

### 9.1 Answer layouts: no responsive mode, a numpad layout

Today a design's display setting is `fixed` or `responsive`; only
responsive lets `auto` follow the screen and the coder's keys, and only
then is the **Numpad** shortcut style available. Researchers rarely find
the setting, so the numpad is an unreliable coder setting.

- **The responsive setting goes.** `auto` picks one layout per question for
  every coder (as fixed does now); larger screens show it centered. A
  layout that adapts does so itself (a row of buttons wraps).
- **Numpad becomes an answer layout**: a 3 × 3 grid laid out like a
  numpad, filled from the top: the first option is 7, then 8, 9, 4, …, so
  a place has the same key in every question. At most 9 options; the
  special answers sit in a row below it, as 0 and . (§9.2).
- **The Numpad shortcut style goes.** In the default style the keys are the
  numbers the layout shows, so a numpad question answers with the numpad.

### 9.2 Answer keys and special answers

Special answers stay as they are: the researcher's own label, an optional
code (without one the answer is missing), outside the options or scale,
the only answer when chosen. What changes is their keys: today `/ 8` and
`/ 9` (or Ctrl + 8 / 9), which coders find confusing.

**Keys are fixed** (no keys of the researcher's own, for now):

- options: numbers 1–9 (in a numpad layout, the numbers it shows);
- special answers: **0** for the first, **-** for the second (next to each
  other on the main keyboard). In the numpad layout the second shows **.**
  (next to 0 on the numpad). Both `-` and `.` choose the second special
  answer in every layout. Later perhaps more keys that aren't digits;
- the same as **commands**: `/ 0` and `/ -` (or `/ .`), or Ctrl + 0 and
  Ctrl + `-` (both also the browser's zoom keys: the coding screen takes
  them where the browser allows; otherwise `/` works).
  The command form works everywhere: in a number box (the leader works
  there), in a text box (Ctrl; `/` types there), and in every shortcut
  style. Where digits type, it is the only way.

The leader's `0` (the instruction, now) moves: the instruction is `/ Space`
or Ctrl + Space. The leader's `8` and `9` go.

**Shortcut styles** (the coder's setting): **Numbers** (the default; the
Numpad style is gone, §9.1), **Letters** (fast typing: the first letters
of the labels) and **Type to filter**. In Letters and Type to filter the
special answers have only their command keys (`/ 0`, Ctrl + 0): a plain 0
or - would clash with typing.

### 9.3 Showing the command keys

**Ctrl or ⌘**: both work on every system (as now); the screen names the
one of the coder's system (⌘ on a Mac, Ctrl elsewhere). On a Mac, Ctrl + ←
/ → is taken by the system (switching desktops), so the overview points
Mac users to `/`.

**Holding Ctrl (⌘) or pressing `/`** shows the command keys on the screen
itself: `/0` on the first special answer, `/←` on Previous, `/→` on Next,
and so on, until Ctrl is released or the command is given.

**The keyboard overview** gets simpler: "Hold Ctrl (⌘) or press `/`
for a command, then:", and one line per command with its key. Previous and Next
read "← or numpad 4" and "→ or numpad 6", not a bare 4 / 6.

### 9.4 Checking in the editor

The editor's preview lets the researcher switch the shortcut style
(Numbers, Letters, Type to filter), to see how the questions look in each.

### 9.5 Every answer shows what was chosen

Today a choice by key shows a short animation at the bottom of the screen
(the key and the answer's label). Every answer gets this, however it was
given: a click or tap on a button, a key, a swipe, a special answer, a
number, a slider's value. It is a kind of haptic feedback: it helps catch a
wrong answer and makes answering feel good.

- Where the question moves on after the answer, it waits for the animation
  (a short delay, a few hundred milliseconds) before the next question.
- The chosen button itself also pulses briefly, so the eye stays where the
  finger or pointer was.
- The bottom badge shows the key only when a key chose the answer.
- Phones also vibrate briefly where the browser allows it
  (`navigator.vibrate`), unless the coder turned motion off
  (`prefers-reduced-motion`: no animation, no delay).
