# Plan: coders, sign-in and unit distribution

Status: §2 (expert coders and a crowd), §3 (distribution), §6.1 and §9 are
built; `docs/` describes them. §4 (invitations), the study report and §5
are not.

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

**One kind per study.** Who codes (the kind, and for a crowd its coder
details, §4.1) is set on the **Coders page**, not in the design: it is how
the job is deployed. A design file therefore doesn't say who codes (a study
export does), and checks between the two (the design refers to a coder
detail the Coders page doesn't have) run at deploy.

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
  is a new session (so a shared lab computer works); other URL parameters
  that differ are ignored. As now.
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
- **Own units**: a coder set belongs to one expert coder: the `coder_set`
  column holds per unit the coders (their ids) it is for. Two coders code
  the same units by having those units in both their sets (`anna;bob`).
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

**A CSV's `coder_set` column** holds coders by their name or email
address, as on the Coders page (`Anna;bob@uni.nl`): the upload finds or
makes those expert coders and stores their ids. A set has no name of its
own; the researcher pages (Units, Coders) show the coder's name where a
set is shown, not the id.

## 4. Invitations

### 4.1 Coder details

URL parameters that only describe the coder (a panel's participant,
study or session id) are **coder details**, set on the Coders page: the
name it is stored under, the parameter in the link (`PROLIFIC_PID`, `d`),
required or not, and optionally a pattern. Free text, stored with the
coder; in downloads only with coder details, and the API and MCP see them
only with that scope. The design can refer to them (e.g. a redirect to the
panel at the end).

**`participant_id`** is the one detail with a fixed name and its own
column, unique within the study (the other details are one JSON column).
It identifies the participant, as now: a different id on the same device
starts a new session (a shared lab computer), and the same id on another
device is the same coder (for a participant who can't use their old
device). Crowd coders always also get a random coder id. A participant
that only a combination of values identifies is the panel's problem.

### 4.2 URL parameter items

A URL parameter that the design uses as a variable is an item directly
under the start:

- the variable name, and the parameter in the link: **random by default**
  (a letter and 4 letters or digits, e.g. `k3x9p`, so the name doesn't
  give away what it is about), generated once and stored; a clash is
  reported like any other (below); the researcher can overwrite it (`x`);
- **fixed options only**, so links can be tested and nothing free-form
  becomes a variable. Each option's value in the link is a **random value
  by default**: 4 lowercase letters and digits (without look-alikes such
  as `0`/`o` and `1`/`l`; about a million values), drawn again on a clash
  within the parameter. Generated when the option is made and stored, so
  it doesn't change with a rename or a new order; a participant can't
  guess another value (another condition). The researcher can
  overwrite it when a panel needs its own values (`x=gen`); that is their
  choice;
- required or not; a missing or unknown value refuses the link (default),
  or, when not required, leaves the variable empty;
- the **personal data** flag, which every variable gets; off by default:
  the researcher decides.

### 4.3 Experiments assigned by the invitation

An experiment is drawn Random or Balanced, with weights, as now. It is
**assigned by the link** exactly when it has a parameter and a link value
per option (the same fields as a URL parameter item), so there is no
separate mode:

- the form has a button **Assign from the link**, which generates the
  parameter and the values; only then do their inputs show. **Remove**
  clears them, and the experiment is drawn again;
- with a parameter: "If the link has no valid value: **Refuse link**
  (default) / **Draw** (as set above)". With Refuse, the draw settings
  say they are not used.

**Unique parameters**: every parameter in the link (URL parameter items
and experiments in the design, coder details on the Coders page) must be
unique, and must not be one AnnoTinder uses itself. The editor checks the
design's own; deploy checks all of them together.

**Case**: parameter names and link values are stored as the researcher
types them, and matched **without regard to case** (`MALE`, `male` and
`Male` are one value; a link whose case was changed on the way still
works). Uniqueness checks ignore case too (`x` and `X` clash). Generated
names and values are lowercase.

### 4.4 Testing a link

- **`#test`** after any invitation link shows only whether it works, or
  which kind of problem it has (no participant id, an invalid value, the
  job closed): no condition and no details, as a participant can add it
  too. The fragment never reaches the server; the page asks it.
- **Test runs** of a real link (the deployed job, its values, through to
  the end redirect) store nothing, like previews.
- Preview links (signed, expiring, the latest design, nothing stored) stay
  for test users.

### 4.5 The Recruitment role and page

A study role **RECRUITMENT**, below READ, for a panel company or a lab
assistant who hands out links. It gives one page of its own (researchers
can open it too):

- **links**: a link builder (a value per URL parameter and experiment, or
  all combinations as a table);
- **check a link**: works or not, the coder details, the values it sets,
  problems, the job's end date;
- **test run** (above);
- **progress**: started and finished, per condition;
- **participants**: per participant, started, finished, how it ended and
  the condition; as CSV.

No answers, no units, no design. An API key scope gives the same data.
The account needs no researcher role; their home page lists "Studies you
recruit for".

### 4.6 ANNOTINDER_SECRET

It signs only short-lived things (login cookie, session tokens, previews,
deploy confirmations, download links): rotating it means everyone logs in
again, nothing lasting breaks. Rotate after a suspected leak or when
someone with server access leaves; the hosting docs get the steps. Nothing
long-lived may depend on it.

### 4.7 The study report

Replication needs the design (the instrument: what one coder sees and
answers, experiments and their conditions included) and how it was run.
The second only exists after running, so it is not in the design file: a
**study report**, generated from the deployment settings and what
happened:

- **the settings**: the kind of coder, how units were distributed (fixed
  or shared, the numbers), the invitations (without addresses, secrets or
  link values);
- **the course**: deploy history and dates, coders started and finished
  per condition, units per coder, coders per unit, drop-outs, agreement;
- a page and a download (Markdown or PDF, and JSON), to cite with the
  design in a paper or a replication package.

Most numbers exist already (overview, results, deploy history); the report
brings them together.

## 5. Later

- **Per-coder values for experts** (a group, a wave): a column on the
  Coders page, as `$session.<name>`. Nothing needs it yet.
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
   units, divided), coder sets by coder id, loops as filters, drawing per
   part, counting per condition and part, until coders agree, experiment
   options as `{value, weight}`.
4. **Invitations**: coder details and who codes on the Coders page, URL
   parameter items, experiments from the invitation, `#test`, test runs,
   the Recruitment role and page.
5. **The study report**.
6. Later (§5).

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
