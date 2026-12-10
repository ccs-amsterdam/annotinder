---
title: Coders and their progress
section: Coders
order: 3
summary: The Coders page and the Overview - your expert coders and their email addresses, who has which units and how far they got, and deleting a coder.
---

**Overview** shows the study as a whole; **Coders** shows every coder,
and below them every session. Both refresh while open. For full data,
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

Per loop and share (a coder, a link's set, a condition, or _all units_): **complete**
units out of all, and coders given units.

- **Shared queue**: complete means coded (or agreed on) enough. A full bar
  means done.
- **Otherwise**: every coder who got the unit finished it. A coder who
  stopped keeps the bar from filling, so check **Coders** too.

## The Coders page

At the top you choose who codes: **Expert coders** or **Crowd (one
link)**. You can change it until the study's first deploy, which fixes it.
Until you choose, the study can't be deployed. A crowd's settings
(participant id from a URL parameter, **Max. nr of coders**) are below the
cards; they apply at once, without deploying. See [Links](links.md#who-codes).

The page lists the coders of that kind: your **expert coders**, or a
**crowd's** coders.

Expert coders a study doesn't use are never out of sight: when you chose a
crowd (or haven't chosen) and the study has expert coders, a notice says
_"3 expert coders (with email addresses) aren't used by this study"_, with
**Delete them**. A first deploy as a crowd deletes
them, with their email addresses; the Deploy page says so before you
deploy.

### Expert coders

Expert coders are people you know, each with their own units. **You add
them**, before or after you upload units; nobody becomes one by opening a
link.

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
(the pencil icon), also to fix a typo. Each coder gets a **coder id**, 8 random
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

Then **Make coder set** gives them units (see
[Giving each coder their own units](own-units.md)).

**Allow coders to register themselves** (when each coder doesn't get
their own units): anyone who opens the study link and signs in becomes a
coder. You can limit it to addresses of one domain (`uni.nl`) and to a
maximum number of coders.

| Column                 | Shows                                                       |
| ---------------------- | ----------------------------------------------------------- |
| **Coder**              | the coder id, and their name                                |
| **Email**              | the address they sign in with; confirmed?                   |
| **Pseudonym**          | their pseudonym                                             |
| **Assigned (current)** | their units as deployed: what they have now                 |
| **Assigned (draft)**   | their units in the draft: what they get when you deploy     |
| **Done**               | units they answered (test units and earlier units included) |
| **Remaining**          | deployed units of theirs they haven't answered              |
| **Last active**        | their last answer                                           |

Next to an address, **confirmed** means the coder signed in with it (hover
for when): the address is right. **Not confirmed**: they haven't yet, or
you changed it since.

Click a column's name to sort by it (again: the other way round). The table
starts with who has the most left. A **≠** next to the draft's number
means the draft gives this coder other units than they have now: click it
to read _"The draft assigns different units; deploy to apply."_

Per coder:

- the pencil: their **name**, **email address** and **pseudonym**;
- the hand icon: **move the units they haven't coded** to the other
  coders, those with the fewest left first. Units they coded stay theirs.
  It changes the draft: deploy the units to apply it;
- the bin: [delete the coder](#deleting-a-coder).

### Units without a coder

A notice says how many units **no coder has** (test units aside): among
the deployed units, for instance after you deleted a coder, and in the
draft. Nobody codes those. **Make coder set** → **Assign units without a
value, keep the rest** gives them to the coders you select; then deploy
the units. The same notice is on **Units** and **Deploy**.

### A crowd's coders

With **Crowd (one link)**, a coder appears here when someone starts: one
per **participant id** (from a URL parameter such as a panel's
`PROLIFIC_PID`), or one per session without one. You don't add them. The
table shows the coder id with their participant id (or pseudonym), the
units they answered and when they were last active.

## Sessions

Below the coders, a row per **session**: one coder's run through the study
on a device. A coder who restarted on another device has two. The newest
come first, a hundred at a time (**Show more** for the next); the search
box finds sessions by their coder: pseudonym or coder id, and name, email
address or participant id where you may see them.

| Column            | Shows                                        |
| ----------------- | -------------------------------------------- |
| **Coder**         | the coder id, and their name (or pseudonym); _researcher_ for a session a researcher of the study coded on the crowd link anyway ([What coders see](coder-experience.md)), to leave out of the results |
| **Link**          | the link's label                             |
| **Started**       | first opened the link                        |
| **Last active**   | last answer                                  |
| **Answers**       | all answers, skipped ones included           |
| **Finished in …** | per loop, units with every question answered |

Give loops a label to make this readable. **Ended**: _Complete_ or
_Screened out_ at an [end item](end-items.md), or _Quit_.

## Deleting a coder's data

Coders may withdraw, and laws such as the GDPR can give them a right to
deletion.

### When a coder asks

Coders can **ask**: **Quit and ask to delete my answers** (door icon) or
**Ask to delete my answers** on the last screen. The request shows at the
top of **Sessions**:

- **Delete now**: deletes the session and its answers (**Delete all
  requests** does so for every open request at once);
- **Delete later**: hides the request (e.g. while you find the data in
  your own copies); the row stays marked "deletion requested".

It is a request, not automatic, because you may have downloaded the data,
and paid coders could otherwise take back paid work. Check your consent
text and institution's rules. A coder who writes to you can be found by
name, email address, participant id, pseudonym or coder id.

### Deleting a session yourself

Under **Sessions**: the bin icon in a row, or **Delete a coder's data…** to
find coders by name, email address, participant id, pseudonym or coder
id (one per line), with all their sessions. This deletes for good the
sessions and all their answers (also reset ones). Your own downloads aren't affected: **Deleted coders**
below the table (and `deleted_coders.csv`) lists what was deleted (the
session and the coder id, never the units, a name or an email address), so
you can delete copies too.

For a crowd's coder the dialog asks what the log keeps of their
**participant ids**, and waits for your answer: the ids as they are (to
pass on to the panel), or only their **hash** (SHA-256 of the id as
stored), so the log names nobody. It lists the participant ids with a copy
button. To check later whether a participant's data was deleted, paste
their ids into the search under **Deleted coders**: it finds them either
way.
Their units are handed out again where needed. An expert coder stays, with
their units; a crowd's coder goes with their last session.

### Deleting a coder

The bin icon in a coder's row deletes the **coder**, for good:

- every session of theirs and all their answers, as above;
- the coder, with their name and email address;
- **their units**: they leave the coder set, as deployed and in the draft.
  From that moment those units have no coder: the page says how many.
  Divide them again (**Make coder set**) and deploy the units.

You can add a coder with the same name again afterwards: a new coder (a
new id), without the earlier one's units or sessions.

## What counts as finished

A unit is **finished** when every question of its loop in the live version
is answered or skipped. Adding a question makes finished units unfinished
(see [Changing a design while coding runs](changing-a-live-design.md)).

## Previews don't count

Previews aren't stored, aren't shown here and don't use up queue units.
Test sessions through a real link do count: leave them out of your
analysis.
