---
title: Giving each coder their own units
section: Units and distribution
order: 0.5
summary: A common setup - a team of coders who sign in, each with their own units, and some overlap for reliability - in five steps.
---

A few coders, each coding their own part, with some units everyone codes
for reliability.

## In five steps

1. **A team**: when you make the study, choose **A team** as who the
   coders are: they sign in, and you add them yourself.
2. **I assign them**: on **Coders**, **Set up** → **How are units
   assigned to coders?** → **I assign them**, with **Max coders per unit**
   (1 means no overlap between coders).
3. **The coder set**: names the coder(s) of each unit. Uploaded with
   your units (a `coder_set` column such as `{"anna@uni.nl": null}`, see
   [Set columns](uploading-units.md#set-columns)), made from a column of
   email addresses ([Sets from a column](sets.md#sets-from-a-column)), or on **Coders** (see
   [Assigning units](coders-and-progress.md#assigning-units)):
   - **Add coders**: an email address per line, optionally with a name
     (`anna@uni.nl, Anna`); coders sign in with that address. Without a
     name, a coder gets the name of their login the first time they sign
     in. Each gets a random coder id (see
     [The Coders page](coders-and-progress.md#the-coders-page)).
   - **Distribute units over the selected coders (all)**, **Divide
     evenly**: every unit gets its coders. Or set a coder's **Uncoded**
     number in their row, then **Save**.
   - Or **Import assignments…**: a CSV file with `id`, `email` and
     optionally `order`.
4. **Deploy**. Deploying is refused while a coder in the coder set has no
   email address.
5. The top of **Coders** has the study's one link: send it to all
   coders. They sign
   in with their address and get their own units.

The coder set names **your coders only**: in a CSV by email address or
coder id; a value that names none of them is refused, and says which.
Add the coder first. AnnoTinder keeps the coder set by coder id, so
changing a coder's address changes nothing; the **Units** page shows names
or addresses.

The unit blocks then give each coder their own units; nothing to set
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

| Unit                       | Coded by     |
| -------------------------- | ------------ |
| in Anna's and in Bob's set | Anna and Bob |
| in the test set `overlap`  | every coder  |

Units everyone codes are spread throughout each coder's units by default (see
[Units everyone codes](overlap.md)).

## More coders later

**Add coders** on **Coders**, then give them units: **Uncoded** in their
row, or **Distribute units over the selected coders** with them selected
(to give them units others haven't coded, first take those away:
**Remove all** in the others' **Uncoded**).
**Save** and deploy; then send the new coders the link. Units a coder
already coded stay theirs. A coder who isn't in the coder set can't start
a session.

## A coder leaves

- To hand their open work to the others: **Give units to other coders…**
  in their menu on **Coders** moves the units they haven't coded; then
  deploy.
- To remove them and their data: **Delete…** in their menu (see
  [Deleting a coder](coders-and-progress.md#deleting-a-coder)). Their
  units then have no coder until you assign them again.

## When this isn't what you need

- Every coder codes **all** units: a crowd, with **Everyone codes all
  units**.
- Coders come and go, each unit needs e.g. two codings:
  [Units that still need coders](shared-queues.md).
- Each group of coders its own units (a crowd):
  [Unit groups](coders-and-progress.md#unit-groups).
