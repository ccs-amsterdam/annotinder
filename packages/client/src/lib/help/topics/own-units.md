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
2. **Your coders**: on **Coders**, **Add coders**: a name and an email
   address per line (`anna, anna@uni.nl`); coders sign in with that
   address. Each gets a random coder id (see
   [The Coders page](coders-and-progress.md#the-coders-page)).
3. **Coder sets**: the units' `coder_set` column puts each unit in one or
   more named sets (`set01`, `set02`, …), and each set goes to one coder.
   Use **Make coder sets** (on **Coders**; the same dialog is in **Who
   codes** and on **Units**). Under **Select coders**, tick who gets units
   (the coders with a set are ticked; without any, all of them), and
   choose **Coders per unit** (**Divide the units** with a number, or
   **Everyone codes everything**). The units are shuffled and divided into
   a set per coder, and each coder gets theirs. **Test units**: the current ones (from
   `test_set`) are kept; switch on **Redistribute test units** to draw a
   number of overlap (and practice or gold) units anew. **Manage coders**,
   the dialog's other tab, adds coders without leaving it; it is where the
   dialog opens while you have none.
4. **Deploy**. Deploying is refused while a coder with a set has no email
   address.
5. **Links** has the study's one link: send it to all coders. They sign
   in with their address and get their own units.

You can also make the sets in your CSV (a column named `coder_set`, see
[Uploading units](uploading-units.md)). A set named after a coder (their
name or email address) goes to that coder; give the other sets to coders
on **Coders** (see [Coder sets](coders-and-progress.md#coder-sets)).

The loops then give each coder their own units; nothing to set on the
loop. In the design the coder is `$session.coder` (their id; their name is
`$session.coder_name`).

## How coders get in

All coders open the same link and sign in with their email address. Every
coder with units needs one (on **Coders**; deploying says who has none).
Coders sign in on any device and get their own units; other addresses
can't code. On a shared computer, **Sign in with another account** at the
top of the coding screen switches to the next coder. In your results they
are their **coder id**, not their address (unless you choose to include it
when you download). If a coder's address changes, change it on **Coders**:
they continue where they were.

A coder who is signed in sees the study on their **Code** page, also
before they open it ("Not started yet", with **Start**).

## Overlap

| Unit                          | Coded by                              |
| ----------------------------- | ------------------------------------- |
| `coder_set` is `set01;set02`  | the coders of `set01` and of `set02`  |
| `test_set` is `overlap`       | every coder                           |

Overlap units are spread throughout each coder's units by default (see
[Overlap](overlap.md)).

## More coders later

**Add coders**, then give them a set on **Coders**: drag a set without a
coder to them, or use the set's menu (**Assign to…**). That works right
away, without deploying. Or make the sets again (**Make coder sets**,
ticking them too) and deploy: **Keep the units coders already coded**
keeps coded units with their coders. Send the new coders the link. A coder
without a set can't start a session.

Or let the sets go out by themselves: on **Coders**, **Let coders sign
themselves up** and **Offer another coder set when coders finish** hand
the next set nobody has to each coder who comes (see
[Sign-up and more sets](coders-and-progress.md#sign-up-and-more-sets)).

## A coder leaves

- To hand their open work to someone else: give their sets nobody
  started to another coder. A set they started stays theirs; its menu's
  **New set from uncoded units** makes a new set of the units they
  haven't got yet, which you then give to someone else.
- To remove them and their data: the bin in their row (see
  [Deleting a coder](coders-and-progress.md#deleting-a-coder)). Their
  sets stay, without a coder: give them to someone else.

## When this isn't what you need

- Every coder codes **all** units: **Crowd (one link)**.
- Coders come and go, each unit needs e.g. two codings: **Crowd (one link)**, with
  the loop's units divided ([crowd coding](shared-queues.md)).
- Units per experimental **condition**:
  [Experimental conditions](experimental-conditions.md) (with one link).
