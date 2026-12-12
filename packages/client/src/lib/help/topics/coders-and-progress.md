---
title: Coders and their progress
section: Coders
order: 3
summary: The Coders page and the Overview - how coders join, how each coder gets units, who they are and how far they got, blocking and deleting a coder.
---

**Overview** shows the study as a whole; **Coders** shows every coder,
and its **Sessions** tab every session. Both refresh while open. For full data,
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

| Tile                 | Number                                | Below it                                  |
| -------------------- | ------------------------------------- | ----------------------------------------- |
| **Units**            | units in the study                    | coder, condition and part sets            |
| **Coders started**   | coders who answered a question        | all who opened a link; active in 24 hours |
| **Finished codings** | units finished, per coder             | all answers, and the last one             |
| **Active links**     | links not revoked, retired or used up | all links                                 |

### Answers per day

Answers per day (UTC) for the last 30 days; point at a bar for answers and
coders.

### Progress

Per unit questions and share (a coder's set, a condition, a test unit type, or _all units_): **complete**
units out of all, and coders given units.

- **Units that still need coders**: complete means coded (or agreed on)
  enough. A full bar means done.
- **Otherwise**: every coder who got the unit finished it. A coder who
  stopped keeps the bar from filling, so check **Coders** too.

## The Coders page

The page has two tabs: **Coders**, and **Sessions** (see
[Sessions](#sessions)).

Once coders are in, the top of **Coders** says how many, and how many
can still continue: _"8 coders are in; 5 can still continue."_ Then come
two settings, a line each:

- **How coders join**, with **Choose** (later **Change**): **Sign in by
  email** or **By a link, without signing in**. Until you choose, the
  line says _"not chosen yet"_ and the study can't be deployed. See
  [Links](links.md#how-coders-join).
- **Unit distribution**, with **Change**: **All units**, **Units that
  still need coders** or **A set per coder** (see
  [Unit distribution](unit-distribution.md)). With **A set per coder**,
  the form that makes each coder's set is below it (see
  [Making the sets](#making-the-sets)). A study without units has one
  line instead: _"This study has no units: every coder answers the
  questions."_

Both settings are for coders who join after the next deploy. Saving keeps
a setting as a draft (_"Saved; deploy to apply it."_); deploying applies
it.

Below the settings, **The coders** lists every coder of the study,
however they joined, with **Add coders**.

### Changing a setting while coders are in

A coder who is in keeps what they have. They get back in the way they
joined, and they keep their own way of getting units.

When a change affects coders who can still continue, saving asks what
happens to them:

| Change                                               | The question                             | Choices                                   |
| ---------------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| **Sign in by email**, while coders joined by a link  | **Coders who joined without signing in** | **Keep**, **Block**, **Cancel**           |
| A unit distribution other than some coders have      | **Coders who get units another way**     | **Keep**, **Move**, **Block**, **Cancel** |

- **Keep**: they continue as they were.
- **Move**: they get the new way of getting units. It isn't offered when
  the new way is **A set per coder**.
- **Block**: they can't continue. Their answers stay, and you can undo it
  per coder (see [The coders table](#the-coders-table)). Below **Block**
  you write what they see; it starts with the default text.
- **Cancel**: the setting isn't changed.

The question counts the coders who can still continue, also those who
finished but can go back to their answers. Coders who finished for good
are only mentioned: nothing changes for them.

Your answer is kept with the draft. The setting's line repeats it (_"At
the next deploy: 6 coders keep the units of their set."_), and so does
the **Deploy** page, under **Coders who are in**. The next deploy applies
it. Turning sign-in off asks nothing: coders who sign in keep doing so.

A blocked coder sees your message (by default _"You can't continue in
this study. Your answers are saved."_) where the unit would be. The user
menu stays: they can still stop for good and ask for their answers to be
deleted.

### Coders who sign in

With **Sign in by email**, coders are people you know. **You add them**,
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
- below the box you see what was read, with what is wrong per line (an
  address that already exists, a line without an address). Nothing is
  saved until every line is right.

A **name** is optional: without one, the coder gets the name of their
login the first time they sign in. It is 1 to 64 characters, without `;`
or `#`, and two coders may have the same name. You can change it any time
(**Edit…** in the coder's menu), also to fix a typo. Each coder gets a **coder id**, 8 random
characters such as `k7m2q9xt`: what your results call the coder (the
`coder` column), and what the units' [coder set](sets.md) holds; **it
never changes**. And a **pseudonym** ("fast blue heron"), which you can
change too, or make from the name or address (`k***s@uni.nl`: how many
first and last characters, whether the domain stays). The coder
[signs in](links.md#login) with their **email address**. You can change
it any time.

Names, email addresses and participant ids are personal data: you see
them here, and a download holds them only if you choose so. Coder ids and
pseudonyms may go anywhere, but a pseudonym made from a name or an address
holds a hint of who the coder is.

> You enter these addresses before your coders ever log in. Tell them, and
> mention it in your information to coders.

**Anyone with the link can sign up** (a tick box under **Sign in by
email**, in the **How coders join** dialog): anyone who opens the study's
link and signs in becomes a coder, named after their login. You can limit
it with **Only addresses at** (one domain, `uni.nl`) and **At most …
coders**. It doesn't go with **A set per coder**: a set is for coders you
add yourself.

### Making the sets

With **A set per coder**, one form makes each coder's set (see also
[Giving each coder their own units](own-units.md)):

- **Coders**: the coders' email addresses, one per line, optionally with
  a name (`bob@uni.nl, Bob`). It starts with the study's coders who sign in. A
  new address makes a new coder when you save. A coder whose address you
  remove gets no units, but stays a coder.
- **Coders per unit**: how many coders get each unit. 1 means no overlap
  between coders.
- **Test units**: per type (units everyone codes, practice, gold) the current number,
  and a number to change it. **Keep the current test units** is ticked at
  first: the test units stay as they are. Untick it to add or remove units
  of a type at random; the other test units stay.
- **Units without a coder**: how many units get no coder, to give out
  later, for instance to the coder who finishes first.

**Save the sets** writes the draft's coder set; deploying applies it.
Units a coder already coded always stay theirs. The other units are
divided anew, at random, each time you save. Without units, the form says
to upload them on the **Units** page first.

### The coders table

| Column          | Shows                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Coder**       | the coder id, and their name, email address, participant id or pseudonym; **Coding now** while they have the coding screen open |
| **Email**       | the address they sign in with; confirmed?                                                                                       |
| **Joined**      | how they joined: _Added by you_, _Signed up_, _Participant id_ or _Public link_                                                 |
| **Pseudonym**   | their pseudonym                                                                                                                 |
| **Units**       | how they get units: _All units_, _Their set_ or _Units that still need coders_                                                  |
| **Coded**       | the units they coded; with a set, done / assigned                                                                               |
| **Set (draft)** | the units of their set in the draft, what they get when you deploy                                                              |
| **Access**      | whether they can go on: _Open_, _Finished_, _Screened out_, _Blocked_ or _Paused_                                               |
| **Last active** | their last answer                                                                                                               |

**Email** shows when a coder signs in. **Units** shows only when coders
get units in different ways, or another way than the **Unit
distribution** gives new coders. **Set (draft)** shows only while the
draft gives some coder other units than they have now.

Next to an address, **confirmed** means the coder signed in with it (hover
for when): the address is right. **Not confirmed**: they haven't yet, or
you changed it since.

Click a column's name to sort by it (again: the other way round). The table
starts with who is least far.

Each coder has a menu: the **⋯** button at the end of their row, or a
right-click on the row (on a phone: the **⋯** button). With the keyboard,
go to the row and press Shift+F10 or the menu key.

- **Edit…**: their **name**, **email address** and **pseudonym** (for a
  coder who joined by a link: their pseudonym);
- **Give units to other coders…** (coders who sign in): move
  the units of their set they haven't coded to the other coders (those
  with the fewest left first), to one coder or to a new coder; or copy
  units. Units they coded stay theirs. It changes the draft: deploy the
  units to apply it;
- **Change how they get units…** (below);
- **Block…** the coder, or **Unblock** a blocked one. **Block** asks what
  the coder sees (it starts with the default text). A blocked coder can't
  continue; their answers stay. Hover over _Blocked_ for when, and what
  they are told. **Unblock** lets them in again;
- **Delete…**: [delete the coder](#deleting-a-coder).

To do this for several coders at once, tick them: the box at the start
of each row, or the one above for all. Shift-click ticks a range,
Ctrl-click (Cmd-click on a Mac) on a row adds or removes one. On a phone,
press a row long to start, then tap the others. A bar above the table
says how many are selected, with **Change how they get units…**,
**Block…**, **Unblock** and **Delete…** for all of them. Escape clears the
selection.

### How a coder gets units

Every coder has their own way of getting units. They get it when they
join: the study's **Unit distribution** at that moment.

| The **Units** column             | The coder gets                |
| -------------------------------- | ----------------------------- |
| **All units**                    | every unit                    |
| **Their set**                    | the units of their set        |
| **Units that still need coders** | units that still need coders  |

To change it, choose **Change how they get units…** in the coder's menu
(or in the bar, for the selected coders), choose another way and click
**Save**. It applies at once, without a deploy, and
the answers they gave stay. **Their set** is only for coders who sign in.

### Units without a coder

A notice says how many units **no coder has** (test units aside): among
the deployed units, for instance after you deleted a coder, and in the
draft. Nobody codes those. The notice says: _"Divide them over the coders
(A set per coder), then deploy the units."_ Saving the sets
([Making the sets](#making-the-sets)) gives them to the coders, apart
from the number you leave without a coder. The same notice is on
**Units** and **Deploy**, with **Open Coders**.

### Coders who join by a link

With **By a link, without signing in**, a coder appears here when someone
starts: one per **participant id** (when the link carries one, such as a
panel's `PROLIFIC_PID`), or one per session without one. You don't add
them. The table shows the coder id with their participant id (or
pseudonym), **Joined** (_Participant id_ or _Public link_), the units
they coded and when they were last active.

## Sessions

The **Sessions** tab has a row per **session**: one coder's run through the study
on a device. A coder who restarted on another device has two. The newest
come first, a hundred at a time (**Show more** for the next); the search
box finds sessions by their coder: pseudonym or coder id, and name, email
address or participant id where you may see them.

| Column            | Shows                                                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Coder**         | the coder id, and their name (or pseudonym); _researcher_ for a session a researcher of the study coded on the study's link anyway ([What coders see](coder-experience.md)), to leave out of the results |
| **Link**          | the link's label                                                                                                                                                                                         |
| **Started**       | first opened the link                                                                                                                                                                                    |
| **Last active**   | last answer                                                                                                                                                                                              |
| **Answers**       | all answers, skipped ones included                                                                                                                                                                       |
| **Finished in …** | per unit questions, units with every question answered                                                                                                                                                   |

Give unit questions a label to make this readable. **Ended**: _Complete_
or _Screened out_ at [End here](end-items.md), or _Quit_.

## Deleting a coder's data

Coders may withdraw, and laws such as the GDPR can give them a right to
deletion.

### When a coder asks

Coders can **ask** with their **deletion link**. They get it on the last
screen: at once after **Stop for good** (in the user menu), or with **Ask
to delete my answers**. They tick _I want my answers deleted_, and
**Ask now** sends the request; the link also
works later, on any device. The request shows at the
top of the **Sessions** tab, and the tab's label counts them
(_Sessions (2 deletion requests)_):

- **Delete now**: deletes the session and its answers (**Delete all
  requests** does so for every open request at once);
- **Delete later**: hides the request (e.g. while you find the data in
  your own copies); the row stays marked "deletion requested".

It is a request, not automatic, because you may have downloaded the data,
and paid coders could otherwise take back paid work. Check your consent
text and institution's rules. A coder who writes to you can be found by
name, email address, participant id, pseudonym or coder id.

### Deleting a session yourself

On the **Sessions** tab: the bin icon in a row, or **Delete a coder's data…** to
find coders by name, email address, participant id, pseudonym or coder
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
stays, with their units; a coder who joined by a link goes with their
last session.

### Deleting a coder

**Delete…** in a coder's menu (or in the bar, for the selected coders)
deletes the **coder**, for good:

- every session of theirs and all their answers, as above;
- the coder, with their name and email address;
- **their units**: they leave the coder set, as deployed and in the draft.
  From that moment those units have no coder: the page says how many.
  Divide them again ([Making the sets](#making-the-sets)) and deploy the
  units.

You can add a coder with the same name again afterwards: a new coder (a
new id), without the earlier one's units or sessions.

## What counts as finished

A unit is **finished** when every question of its unit questions in the live version
is answered or skipped. Adding a question makes finished units unfinished
(see [Changing a design while coding runs](changing-a-live-design.md)).

## Previews don't count

Previews aren't stored, aren't shown here and don't use up queue units.
Test sessions through a real link do count: leave them out of your
analysis.
