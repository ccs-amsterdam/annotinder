---
title: Coders and their progress
section: Coders
order: 3
summary: The Coders page and the Overview - who the coders are, how they get units, how far they got, blocking and deleting a coder.
---

**Overview** shows the study as a whole; **Coders** shows every coder,
and their sessions. Both refresh while open. For full data,
download the [results](results.md).

## The Overview page

### Status

| Shows            | Meaning                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| **Not deployed** | coders can't start yet                                                     |
| **Live**         | coders can work                                                            |
| **Paused**       | nothing new starts; coders save what is open and continue after **Resume** |
| **Live version** | the version coders get; click to open it                                   |
| **Draft**        | changes not deployed yet                                                   |

**Pause** and **Resume** are on the **Deploy** page, with deploying.

### Numbers

| Tile                 | Number                         | Below it                                  |
| -------------------- | ------------------------------ | ----------------------------------------- |
| **Units**            | units in the study             | coder sets, group sets and part sets      |
| **Coders started**   | coders who answered a question | all who opened a link; active in 24 hours |
| **Finished codings** | units finished, per coder      | all answers, and the last one             |
| **Link**             | open, revoked or not yet       | opens **Coders**                          |

### Answers per day

Answers per day (UTC) for the last 30 days; point at a bar for answers and
coders.

### Progress

