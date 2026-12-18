---
title: The study's link
section: Coders
order: 1
summary: The link coders open to start - one per study - and who comes in by it, a team who sign in or a crowd, with coder ids, participant ids and a maximum number of coders.
---

Coders start by opening the study's **link**: **Copy link** at the top of
**Coders**. The first deploy makes it: you don't create it by hand. Every
coder gets the same link. Once the study is live, the **Deploy** page
shows it too, with how coders join.

## A team or a crowd

Who the coders are is chosen when you make the study, and stays: to
change it, copy the study (the study's menu in the studies list,
**Copy…**). **Settings** shows it, on its **Study** tab. How coders join is
chosen in the setup on **Coders**.

|                              | **A team**                                | **A crowd**                                   |
| ---------------------------- | ----------------------------------------- | --------------------------------------------- |
| Coders are                   | the people you add by email address       | anyone who opens the link                     |
| For instance                 | trained coders, each with their own units | a panel, a class, a newsletter, an experiment |
| Option                       |                                           | **Individual links with a participant id**    |
| On the coder's **Code** page | listed, also before they start            | listed in the browser where they started      |
| On another device            | they sign in there                        | the continue link                             |
| At most N coders             | **At most … coders who sign in**          | **At most … coders**                          |

**A team**: you add your coders on **Coders**, each with their email
address. Send all coders the study's link, or let them find
the study on their **Code** page. They sign in with the email address
you gave them; nobody else gets in.

To give each coder their own units, see
[Giving each coder their own units](own-units.md).

**A crowd**, optionally with:

- **Individual links with a participant id** (in the setup on **Coders**,
  under **How do coders take part?**), e.g. a panel's `PROLIFIC_PID` (see
  [Coder ids](#coder-ids)). Otherwise a single link: anyone who opens it
  is a new coder;
- **At most … coders** (in the setup on **Coders**): the sample size (see
  [At most N coders](#at-most-n-coders)).

These settings apply when you save them. Which units each coder gets is
set in the same setup, under **How are units divided?** (see
[Handing out units](unit-distribution.md)). Groups of coders that should
get other units: [Unit groups](coders-and-progress.md#unit-groups).

## Earlier links

An earlier (**retired**) link takes no new coders: they see _"This link is
no longer active"_. Coders who started keep working. The link's menu
(**⋯** next to it) lists them under **Earlier links**. A study without an
active link gets a new one when you deploy.

## Coder ids

Every coder has a **coder id**: 8 random characters such as `k7m2q9xt`,
made by AnnoTinder, the same in every download of the study, and saying
nothing about the person. It is the `coder` column of the results, to link
to your other data. In the design: `$session.coder`. Each coder also has a
**pseudo-ID**: a crowd's participant id where the link carries one, else
three random words ("fast blue heron"). You can change it on **Coders**.
A panel's participant id is pseudonymous; if yours tell who someone is
(an email address, a student number), mark the participant id personal
data on **Coders**: new coders then get three random words.

What says who the coder is (their name, email address, a participant id
marked personal data) is personal data: you see it on **Coders**, and a download
holds it only if you choose so (see [Results](results.md)). In the design:
`$session.coder_name`, `$session.participant_id`, `$session.email` and
`$session.pseudo_id`.

| Who the coders are             | Who the coder is                                        |
| ------------------------------ | ------------------------------------------------------- |
| A team                         | the coder with the address they sign in with            |
| A crowd                        | a new coder per session                                 |
| A crowd, with individual links | the coder with that participant id (new the first time) |

**Individual links with a participant id**: name the **URL parameter**
(`participant_id` by default) and optionally a **Pattern** (e.g.
`[0-9]{6}`). A link without it doesn't start. Copied links end in
`participant_id=<participant id>` (or your parameter's name): fill it in, or let a panel do so (see
[Online panels and crowd coding](online-panels.md)). The same participant
id (also in other capitals) is the same coder. The parameter can't be
called `link`, `continue`, `login` or `source`: every study link uses those
itself.

A participant id is a label, **never a key**: anyone could type it.
Opening a link with a participant id that already has
a session elsewhere shows _"You already started on another device"_, with
how to continue there, and the study's contact person for someone who
didn't start it (**Contact person** in **Settings** › **Access**). Only if they
can't get back can they start a new, empty session; the results then have two `session_id`s with the same
`coder`. Often? A link with a participant id may have been shared.

One coder can have **at most 5 sessions** in a study. After that the
coder sees _"You can't start another session"_ and has to continue where
they started. If they really can't, delete one of their sessions (see
[Coders and progress](coders-and-progress.md)); a deleted session doesn't
count.

## Coming back to a session

Without sign-in, a session lives in the browser where it started: opening
the link there continues it. **Continue on another device** takes it to
another device with the session's continue link (see
[What coders see](coder-experience.md)). Coders who sign in have their
session with their account: they open the link on another device and
sign in.

> On a **shared computer** (a lab), a second person opening the same link
> without a participant id continues the first person's session. Give
> each person a participant id in their link, or use private windows.
> Coders who sign in choose **Sign in with another account** at the top
> of the coding screen, which shows who is signed in ("Signed in as … (N
> units)").

## At most N coders

**At most … coders** (in the setup on **Coders**) is the most
coders a crowd's study takes: the sample size. After that the link says
_"This study is full"_ to new coders, and started coders continue. For a
team it is the most coders who sign in, added by you or joined with the
link: adding more is refused, and the link says _"This study is full"_ to
someone joining. A change
applies when you save it.

## The link's menu

**Copy link** copies it with placeholders for required URL parameters,
e.g. `PROLIFIC_PID=<participant id>`; next to it is its status: _open_ or
_revoked_. A link has no settings of its own: they come from the setup on
**Coders** and the design's URL parameters. Its menu (**⋯**):

- **New link…** gives it a new address, e.g. when it was shared too
  widely: the old address stops working; coders who started keep working;
- **Revoke…** stops new sessions (started coders keep working);
  **Reopen** undoes it;
- **Earlier links** (if any): see [Earlier links](#earlier-links).

For a crowd, two buttons sit next to the link: **Link with values…**
(for a URL parameter with listed values, see
[URL parameters](session-parameters.md)) and **Recruiter page** (see
[Online panels](online-panels.md)).

## Login

Whether coders sign in follows from who they are:

- A team's coders sign in with the server's login
  (_"This study asks you to sign in"_, with **Sign in**). Their account
  must be one of the study's coders': the account of an address you
  entered on **Coders**, or one that used a coder's claim link. Others see
  _"This email address has no access to this study"_, unless the study
  lets anyone with the link join. They continue on another device by signing in
  there, not with a continue link;
- A crowd's coders never sign in. They
  continue on another device with the continue link (QR code or link)
  under **Continue on another device**.

For coders who sign in, the address they sign in with is stored (`email`
in the results) and you can delete a coder's data by email.

Being logged in on the server is not the same as signing in to your
study. Someone who opens the link of a crowd's study while logged
in (for another study) takes part anonymously, like everyone else. A
notice says so before anything is stored: _"You're signed in as …, but in
this study you take part anonymously"_, with **Start**. No address is
stored, and the study isn't listed with their account. You, testing your
own link as a researcher, are asked first whether to preview instead (see
[What coders see](coder-experience.md)).
