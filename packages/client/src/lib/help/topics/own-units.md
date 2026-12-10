---
title: Giving each coder their own units
section: Units and distribution
order: 0.5
summary: The most common setup - expert coders who sign in on one link, each with their own units, and some overlap for reliability - in five steps.
---

A few coders, each coding their own part, with some units everyone codes
for reliability.

## In five steps

1. **A design with expert coders**: in the design, **Who codes** →
   **Expert coders** (until the study's first deploy, which fixes it).
2. **Your coders**: on **Coders**, **Add coders**: an email address per
   line, optionally with a name (`anna@uni.nl, Anna`); coders sign in
   with that address. Without a name, they get the name of their login
   the first time they sign in. Each gets a random coder id (see
   [The Coders page](coders-and-progress.md#the-coders-page)).
3. **The coder set**: the units' `coder_set` column names the coder(s) of
   each unit. From your CSV (a column named
   `coder_set`, see [Uploading units](uploading-units.md)), or **Make
   coder set** (on **Coders**; **Create coder set…** in **Who codes** and
   on **Units** is the same dialog). Under **Select coders**, tick who
   gets units (the coders of the current coder set are ticked; without
   one, all of them), and choose **Coders per unit** (**Divide the units**
   with a number, or **Everyone codes everything**). The units are
   shuffled and divided. **Test units**: the current ones (from
   `test_set`) are kept; switch on **Redistribute test units** to draw a
   number of overlap (and practice or gold) units anew. **Manage coders**,
   the dialog's other tab, adds coders without leaving it; it is where the
   dialog opens while you have none.
4. **Deploy**. Deploying is refused while a coder in the coder set has no
   email address.
5. **Links** has the study's one link: send it to all coders. They sign
   in with their address and get their own units.

The coder set names **your coders only**: in a CSV by email address or
coder id; a value that names none of them is refused, and says which.
Add the coder first. AnnoTinder keeps the coder set by coder id, so
changing a coder's address changes nothing; the **Units** page shows names
or addresses.

The loops then give each coder their own units; nothing to set on the
loop. In the design the coder is `$session.coder` (their id; their name is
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

## Overlap

| Unit                      | Coded by     |
| ------------------------- | ------------ |
| `coder_set` is `anna;bob` | Anna and Bob |
| `test_set` is `overlap`   | every coder  |

Overlap units are spread throughout each coder's units by default (see
[Overlap](overlap.md)).

## More coders later

**Add coders**, then give them units (**Make coder set**, ticking them
too, or by uploading) and deploy: send the new coders the link, and **Keep the
units coders already coded** keeps coded units with their coders. A coder
who isn't in the coder set can't start a session.

## A coder leaves

- To hand their open work to the others: the hand icon in their row on
  **Coders** moves the units they haven't coded; then deploy.
- To remove them and their data: the bin in their row (see
  [Deleting a coder](coders-and-progress.md#deleting-a-coder)). Their
  units then have no coder until you divide them again.

## When this isn't what you need

- Every coder codes **all** units: **Crowd (one link)**.
- Coders come and go, each unit needs e.g. two codings: **Crowd (one link)**, with
  the loop's units divided ([crowd coding](shared-queues.md)).
- Units per experimental **condition**:
  [Experimental conditions](experimental-conditions.md) (with one link).
