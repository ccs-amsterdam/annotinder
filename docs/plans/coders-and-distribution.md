# Plan: coders, sign-in and unit distribution

Status: proposal, for discussion. Nothing of this is built.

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

Today, the kind of coder decides both. Fixed units per coder (`coder_set`)
exist only for expert coders and are set for the whole job; a shared queue
(`divide`) exists only for a crowd and is set per unit loop. This plan
separates the two: the kind of coder decides identity only, and
distribution works the same for both, with one difference: a crowd has no
coders known in advance.

## 2. Identity

| | Expert coders | Crowd |
| --- | --- | --- |
| Gets in by | the study's one link, **always signed in** | the study's link, never signed in |
| Is recognised by | **email address** | device |
| On another device | sign in there | the **continue link** |
| Coders page | all their jobs, also ones not started | not listed |
| Session parameters | set per coder (later, §5) | URL parameters |

### 2.1 Expert coders

- **Always signed in, always an email address.** Every expert coder has an
  email address; `coder_set` holds email addresses (in an upload, and as
  shown). Names go: one identity, no matching on names. Internally a coder
  keeps its random id (results show the id and pseudonym; changing an
  address doesn't touch the units).
- **One link per study.** Signing in finds your slot by your (verified)
  email. There is no picking from a list. A coder whose address the
  researcher got wrong is fixed on the Coders page by changing the address
  (later perhaps more help for that).
- **The start screen** says who you are: "Signed in as anna@uni.nl. You code
  as anna@uni.nl (40 units)." With **Sign in with another account**.
- **The coders page** lists every job you have units in, also before you
  opened it. Opening one starts your session there.
- **Any device**: signing in is enough, so there is no transfer link for
  expert coders.
- **Goes**: links per coder (`link: per_coder`), picking your name
  (`pick_name`, `nameDevices`), the optional sign-in for expert coders and
  its header (`x-use-login`), and the 409 `coder_has_session` flow for them.
  `login` stops being an option: it is how expert coders always work.

### 2.2 Crowd

- **Signing in has no effect** on a crowd job. Your account name appears
  nowhere, and a crowd job is not on the coders page: it opens from its link.
- **The continue link** replaces signing in. The current "continue on
  another device" link (one-time, 15 minutes) becomes one per session,
  usable more than once, valid as long as the session can be reopened
  (the study's reopen window). Coders can copy it, or **Email it to
  yourself** (a `mailto:` link that opens their own mail program with the
  link in it: the server sends no email).
- **Devices**: in the job's menu, "This job is on 2 devices", with
  **Remove** per device, and **New continue link** (the old one stops
  working). Enough for a leaked link.
- **Opening the link again** on the same device: a different participant id
  is a new session (so a shared lab computer works); other URL parameters
  that differ are ignored (the session keeps the values it started with).
  As now.
- **Goes**: crowd sign-in, the plan setting `crowdSignIn`, and the privacy
  rules around a crowd's email.
- **Later, if needed**: crowd coders who must authenticate, as a design item.

### 2.3 Sign-in

One sign-in for the researcher and coder pages (technically it already is
one login; it should look like one).

### 2.4 Opening a link as a researcher

A signed-in researcher of the study who opens its crowd link gets one notice
at the start: "You're a researcher in this study. Answers here count as a
real coder." **Preview instead** or **Code anyway**; a session coded anyway
is marked as a researcher's, so it is easy to leave out of the results.
(Opening the expert link: the researcher is only a coder if their address
is in the coder set.)

A coder coming back to a crowd job they started gets "Welcome back: you
continue where you left off (12 of 40 done)". Information only.

## 3. Who codes moves out of the design

With the differences above, the design is the same for both kinds of coder.
The choice of experts or crowd, the crowd's maximum (`maxCoders`) and its
participant-id parameter move from the design's Study entry to the
**Coders page**.

The design still *names* the session parameters (`$session.wave`), because
questions, branches and conditions refer to them; how they are filled is
the job's: by URL for a crowd, per coder for experts (§5).

**The lock**: today the kind of coder is fixed at the first deploy. It is
enough to fix it once someone has started coding.

**Mixing** experts and a crowd in one study becomes possible in principle,
but raises questions (do expert codings count toward a crowd's saturation?
agreement per group?). For now: one kind per study.

## 4. Distribution

### 4.1 A coder's units

Decided per coder, outside the loops:

- **Units per coder** (on the Coders page):
  - **all units**;
  - **each coder their own set** (`coder_set`): for experts, by email
    address; for a crowd, by group (§4.4); deploying needs the column;
  - **shared**: the units are a queue among the coders, with the numbers:
    min/max coders per unit, max units per coder (§4.3).

  An explicit choice, never decided by whether a column happens to exist: a
  forgotten `coder_set` would otherwise silently give everyone everything.
- **An experiment that selects units** (`selectsUnits`, on the experiment
  item, as now): from that experiment on, only the units of the coder's
  condition (`condition_set`). Allowed for both kinds (today: crowd only).
- **Test units** (`test_set`: `overlap`, `practice`, `gold`) are everyone's.

### 4.2 Per unit loop

Over the coder's units:

- **part** (`part_set`);
- **types**: normal units yes or no; per test type, where it goes (left
  out, before, after, spread);
- **same as the previous loop** (`sameAsPrevious`): the units this coder
  finished there;
- **with shared units** only: optionally **"Stop when coders agree on:
  [question]"** (`until`). Without it, a unit is done at the minimum number
  of coders.

### 4.3 Why sharing moves to the job

Today `divide` is set per loop, with its own numbers. In practice loops
nearly always share the same distribution (a `pre` and a `post` part, or a
second loop over the same units with other questions); coding the same
units for calibration is what overlap test units are for. Only "until
coders agree" needs the loop, as its question belongs to a loop. So: the
numbers on the job, the agreement question on the loop; with several loops
each loop has its own queue under the same numbers. What is lost:
different numbers per loop, which is rare.

For experts with own sets and sharing, a unit goes to whoever has it, until
it is done (to check in the runtime: today a crowd's coders only differ in
their condition).

### 4.4 Groups for a crowd

A common need: divide the units over a crowd so that coders form groups
that saw the same units. Today this takes an experiment that selects units,
with a balanced draw: it works, but is hard to find.

Proposal: with **each coder their own set**, a crowd's `coder_set` holds
**group names** (any text; for experts it holds email addresses). Each new
crowd coder is assigned the group with the fewest coders so far, and
**coders per group** (optional) closes a group when full. The coder's group
is recorded (`$session.group`, and in the results).

History: a crowd column, with a link per set and `groupMaxCoders`, existed
before and was removed in favour of experiments that select units, to keep
one mechanism. The difference now: one link (assignment, not a link per
set), and the choice sits with the other ways of distributing units, where
researchers look for it.

**Groups and experiments each have their purpose.** Groups divide units;
an experiment that selects units is for experimentation: a control and a
treatment group that see other units, with conditions drawn at random or
balanced (also stratified on earlier answers, e.g. demographics). Both
stay.

**Making the sets** is the same dialog for both kinds (most of it exists for
the coder set and the split into sets):

- the sets: for a crowd, a number of groups (`group1` … `groupN`); for
  experts, their addresses;
- **each unit in how many sets** (`perUnit`): 1 is no overlap; 2 or more
  gives a chain of partial overlap (each set shares units with the next,
  like units 1–10 and 5–15), shuffled and balanced;
- test units aside (`overlap`, `practice` and `gold` go to everyone);
- **keep what has been coded** when redistributing;
- any other pattern: upload the column in a CSV (`group1;group2` in a cell).

**Switching the kind of coder** is only possible until someone started
coding (§3), so it is about preparation:

- **crowd → experts**: group names aren't addresses. The Coders page says
  expert coders need an address per set, with a dialog to give each group
  one (`group3` → `anna@uni.nl`: the set values are renamed, the units
  stay). Deploying is refused until every value is an address (as now for
  expert coders).
- **experts → crowd**: the addresses would become group names, and so end
  up in `$session.group` and the results; the switch renames them to
  `group1` … `groupN` (the default, which can be unticked).

## 5. Later

- **Per-coder values for experts** (a group, a wave): a column on the
  Coders page, as `$session.<name>`. Nothing needs it yet.
- **Looking at other coders' answers**: a study setting (not allowed,
  researchers only, all coders of the study); reviewing is read-only;
  changing someone else's answers is for researchers, and each changed
  answer records who changed it and when.
- **Help for a wrong address**: e.g. a coder who signs in with an address
  that has no slot sees which studies they were expected in, if the
  researcher allows it.

## 6. Existing studies (pilot servers)

- Links per coder already sent out keep working: they lead to the sign-in
  and the coder's slot.
- Expert coders without an email address: deploying says which ones need
  one; studies already running go on for sessions that exist.
- Crowd sessions linked to an email: the link is kept, but nothing reads it.
- `pick_name` studies: running sessions go on; new coders need an address.
- One migration for the schema changes; released migrations are not edited.

## 7. Order of work

Each step can be released on its own.

1. **Expert coders**: always signed in, one link, the coders page lists
   assignments, the start screen confirms the account, `coder_set` by email
   address. Fixes the colleague's problems.
2. **Crowd**: no sign-in, the permanent continue link with devices and
   rotation, the researcher's notice, the welcome-back line.
3. **Who codes on the Coders page**: out of the design; the lock at the
   first session.
4. **Distribution**: units per coder on the job (all, own set, shared), the
   agreement question on the loop, groups for a crowd, experiments that
   select units for both kinds.
5. Later (§5).

## 8. Open questions

Decided: groups for a crowd live in `coder_set` (one column, its meaning
by the kind of coder), and experiments that select units stay (§4.4).


- §2.2: how long the continue link lives: the reopen window, or until the
  study closes?
- §3: one kind per study for good, or mixing later?
- §4.3: is losing different sharing numbers per loop acceptable?

## 9. Other topics

(To be added.)
