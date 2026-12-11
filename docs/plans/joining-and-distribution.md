# Plan: how coders join, and how each coder gets units

Status: built (0.11). Replaces "one kind of coder per study" (expert
coders or a crowd) of [coders-and-distribution.md](coders-and-distribution.md) §2.
What exists is described in `../architecture.md` §6, `../coder-identity.md`
and `../api/`; this file keeps the reasoning. Where what was built differs
from the plan, the text below says so ("As built").

## 1. Why

Before this plan a study was either for **expert coders** or for a **crowd**, chosen
once and fixed by the first deploy. That one choice decides several things
at once: whether coders sign in, how they get in, which distributions are
possible, the reopen time, the recruiter page. A researcher who wants
something in between (signed-in coders on a queue, a pilot with colleagues
before a panel) has to understand the whole bundle, and can't change it.

The real questions are two, and they are independent:

1. **How do coders join?** (signed in or not)
2. **How does a coder get units?**

One principle covers changing either of them:

> A setting on the Coders page applies to coders who join from now on.
> Coders who are already in keep what they have. When a change affects
> them, the researcher is asked what happens to them.

## 2. Joining

### 2.1 The setting

One question, with one refinement on each side. One answer is deployed at
a time.

**Do coders sign in?**

| | Yes: sign in by email | No: join by a link |
| --- | --- | --- |
| Coders come from | the researcher adds them by email address | anyone who opens the link |
| Refinement | **Anyone with the link can sign up** (off by default; its settings show only when on: email domain, at most N) | **The link carries a participant id** (the URL parameter, as now) |
| Listed on the coder's "My studies" | yes | no |
| On another device | sign in there | the continue link |
| At most N coders | the plan's limit for coders who sign in | the study's own limit |

- A link without a participant id is the "public link" (classrooms, QR
  codes). A deploy check warns when the design's return link uses the
  participant id and the link carries none.
- **Plan limits**: `codersPerStudy` stays (all coders); a new limit
  `signInCodersPerStudy` counts the coders who sign in.
- The recruiter page exists while coders join by a link, and counts only
  coders who joined by one.

### 2.2 A coder remembers how they joined

`coders.joined_by`, set when the coder is made, never changed:

| Value | Made when | Signed in |
| --- | --- | --- |
| `invited` | the researcher adds an email address | yes |
| `signup` | someone signs up by the link | yes |
| `participant_id` | a link with a participant id is opened | no |
| `public` | a link without one is opened | no |

It replaces `coders.kind`. It is information (the Coders table, the
results) and it says how the coder gets back in: signed in, or by their
device and continue link. A participant id counts as anonymous: whoever
has the link can make one up.

### 2.3 Once in, always in

Changing the setting changes how **new** coders get in. A coder who is
already in gets back in the way they joined, whatever the setting is now:

- a signed-in coder signs in (from "My studies", or by opening the link
  while signed in);
- a link coder continues on their device, or with the continue link; a
  participant id opened on a second device works as now
  (docs/coder-identity.md §4: continue there, or confirm and start a new
  session).

### 2.4 A signed-in person at a study without sign-in

- If they are one of the study's signed-in coders, they continue as that
  coder.
- Otherwise they take part anonymously, like everyone else. The session is
  not linked to the account and not listed on "My studies". A notice says
  so before anything is stored: "You're signed in as x@y, but in this
  study you take part anonymously", with **Start**. The coder is made when
  they press it.
- Account settings (theme, shortcuts) still apply: they are used only in
  the browser. `GET`/`PUT /coder/settings` stays as it is.
- Not handled: a signed-in coder of the study who is signed out and opens
  the link of a study that no longer has sign-in gets a new anonymous
  coder. They find the study on "My studies".

## 3. How a coder gets units

### 3.1 Per coder

Every coder has their own way of getting units (`coders.distribution`), given
when they join from the study's setting at that moment:

| Value | The coder gets |
| --- | --- |
| `all` | every unit |
| `own` | the units of their set (`coder_set`) |
| `divided` | units that still need coders |

The Coders table shows it in a column. The study's setting (**Unit
distribution**) has the same three options and is what new coders get.

- **"Divided from a shared queue" is renamed "Units that still need
  coders".** Its numbers (coders per unit, agreement, units per coder,
  order, batch size) stay one set per study.
- **It counts every coding of a unit**, whoever made it and however they
  got the unit. A unit coded by three coders with `all` has three codings.
- **A set per coder** needs sign-in without sign-up: only the researcher
  makes such coders, so every one of them can have a set.
- A study without units shows one line instead of the setting: "This study
  has no units: every coder answers the questions."

### 3.2 Changing a coder's way later

In the Coders table: select coders, **Change how they get units**. To
`own` only for coders who sign in.

As built: an action per coder in the table (a dialog with the three ways);
the API takes a list of coders (`POST /study/:studyId/coders/update`). To
`divided` only in a study that has deployed a divided distribution, whose
numbers the coder then uses (400 otherwise).

## 4. Changing a setting while coders are in

Both settings are saved as a draft and applied by a deploy, as the
distribution is now. When a change affects coders who are in, saving asks
what happens to them; the answer is stored with the draft, and the deploy
dialog repeats it.

**Who is asked about**: coders who can still continue. That includes
coders who finished but can reopen (inside the reopen time, or a study
that keeps sessions open). Coders who finished for good are only
mentioned: "14 coders finished: nothing changes for them."