Per unit block and share (a coder's set, a group, a test unit type, or _all units_): **complete**
units out of all, and coders given units.

- **Automatically divide units**: complete means coded (or agreed on)
  enough. A full bar means done.
- **Otherwise**: every coder who got the unit finished it. A coder who
  stopped keeps the bar from filling, so check **Coders** too.

## The Coders page

At the top of **Coders**, the study's link: **Copy link**, whether it is
open, and its menu (**⋯**) to make a new link, revoke or reopen it, and
see earlier links; for a crowd also **Link with values…** and **Recruiter
page** (see [The study's link](links.md)). Before the first deploy, a line
says the study gets its link when you deploy it. Once coders are in, a line says how many, and how many
can still continue: _"8 coders are in; 5 can still continue."_

Then [the setup](#the-setup): the choices you make once. A team then has
a line that says who the coders are, such as _"Coders: a team: coders
sign in · Contact person in Settings"_. A crowd with unit groups has
them below (see [Unit groups](#unit-groups)). With **Automatically divide
units**, a card shows their progress once deployed (see
[Units that still need coders](shared-queues.md)). With **I assign
them**, a table counts the units by their number of coders (see
[Assigning units](#assigning-units)).

Below, **The coders** lists every coder of the study, with **Add
coders** for a team, and at the bottom **Coders' data**: deletion
requests, resetting answers and deleting a coder's data (see
[Deleting a coder's data](#deleting-a-coders-data)). When coders ask for
their answers to be deleted, a notice at the top of the page says how
many, with a link to it.

## Who the coders are

You choose it when you make the study, and it stays (to change it, copy
the study): **A team**, people you add by email address who sign in
(or who join with the link, with **Anyone with the link can join**), or
**A crowd**, who come by a link. **Settings** shows
it on its **Study** tab; the [contact person](#the-contact-person) is on its **Access** tab. See
[The study's link](links.md#a-team-or-a-crowd).

## The contact person

**Contact person**, in **Settings** › **Access**, is one of the
study's people (see [Working together](working-together.md)); at first,
whoever made the study. Coders see their name and address where they may
need you: on a team's join screen, when their link was used on another
device, and when the study is closed to them (paused, their time is up,
blocked, screened out). A crowd's coders see it only with **Show the
contact person to coders** (on by default). To take away the contact
person's role, choose another contact person first.

## The setup

The first time, **Coders** says what to choose, with **Set up**. The
dialog asks each question with nothing chosen; **Save** works once each
is answered. Afterwards the page shows what you chose, with **Change
setup**.

A team:

- **Who can join?** **The coders I add**, or **Anyone with the link**
  (see [below](#anyone-with-the-link-can-join)).
- **At most … coders who sign in**: added by you or joined with the
  link. Empty: no limit.
- **How are units assigned to coders?** (see
  [How coders get units](#how-coders-get-units)). With **I assign them**,
  **Max coders per unit**: no unit gets more coders than this, when
  distributing or adding units. 1 means no overlap between coders.

A crowd:

- **Assign coders to unit groups?** (see [Unit groups](#unit-groups)).
- **How are units divided?** (see
  [How coders get units](#how-coders-get-units)).
- **How do coders take part?** (see
  [How a crowd takes part](#how-a-crowd-takes-part)).
- **At most … coders**: the sample size; then the link says the study is
  full. Empty: no limit.

The setup is a draft: coders get it when you deploy (_"Saved as a draft:
coders get it when you deploy."_), all of it at once, for every coder. On
**Deploy** it is the **Coders setup** change, which you can also leave
out for later. A study you deploy before setting
this up gets the default: a team **I assign them**, a crowd **Everyone
codes all units** (deploying warns of it).

## How coders get units

| A team                                               | A crowd                        |
| ---------------------------------------------------- | ------------------------------ |
| **I assign them**: each coder the units of their set | **Everyone codes all units**   |
| **Automatically divide units**                       | **Automatically divide units** |

With unit groups, a crowd's choices read **Everyone codes all units in
their group** and **Automatically divide units within their group**.
**Automatically divide units** has its numbers in the same dialog (see
[Units that still need coders](shared-queues.md)). See
[Handing out units](unit-distribution.md).

A team can switch while the study runs; the dialog says what it does:

- **I assign them → Automatically divide units**: the units a coder was
  assigned and hasn't coded go back. Switching back means assigning them
  again.
- **Automatically divide units → I assign them**: no harm. Units a coder
  coded stay theirs; the other units are unassigned.

## Unit groups

A crowd can assign its coders to unit groups: each coder gets a group
and codes its units. Use this if you expect the unit sets to affect the
answers or the coders, and you want to analyse or control for it. You can
also use the group names in the Questions editor:
`$coder.groups.<group set>`, e.g. `$coder.groups.tone.is("positive")`.

Answer **Assign coders to unit groups?** with **Yes**. A **group set**
holds groups of units: a unit can be in several groups, and a unit in
none of them is for every group. A study can have
several group sets, e.g. `tone` and `length`. **Assign groups…** offers
two ways:

- **Make them from a column of the units**: on **Units**, **Create
  special set…** → **From a column**, into a new group set (see
  [Sets from a column](sets.md#sets-from-a-column)). Groups made so turn
  **Yes** on.
- **Divide the units into groups**: the Units page's **Make groups** (see
  [Making them in AnnoTinder](sets.md#making-them-in-annotinder)): a new
  group set (its name is how the design reads it) or one there is, the
  groups by their names or a number of groups (`g1`, `g2`, …), how many
  groups each unit is in, and optionally columns to order and stratify
  by. Test units are for every group.

Each group set shows its groups, with their units and coders; with many
groups, a dropdown. Click a group to see only its coders in the table.
The bin icon next to a group set deletes it (the units stay); deploying
applies it. While the design reads the group set
(`$coder.groups.<group set>`), take that out first. **No** is off while
there are group sets: delete them first.

A coder gets a group in each group set at their first unit block, so
coders screened out before it never take a place: the group with the
fewest places taken. A place counts while the coder is active or
finished; their time to finish running out frees it. With several group
sets, choose whether each group set is balanced on its own or the
combinations of groups. A coder's units are those of their group in every
group set where the unit has a value. A team has no unit groups.

## How a crowd takes part

**How do coders take part?**

- **Individual links with a participant id**: each coder's link carries
  their id in a URL parameter (`participant_id`, or the one your panel
  uses, such as `PROLIFIC_PID`; optionally a pattern it must match). A
  link without it doesn't work. Coders can be linked across studies or to
  a panel company. The same link opened on another device gets the
  message that this link was used on another device: on their own device
  the coder continues there, or makes a continue link there. A coder who
  lost their device starts over. Someone who didn't start it writes to
  the [contact person](#the-contact-person).
- **A single link**: anyone with the link can take part; every visit
  without a session on that device is a new coder.

See [Online panels](online-panels.md).

## The coders

### Coders who sign in

A team's coders are people you know. **You add them**,
before or after you upload units.

**Add coders** takes a list, one coder per line:

```
anna@uni.nl
bob@uni.nl, Bob
carla@uni.nl; Carla de Vries
```

- an **email address**, which the coder signs in with, optionally with a
  **name**, with a comma, a semicolon or a tab between them. A first line
  `email,name` is skipped;
- while you type, people you did team studies with are suggested
  (marked _known_; see [Connections](working-together.md#connections));
- below the box you see what was read, with what is wrong per line (an
  address that already exists, a line without an address). Nothing is
  saved until every line is right.

A **name** is optional: without one, the coder gets the name of their
login the first time they sign in. It is 1 to 64 characters, without `;`
or `#`, and two coders may have the same name. You can change it any time
(**Edit…** in the coder's menu), also to fix a typo. Each coder gets a **coder id**, 8 random
characters such as `k7m2q9xt`: what your results call the coder (the
`coder` column), and what the units' [coder set](sets.md) holds; **it
never changes**. And a **pseudo-ID** ("fast blue heron"), which you can
change too, or make from the name or address (`k***s@uni.nl`: how many
first and last characters, whether the domain stays). The pseudo-ID works
as a real, unique id: it names the coder in downloads and analyses, so
changing it can break analyses made with the old one. The coder
[signs in](links.md#login) with the account of their **email address**.
You can change the address any time: the coder then signs in with the
account of the new one.

### Joining

A coder you added is _Invited_ (the **Joined** column) until they sign
in on the study's link and press **Join**. The join screen shows the
study, its researchers and that they will see each other's name and
email address. Before that, they get no units and nothing of theirs is
stored. A coder can **Leave** the study on their Code page, and ask for
their answers to be deleted: the column then says _Left_, and the request
shows under **Coders' data**. A coder who left can't come back in.

### Claim links

A coder without an address (or whose address isn't theirs) can't sign in.
**Copy claim link…** in the coder's menu gives a link that makes whoever
signs in through it and presses **Join** this coder, with their
account's address. It works
once, for 30 days; a new link replaces the old one. Send it to that
person only. The **Email** column shows _not linked_ for a coder without
an address. Deploying warns of coders who aren't linked yet.

A coder without an address who coded on a device can go on there: the
device asks them to sign in and press **Join**, and they become this
coder, as with a claim link. After the update to 0.11, a coder's old
personal link works as their claim link for 90 days.

### Anyone with the link can join

In the setup, under **Who can join?**, a team can let anyone who signs in on
the study's link and presses **Join** become a new coder (_Signed up_), optionally only with
an address at one domain (`uni.nl`, or `*.uni.nl` with its subdomains).
They count toward the most coders. With **Automatically divide units**
they start at once; with **I assign them** they see _"You've joined. The
researchers haven't given you units yet."_ until you give them units.

Names, email addresses and participant ids marked personal data are
personal data: you see them here, and a download holds them only if you choose so. Coder ids and
pseudo-IDs may go anywhere, but a pseudo-ID made from a name or an address
holds a hint of who the coder is.

> You enter these addresses before your coders ever log in. Tell them, and
> mention it in your information to coders.

### Assigning units

With **I assign them** (see also
[Giving each coder their own units](own-units.md)):

- **A table** counts the units by their number of coders (0 up to the
  setup's max coders per unit): **unassigned** (no coder yet), **assigned** and
  **done** (every coder of the unit coded it). Test units aren't counted.
- **Test units**: how many of each kind (units everyone codes, practice,
  check). Every coder gets them, besides their own units. **Assign test
  units** (or **Reassign test units**) makes them from the units with the
  most coders; a single unit's kind is in its menu on the **Units** page.
  A test unit that becomes a normal unit keeps the coders who coded it.
- **Uncoded**, a column of the coders table: the units of the coder's set
  they haven't coded. Click the number (or the ± icon) to set it: from 0
  to the most this coder can get. **Remove all** takes their uncoded units
  away (off when there are none); **Max** gives them units that have fewer
  coders than the max coders per unit, those with the fewest first (off
  when every unit the coder lacks has that many: raise the max in the
  setup).
- **Distribute units over the selected coders (all)**: the Units page's
  dialog (see [Making them in AnnoTinder](sets.md#making-them-in-annotinder))
  for the selected coders (none selected: all of them): units that can
  still take a coder go to them. **Divide evenly** gives each as many new
  units; **Fewest uncoded first** gives units first to those with the
  fewest uncoded units left. It always keeps to the max coders per unit, and
  writes the draft's coder set at once (it waits while **Uncoded**
  have unsaved changes).
- **Import assignments…**: a CSV file with the columns `id` (the unit),
  `email` (its coder) and optionally `order` (its place in the coder's
  units; all of a coder's rows or none). It replaces the draft's coder
  set. Addresses without a coder are listed, with **Add these coders**;
  then import again. To assign by the units' data, filter the units on
  **Units**, then **Distribute units over coders** with **The units of
  the filter**.

The **Uncoded** changes are a draft of the page: a changed number shows in colour,
with the change (+3, −2) below it. **Save** writes the draft's coder set,
all changes together; **Revert** forgets them. Leaving the page with
changes asks whether to save them, throw them away, or stay. Deploying
applies the coder set. Units a coder coded always stay theirs. Without
units, the page says to upload them on the **Units** page first.

### The coders table

| Column           | Shows                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Coder**        | the coder id, and their name, email address, participant id or pseudo-ID                                                |
| **Email**        | their address; confirmed?                                                                                               |
| **Joined**       | how they came in: _Added by you_, _Signed up_, _Participant id_ or _Public link_                                        |
| **Pseudo-ID**    | their pseudo-ID                                                                                                         |
| **Coded**        | the units they coded; with a set, done / assigned                                                                       |
| **Uncoded**      | a team, **I assign them**: the units of their set they haven't coded, which you can set (see [above](#assigning-units)) |
| **Max units**    | a team, **Automatically divide units**: the most units they get, the default or their own (**Set a custom max…**)       |
| **Set (draft)**  | the units of their set in the draft, what they get when you deploy                                                      |
| **Access**       | whether they can go on: _Open_, _Finished_, _Screened out_, _Blocked_, _Paused_ or _Time's up_                          |
| **Last session** | their last answer or session start; **Coding now** while they have the coding screen open                               |

**Email** shows when a coder signs in. **Set (draft)** shows only while the
draft gives some coder other units than they have now.
_Time's up_: the [time to finish](coder-experience.md#time-to-finish) is
over before they completed the study; their answers stay.

Next to an address, **confirmed** means the coder signed in (hover
for when): the address reaches them. **Not confirmed**: they haven't yet, or
you changed it since.

Click a column's name to sort by it (again: the other way round). The table
starts with who is least far.

Each coder has a menu: the **⋯** button at the end of their row, or a
right-click on the row (on a phone: the **⋯** button). With the keyboard,
go to the row and press Shift+F10 or the menu key.

- **Edit…**: their **name**, **email address** and **pseudo-ID** (for a
  crowd's coder: their pseudo-ID; it also shows their participant id and
  [details from the link](session-parameters.md#coder-details));
- **Sessions…**: [their sessions](#sessions) (off before their first);
- **Copy claim link…** (a team's coder without an account): see
  [Claim links](#claim-links);
- **Give units to other coders…** (coders who sign in): move
  the units of their set they haven't coded to the other coders (those
  with the fewest left first), to one coder or to a new coder; or copy
  units. Units they coded stay theirs. It changes the draft: deploy the
  units to apply it;
- **Block…** the coder, or **Unblock** a blocked one. **Block** asks what
  the coder sees (it starts with the default text). A blocked coder can't
  continue; their answers stay. Hover over _Blocked_ for when, and what
  they are told. **Unblock** lets them in again;
- **Delete…**: [delete the coder](#deleting-a-coder).

A blocked coder sees your message (by default _"You can't continue in
this study. Your answers are saved."_) where the unit would be. The user
menu stays: they can still stop for good and ask for their answers to be
deleted.

To do this for several coders at once, tick them: the box at the start
of each row, or the one above for all. Shift-click on a box ticks a
range. On a phone,
press a row long to start, then tap the others. A bar above the table
says how many are selected, with **Block…**, **Unblock** and **Delete…** for all of them (with units divided
automatically, also **Set a custom max…**). Escape clears the selection.

**Set a custom max…** (a team, **Automatically divide units**): the most
units these coders get, per part, in place of the default (**Units per
coder**, _at most_, in the card above), or **Use the default** again. It is
stored on the coder and applies at once.

### Units without a coder

A notice says how many units **no coder has** (test units aside): among
the deployed units, for instance after you deleted a coder, and in the
draft. Nobody codes those. The notice says: _"Assign them to coders (Uncoded
in the coders table), then deploy the units."_ (see
[Assigning units](#assigning-units)). The same notice is on **Units** and
**Deploy**, with **Open Coders**.

### A crowd's coders

In a crowd's study, a coder appears here when someone
starts: one per **participant id** (when the link carries one, such as a
panel's `PROLIFIC_PID`), or one per session without one. You don't add
them. Their pseudo-ID is their participant id (when it is at most 64
characters, without `;` or `#`, and no other coder has it), else three
random words. Tick **The participant id is personal data** where the ids
tell who someone is (an email address, a student number): new coders then
get three random words, and the participant id is shown only to who may
see coders' personal data. Coders who joined keep their pseudo-ID. The table shows the coder id with their participant id (or
pseudo-ID), **Joined** (_Participant id_ or _Public link_), the units
they coded and their last session.

## Sessions

**Sessions…** in a coder's menu lists their **sessions**: each one run
through the study on a device. A coder who restarted on another device
has two. The newest come first, a hundred at a time (**Show more** for
the next).

| Column            | Shows                                                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Coder**         | the coder id, and their name (or pseudo-ID); _researcher_ for a session a researcher of the study coded on the study's link anyway ([What coders see](coder-experience.md)), to leave out of the results |
| **Link**          | the link's label                                                                                                                                                                                         |
| **Started**       | first opened the link                                                                                                                                                                                    |
| **Last active**   | last answer                                                                                                                                                                                              |
| **Answers**       | all answers, skipped ones included                                                                                                                                                                       |
| **Finished in …** | per unit block, units with every question answered                                                                                                                                                       |

Give unit blocks a label to make this readable. **Ended**: _Complete_
or _Screened out_ at [End here](end-items.md), or _Quit_.

## Deleting a coder's data

Coders may withdraw, and laws such as the GDPR can give them a right to
deletion.

### When a coder asks

Coders can **ask** with their **deletion link**. They get it on the last
screen: at once after **Stop for good** (in the user menu), or with **Ask
to delete my answers**. They tick _I want my answers deleted_, and
**Ask now** sends the request; the link also
works later, on any device. A team's coder can also choose **Leave and
ask to delete my data** on their Code page: that asks for every session
of theirs in the study, and their Code page says _Deleted_ once none is
left. The request shows under **Coders' data**,
and a notice at the top of the page counts them
(_2 coders ask to delete their answers_):

- **Delete now**: deletes the session and its answers (**Delete all
  requests** does so for every open request at once);
- **Delete later**: hides the request (e.g. while you find the data in
  your own copies); the row stays marked "deletion requested".

It is a request, not automatic, because you may have downloaded the data,
and paid coders could otherwise take back paid work. Check your consent
text and institution's rules. A coder who writes to you can be found by
name, email address, participant id, pseudo-ID or coder id.

### Deleting a session yourself

In a coder's **Sessions…**: the bin icon in a row; or under **Coders' data**, **Delete a coder's data…** to
find coders by name, email address, participant id, pseudo-ID or coder
id (one per line), with all their sessions. This deletes for good the
sessions and all their answers (also reset ones). Your own downloads aren't affected: **Deleted coders**
below the table (and `deleted_coders.csv`) lists what was deleted (the
session and the coder id, never the units, a name or an email address), so
you can delete copies too.

For a coder with a participant id the dialog asks what the log keeps of their
**participant ids**, and waits for your answer: the ids as they are (to
pass on to the panel), or only their **hash** (SHA-256 of the id as
stored), so the log names nobody. It lists the participant ids with a copy
button. To check later whether a participant's data was deleted, paste
their ids into the search under **Deleted coders**: it finds them either
way.
Their units are handed out again where needed. A coder who signs in
stays, with their units; a crowd's coder goes with their
last session.

### Deleting a coder

**Delete…** in a coder's menu (or in the bar, for the selected coders)
deletes the **coder**, for good:

- every session of theirs and all their answers, as above;
- the coder, with their name and email address;
- **their units**: they leave the coder set, as deployed and in the draft.
  From that moment those units have no coder: the page says how many.
  Assign them again ([Assigning units](#assigning-units)) and deploy the
  units.

You can add a coder with the same email address again afterwards: a new
coder (a new id), without the earlier one's units or sessions.

## What counts as finished

A unit is **finished** when every question of its unit block in the live version
is answered or skipped. Adding a question makes finished units unfinished
(see [Changing a design while coding runs](changing-a-live-design.md)).

## Previews don't count

Previews aren't stored, aren't shown here and don't use up queue units.
Test sessions through a real link do count: leave them out of your
analysis.
