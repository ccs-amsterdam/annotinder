---
title: Links
section: Coders
order: 1
summary: The link coders open to start - one per study, for its expert coders or its crowd, with coder ids, participant ids, sign-in and a maximum number of coders.
---

Coders start by opening a **link**, listed under **Links**.
The first deploy makes the study's link: you don't create it by hand.
Every coder gets the same link.

## Who codes

A study has **expert coders** or a **crowd**. You choose in the design:
**Who codes**, above the item tree. A new design shows the two as cards;
deploying needs the choice. You can change it until the study's first
deploy, which fixes it: from then on **Who codes** says "fixed since the
first deploy" and shows only that kind's options.

| Who codes            | For                                                                              | Links                    |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------ |
| **Expert coders**    | coders you know, each with their own units (content analysis, trained coders)    | one link; coders sign in |
| **Crowd (one link)** | anyone with the link (a panel, a newsletter; annotation at scale, an experiment) | one link                 |

**Expert coders**: you add your coders on **Coders**, each with their
email address, and the units' **coder set** (`coder_set`) names the
coder(s) of each unit; **Create coder set…** makes one. Send all coders
the one link from **Links**. They sign in with the email address you gave
them, and get their own units. Deploying is refused while a coder in the
coder set has no address.

See [Giving each coder their own units](own-units.md).

**Crowd (one link)**, optionally with:

- **Participant id from a URL parameter**, e.g. a panel's `PROLIFIC_PID`
  (see [Coder ids](#coder-ids));
- **Max. nr of coders**: the sample size (see
  [Max. nr of coders](#max-nr-of-coders)).

Whether its units are divided among the coders is set per unit loop
(see [Shared queues](shared-queues.md)). Groups that should get other
links or units: an [experiment](experimental-conditions.md), optionally
with its condition from a URL parameter.

Unit settings only matter once the design has a unit loop; specific
coders without units is fine (e.g. a survey of experts).

## Retired links

A **retired** link takes no new coders: they see _"This link is no longer
active"_. Coders who started keep working. Retired links are listed apart.
A study whose links are all retired gets a new one when you deploy.

## Coder ids

Every coder has a **coder id**: 8 random characters such as `k7m2q9xt`,
made by AnnoTinder, the same in every download of the study, and saying
nothing about the person. It is the `coder` column of the results, to link
to your other data. In the design: `$session.coder`. Each coder also has a
**pseudonym** ("fast blue heron") you can change on **Coders**.

What says who the coder is (their name, email address or a panel's
participant id) is personal data: you see it on **Coders**, and a download
holds it only if you choose so (see [Results](results.md)). In the design:
`$session.coder_name`, `$session.participant_id`, `$session.email` and
`$session.pseudonym`.

| Invitation                                  | Who the coder is                                        |
| ------------------------------------------- | ------------------------------------------------------- |
| Expert coders                               | the coder with the address they sign in with            |
| One link                                    | a new coder per session                                 |
| One link, participant id from URL parameter | the coder with that participant id (new the first time) |

**Participant id from a URL parameter**: name the **URL parameter**,
optionally a **Pattern** (e.g. `[0-9]{6}`), and whether it is **Required**
(default: a link without it doesn't start). Copied links end in
`PROLIFIC_PID=<participant id>`: fill it in, or let a panel do so (see
[Online panels and crowd coding](online-panels.md)). The same participant
id (also in other capitals) is the same coder. The parameter can't be
called `link`, `transfer`, `login` or `source`: every study link uses those
itself.

A participant id is a label, **never a key**: anyone could type it.
Opening a link with a participant id that already has
a session elsewhere shows _"You already started on another device"_, with
how to continue there. Only if they can't get back can they start a new,
empty session; the results then have two `session_id`s with the same
`coder`. Often? A link with a participant id may have been shared.

One coder can have **at most 5 sessions** in a study. After that the
coder sees _"You can't start another session"_ and has to continue where
they started. If they really can't, delete one of their sessions (see
[Coders and progress](coders-and-progress.md)); a deleted session no
longer counts.

## Coming back to a session

Without sign-in, a session lives in the browser where it started: opening
the link there continues it. **Continue on another device** moves it (see
[What coders see](coder-experience.md)). Expert coders sign in, so their
session follows their account: they open the link on another device and
sign in.

> On a **shared computer** (a lab), a second person opening the same link
> without a participant id continues the first person's session. Give
> each person a participant id in their link, or use private windows.
> Expert coders choose **Sign in with another account** at the top of the
> coding screen, which shows who is signed in ("Signed in as … (N
> units)").

## Max. nr of coders

One link's **Max. nr of coders** (in the design) is the most sessions it
starts; after that it is _used up_ for new coders, and started coders
continue. To change it, change the design and deploy again.

## The list of links

| Column     | Shows                                                    |
| ---------- | -------------------------------------------------------- |
| **Label**  | "Open link"                                              |
| **Link**   | **Copy link**, with placeholders for required parameters |
| **Uses**   | coders started (and the maximum)                         |
| **Status** | _open_, _used up_, _revoked_ or _retired_                |

A link has no settings of its own: they come from the design. **Revoke**
stops new sessions (started coders keep working); **Reopen** undoes it.
**New link** (key icon) gives a new address, e.g. when it was shared too
widely; coders who started keep working.

## Login

Coders sign in with the server's login. Who **must**, who **may**, and
whether you see their address:

- **Expert coders** must. Their address must be the email address of a
  coder with units (others see _"This email address has no access to this
  study"_). You enter the addresses on **Coders**; deploying is refused
  while a coder with units has none. They continue on another device by
  signing in there, not with a transfer link;
- **A crowd's coders** never have to sign in. Whether they may is not a
  setting of your study but of your **plan** on this server, and off
  unless the server's admins turned it on: ask them. Where it is off,
  crowd coders aren't offered **Log in**, and continue on another device
  with the QR code or link under **Continue on another device**.

Where sign-in is required, the address a coder signed in with is stored
(`email` in the results) and you can delete a coder's data by email.

Being logged in on the server is not the same as signing in to your
study. Where signing in is the coder's choice, their account is used only
after they chose **Log in** in your study. Someone who opens your link while
logged in for something else (another study, or you testing your own
link as a researcher) codes without an account: no address is stored, and
a second link in the same browser starts its own session.
