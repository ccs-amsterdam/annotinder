---
title: Links
section: Coders
order: 1
summary: The link coders open to start - one per study - and how coders join by it, signed in or not, with coder ids, participant ids and a maximum number of coders.
---

Coders start by opening a **link**, listed under **Links**.
The first deploy makes the study's link: you don't create it by hand.
Every coder gets the same link; a **Mixed** study has a link per way of
getting units (see [Handing out units](unit-distribution.md#once-coders-are-in)).

## How coders join

**How coders join** asks one thing: do coders sign in? You answer it
when you make the study. To change it, click **Change** beside it in
**Settings**, pick one of the two and click **Save**. A study without an
answer says _"not chosen yet"_, and deploying needs one.

|                          | **Sign in by email**                                         | **By a link, without signing in**                          |
| ------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------- |
| Coders are               | the people you add by email address                          | anyone who opens the link                                  |
| For instance             | trained coders, each with their own units                    | a panel, a class, a newsletter, an experiment              |
| Option                   | **Anyone with the link can sign up**                         | **The link carries a participant id**                      |
| On the coder's **Code** page | listed, also before they start                           | listed in the browser where they started                   |
| On another device        | they sign in there                                           | the continue link                                          |
| At most N coders         | **At most … coders** (with signing up)                       | **At most … coders**                                       |

The setting is saved as a draft: deploying applies it.

**Sign in by email**: you add your coders on **Coders**, each with their
email address. Send all coders the one link from **Links**. They sign in
with the email address you gave them. With **Anyone with the link can
sign up**, anyone who signs in on the link becomes a coder; limit it with
**Only addresses at** (a domain) and **At most … coders**.

To give each coder their own units, see
[Giving each coder their own units](own-units.md).

**By a link, without signing in**, optionally with:

- **The link carries a participant id**, e.g. a panel's `PROLIFIC_PID`
  (see [Coder ids](#coder-ids)). A link without one is a public link:
  anyone who opens it is a new coder;
- **At most … coders**: the sample size (see
  [At most N coders](#at-most-n-coders)).

Which units each coder gets is set in **Settings** too, under **How
coders get units** (see [Handing out units](unit-distribution.md)). In a
**Mixed** study there is a link per way: a coder who joins by a link gets
that link's way.
Groups that should get other units:
[Random groups](experimental-conditions.md).

### Once in, always in

The setting says how **new** coders get in. A coder who is in gets back
in the way they joined, whatever the setting is at that moment:

- a coder who signed in signs in again (from **Code**, or by opening the
  link while signed in);
- a coder who joined by the link continues on their device, or with
  their continue link.

When you turn sign-in on while coders joined without signing in, saving
asks what happens to them: **Keep**, **Block** or **Cancel** (see
[Changing a setting while coders are in](coders-and-progress.md#changing-a-setting-while-coders-are-in)).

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

| How coders join                        | Who the coder is                                        |
| -------------------------------------- | ------------------------------------------------------- |
| Sign in by email                       | the coder with the address they sign in with            |
| By a link                              | a new coder per session                                 |
| By a link that carries a participant id | the coder with that participant id (new the first time) |

**The link carries a participant id**: name the **URL parameter**,
optionally a **Pattern** (e.g. `[0-9]{6}`), and whether it is **Required**
(default: a link without it doesn't start; not required: a link without
it starts a new coder). Copied links end in
`PROLIFIC_PID=<participant id>`: fill it in, or let a panel do so (see
[Online panels and crowd coding](online-panels.md)). The same participant
id (also in other capitals) is the same coder. The parameter can't be
called `link`, `continue`, `login` or `source`: every study link uses those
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

**At most … coders** (in **Settings**, in the **How coders join** dialog,
under **By a link, without signing in**) is the most coders the link
takes: the sample size. After that the link is _used up_ for new coders,
and started coders continue. Like the
rest of the setting, a change is saved as a draft: deploying applies it.

## The list of links

| Column     | Shows                                                    |
| ---------- | -------------------------------------------------------- |
| **Label**  | "Open link"                                              |
| **Link**   | **Copy link**, with placeholders for required parameters |
| **Uses**   | coders started (and the maximum)                         |
| **Status** | _open_, _used up_, _revoked_ or _retired_                |

A link has no settings of its own: they come from how coders join (on
**Coders**) and the design's URL parameters. The link's menu (**⋯**, or a
right-click on the row): **Revoke…** stops new sessions (started coders
keep working); **Reopen** undoes it. **New link…** gives a new address,
e.g. when it was shared too widely; coders who started keep working.

## Login

Whether coders sign in follows from how they join:

- With **Sign in by email**, coders sign in with the server's login
  (_"This study asks you to sign in"_, with **Sign in**). Their address
  must be the email address of one of the study's coders; others see
  _"This email address has no access to this study"_, unless anyone with
  the link can sign up. You enter the addresses on **Coders**. They
  continue on another device by signing in there, not with a continue
  link;
- With **By a link, without signing in**, coders never sign in. They
  continue on another device with the continue link (QR code or link)
  under **Continue on another device**.

For coders who sign in, the address they sign in with is stored (`email`
in the results) and you can delete a coder's data by email.

Being logged in on the server is not the same as signing in to your
study. Someone who opens the link of a study without sign-in while logged
in (for another study) takes part anonymously, like everyone else. A
notice says so before anything is stored: _"You're signed in as …, but in
this study you take part anonymously"_, with **Start**. No address is
stored, and the study isn't listed with their account. You, testing your
own link as a researcher, are asked first whether to preview instead (see
[What coders see](coder-experience.md)).
