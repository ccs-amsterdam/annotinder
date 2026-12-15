---
title: Units that still need coders
section: Units and distribution
order: 4
summary: Coders get units while they code, until each unit has enough coders - how many codings a unit needs, parts, limits per coder, batches, progress and what it means for analysis.
---

With **Units that still need coders**, coders get units from one queue
while they code. Each unit gets coders until it has enough: at least a
number of coders, then extra coders up to the most. You don't need to
know how many coders will come; those who do more code more. A
[Stop this unit](stop-this-unit.md) item in the unit block can stop a
unit sooner: when coders agree on it, or a coder says it is irrelevant.

Choose **Automatically divide units** on the **Coders** page (a team:
**How are units assigned to coders?**; a crowd: **How coders get
units**): a team and a crowd both have it. It starts
with one coder per unit. The numbers below are
on the **Coders** page, in the card **Units that still need coders**:
you can change them while the study runs (saved as a draft; deploying
applies them). They are one set for the whole study.

**Every coding of a unit counts**, whoever made it and however that coder
got the unit: a unit that three coders coded while everyone coded all
units has three codings.

Each condition of Random groups that give each condition its own units
has its own queue (see [Handing out units](unit-distribution.md)).

## The settings

|                             | at least                                                       | at most                          |
| --------------------------- | -------------------------------------------------------------- | -------------------------------- |
| **Units per coder**         | every coder gets this many (see [below](#a-minimum-per-coder)) | a coder never gets more          |
| **Coders per unit**         | every unit gets this many coders first                         | then extra coders up to this     |

## When a unit is done

- **Coders per unit**: `1` is the cheapest; `2` or `3` give majority votes
  or reliability. Once every unit has _at least_ coders, coders get units
  up to _at most_, the least coded first: a unit is done at _at most_.
  Leave _at most_ empty to stop at _at least_.
- **Stopped units** are done too: a [Stop this unit](stop-this-unit.md)
  item whose rules hold, such as _"2 coders gave the same answer to
  `sentiment`"_. With _at least_ 2 and _at most_ 5, easy units get 2
  codings and hard ones up to 5.

Only coders who **finished** a unit count.

## Limits

**At most units per coder** (per part) is worth setting: it limits fatigue, fixes the task size
for panel payment, lets coders see their progress (_unit 12 of 40_), and is
needed to spread [units everyone codes](overlap.md).

A team can give some coders their own most: select them on **Coders**,
then **Set a custom max…** (the **Max units** column shows each coder's).
It is stored on the coder and applies at once.

Sample size: 1000 units × 3 coders / 50 units per coder = at least 60
coders who finish. Recruit a few more.

### Near the end of the queue

When no unit needs more coders and none is below _at most_, a coder
still gets a unit that isn't **full** (at _at most_, or stopped) even
if others are coding it, the least-coded first. Only when every unit is
full do they get nothing.

### A minimum per coder

A late coder could get few units or none. **At least units per coder**
lets such a coder exceed _at most coders per unit_ (never on stopped
units), least-coded first. It costs extra codings:
set it only as high as needed (e.g. a panel paying for 20 units).

## Order and batches

The queue is one random order of the units, the same for all coders.
Coders get units from a rolling **batch**: the next units in that order
that still need coders, the least-coded first. A unit that has its coders
makes room for the next. A coder who can start nothing in the batch (they
coded it all, or others are coding it) gets the next unit after it.

- **Units in a batch** empty: one batch of all units. Every unit gets a
  first coder before any gets a second. Each unit is coded by a mix of
  coders who worked at different times: the least bias. Plan enough
  coders: if you stop early, many units are half coded.
- **Units in a batch** set: units are done steadily from the start, so if
  you stop early, most units are done or not started. Units coded early
  are coded by the coders who came early. Make a batch at least as large
  as the number of coders who work at the same time.

## Units being coded right now

A unit handed out is **reserved** for that coder for 15 minutes (a browser
loads up to five ahead), so the last needed coding doesn't go to five
coders at once. A reload gets the same units; a coder who leaves frees
them after 15 minutes: the unit then needs a coder again, and is back in
the batch. A unit occasionally gets one coding more than needed. The time is `leaseSeconds` in the distribution's `divide` (default
`900`), set with the API or MCP tools (`set_distribution`).

## What this means for analysis

- **Units have different coders**: use a reliability measure that allows
  this, such as Krippendorff's alpha.
- **Different numbers of codings** with a stop item on agreement; more
  codings means harder to agree.
- **Stopping on agreement inflates reliability**: coding stops when
  coders agree. Compute reliability on [units everyone codes](overlap.md).
- **Majority labels**: the most frequent answer.
- **Coders differ in how much they coded**: check per coder (`coder`
  column of the [results](results.md)).

## Progress

Once the study is deployed, the card on the **Coders** page says how far
each queue is: _"120 of 400 units have at least 3 coders; 30 of them have
5, the most. 12 other units stopped."_ Only finished codings count.
