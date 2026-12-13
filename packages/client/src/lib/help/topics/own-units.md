---
title: Giving each coder their own units
section: Units and distribution
order: 0.5
summary: A common setup - coders who sign in on one link, each with their own units, and some overlap for reliability - in five steps.
---

A few coders, each coding their own part, with some units everyone codes
for reliability.

## In five steps

1. **Coders sign in**: when you make the study (or later in **Settings**),
   set **How coders join** to **Sign in by email**, and leave **Anyone with the link can sign up** unticked:
   a set is for coders you add yourself.
2. **A set per coder**: set **How coders get units** to **A set per
   coder** (when you make the study, or in **Settings**).
3. **The coder set**: the units' `coder_set` column names the coder(s) of
   each unit. From your CSV (a column named `coder_set`, see
   [Uploading units](uploading-units.md)), or the form **A set per coder**
   on **Coders** (see
   [Making the sets](coders-and-progress.md#making-the-sets)):
   - **Coders**: an email address per line, optionally with a name
     (`anna@uni.nl, Anna`); coders sign in with that address. It starts
     with the study's coders who sign in; a new address makes a new coder.
     Without a name, a coder gets the name of their login the first time
     they sign in. Each gets a random coder id (see
     [The Coders page](coders-and-progress.md#the-coders-page)).
   - **Coders per unit**: 1 means no overlap between coders.
   - **Test units**: **Keep the current test units** (ticked at first)
     keeps those of `test_set`; untick it to set a number of units
     everyone codes, practice and gold units.
   - **Units without a coder**: units to give out later.

   **Save the sets** shuffles the units and divides them.
4. **Deploy**. Deploying is refused while a coder in the coder set has no
   email address.
5. **Links** has the study's one link: send it to all coders. They sign
   in with their address and get their own units.

The coder set names **your coders only**: in a CSV by email address or
coder id; a value that names none of them is refused, and says which.
Add the coder first. AnnoTinder keeps the coder set by coder id, so
changing a coder's address changes nothing; the **Units** page shows names
or addresses.

The unit questions then give each coder their own units; nothing to set
on them. In the design the coder is `$session.coder` (their id; their name is
`$session.coder_name`).

## How coders get in

All coders open the same link and sign in with their email address.
Coders sign in on any device and get their own units; other addresses
can't code. On a shared computer, **Sign in with another account** at the
top of the coding screen switches to the next coder. In your results they
are their **coder id**, not their address (unless you choose to include it
when you download). If a coder's address changes, change it on **Coders**:
they continue where they were.

A coder who is signed in sees the study on their **Code** page, also
before they open it ("Not started yet", with **Start**).

## Units everyone codes

| Unit                      | Coded by     |
| ------------------------- | ------------ |
| `coder_set` is `anna;bob` | Anna and Bob |
| `test_set` is `overlap`   | every coder  |

Units everyone codes are spread throughout each coder's units by default (see
[Units everyone codes](overlap.md)).

## More coders later

Add their addresses under **Coders** in the form **A set per coder**,
**Save the sets** and deploy; then send the new coders the link. Units a
coder already coded stay theirs; the other units are divided anew. A
coder who isn't in the coder set can't start a session.

## A coder leaves

- To hand their open work to the others: **Give units to other coders…**
  in their menu on **Coders** moves the units they haven't coded; then
  deploy.
- To remove them and their data: **Delete…** in their menu (see
  [Deleting a coder](coders-and-progress.md#deleting-a-coder)). Their
  units then have no coder until you save the sets again.

## When this isn't what you need

- Every coder codes **all** units: **All units**.
- Coders come and go, each unit needs e.g. two codings:
  [Units that still need coders](shared-queues.md).
- Units per experimental **condition**:
  [Experimental conditions](experimental-conditions.md).