| Change | Asked when | Choices |
| --- | --- | --- |
| Sign-in turned **on** | coders joined without signing in | Keep, Block (the default), Cancel |
| Sign-in turned **off** | never | |
| Unit distribution | coders have another way | Keep (the default), Move, Block, Cancel |

- **Keep**: they continue as they were.
- **Move**: they get the new way. Not offered when the new way is a set
  per coder.
- **Block**: they can't continue (`coders.blocked_at`). Shown in the
  Coders table, undone there per coder. It is separate from how a session
  ended: a finished session stays finished.
- **Cancel**: the setting isn't changed.

Example: "6 coders can still continue (2 of them finished, but can
reopen). They get the units of their set. Move them to all units too?"

**A coder who is coding when the deploy blocks them** gets one screen at
their next step: "You can't continue in this study. Your answers are
saved." Their reserved units are freed.

**First finish.** Reopening a session now clears how it ended. A session
keeps the date of its first completion (`first_completed`), so the results
show answers made after it.

## 5. Conditions

An experiment is assigned **at random** or **balanced**. That is always
set (`draw: random | balanced`).

- **A URL parameter can set the condition instead** (`param`, optional):
  the link's value is the condition. A value that isn't a condition is
  refused, as now (as built: 409 when the coder reaches the experiment).
- **A coder without a value is drawn**: a link without the parameter, a
  coder the researcher added, a coder who started before the experiment or
  the parameter existed. They are drawn when they reach the experiment (a
  coder who is past it: when they next continue), as now.
- `draw: url_param` goes. The design upgrade turns it into `balanced` with
  the `param`.
- **The results say how each condition was assigned**: from the link, or
  drawn.

Not in this plan: the researcher changing a coder's condition by hand.

## 6. The coding screen

**A user menu** replaces the door icon. The continue link keeps its own
icon.

- **Who you are**, at the top: the email address, "Participant 12345", or
  "Anonymous".
- **Settings**: theme and keyboard (the two menus there are now).
- **Stop for now**: for a link coder, shows the continue link with
  **Copy**, to go on later on another device; for a signed-in coder, "Sign
  in on any device to continue."
- **Stop for good** replaces "quit this study" and "quit and ask to delete
  my answers". After confirming, a dialog gives the deletion link, to use
  now or keep for later.

## 7. What goes

- `coderKind` (study), `coders.kind`, `InviteSchema`'s two modes, and
  "fixed by the first deploy".
- Everything keyed on expert or crowd is keyed on the setting it is really
  about: the reopen default, the first-deploy dialog, the Overview's card,
  the deletion texts, the recruiter page (join by a link); "My studies" and
  sets (signed in).
- The words "expert coders" and "crowd" as modes, in the UI, help, guide
  and docs. They stay as examples of who a setting is for.

## 8. Existing studies

A migration, and one design upgrade (the next format):

| Now | Becomes |
| --- | --- |
| Study for expert coders | sign-in on; sign-up as its `coderSignup` says |
| Study for a crowd | sign-in off; participant id as its `crowd` says |
| Study with no kind yet | no answer yet; a deploy asks (as built: the deploy is refused until the researcher chooses on the Coders page) |
| Expert coder | `joined_by`: `invited` (`signup` if they registered themselves; as built: always `invited`, since nothing recorded who registered themselves) |
| Crowd coder | `participant_id` if they have one, else `public` |
| Every coder | `distribution`: the study's deployed distribution (as built: else its draft, else `all`; a study for expert coders without a saved distribution gets the draft `own`) |
| Experiment from a URL parameter | `balanced`, with the parameter |

Nothing a coder can do changes by the upgrade. As built: migration
`0004_joining`, the data step `0004_link_conditions` (conditions a link
set are marked `link`) and design format 4;
[pilot-upgrade-0.11.md](pilot-upgrade-0.11.md) has what it means for a
running study.

## 9. Order of work

1. **Contracts**: the join setting and its checks, `joined_by`,
   `distribution` per coder, the change question, the experiment's `param`, the design
   upgrade, the new plan limit.
2. **Server**: the migration; joining by the setting and getting back in
   by `joined_by`; per-coder units in the runtime, the queue counting
   every coding; block; `first_completed`; draft and deploy of both
   settings with the stored answer; conditions; results columns
   (`joined_by`, `coder_units`, blocked, first completed, how a condition was
   assigned); API and MCP.
3. **Coders page**: the two settings, the change dialog, the table's
   columns and actions.
4. **Coding screen**: the anonymous notice, the user menu, Stop for now,
   Stop for good.
5. **The rest**: Overview, deploy dialog, recruiter page, examples, guide,
   help, docs, CHANGELOG, the pilot upgrade document; tests along the way
   and the end-to-end tests once at the end.

## 10. Choices made while writing this

Built as written here:

1. **Both settings apply at a deploy**, and the question is asked when
   saving the draft (§4); the deploy dialog lists the answer, it doesn't
   ask again. Today the link's settings (participant id, at most N
   coders) apply when saved.
2. **Four values of `joined_by`** (§2.2), so the results tell an added
   coder from one who signed up, and a participant id from a public link.
3. **A set per coder excludes sign-up** (§3.1), as today.
4. **An experiment from a URL parameter becomes `balanced`** (§5, §8),
   not `random`.
5. **`signInCodersPerStudy`** as the name and meaning of the new plan
   limit (§2.1).
6. **The keyboard settings move into the user menu** (§6).
