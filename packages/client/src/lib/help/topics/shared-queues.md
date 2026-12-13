---
title: Units that still need coders
section: Units and distribution
order: 4
summary: Coders get units while they code, until each unit has enough coders - how many codings a unit needs, agreement rules, parts, limits per coder, order and what it means for analysis.
---

With **Units that still need coders**, coders get units from one queue
while they code. Each unit is handed out until it is **done**: a number of coders coded it, or agreed
on it. You don't need to know how many coders will come; those who do more
code more.

Choose it when you make the study, or in **Settings**, under **How coders
get units**. It works for coders who sign in and for coders who join by a
link. The numbers below are one set for the whole study, also in a
**Mixed** study, where every coder with this way shares them.

**Every coding of a unit counts**, whoever made it and however that coder
got the unit: a unit that three coders with **All units** coded has three
codings.

Each condition of Random groups that give each condition its own units
has its own queue (see [Handing out units](unit-distribution.md)).

## The settings

|                             | at least                                                       | at most                          |
| --------------------------- | -------------------------------------------------------------- | -------------------------------- |
| **Units per coder**         | every coder gets this many (see [below](#a-minimum-per-coder)) | a coder never gets more          |
| **Coders per unit**         | a unit is done after this many coders                          | extra codings allowed up to this |
| _or_ **Coders who agree**   | done once this many agree on the chosen question               | never more coders than this      |

## When a unit is done

- **Coders per unit**: `1` is the cheapest; `2` or `3` give majority votes
  or reliability.
- **Coders who agree**, on a question with one categorical answer
  (categories, ordered options, swipe): done once _at least_ coders gave
  the same answer. Skipped answers don't count.

_"Until 2 coders agree on `sentiment`, at most 5"_ gives easy units 2
codings and hard ones up to 5. Only coders who **finished** a unit count.

### Which question coders agree on

The simple case is one set of unit questions: choose its question under
**Agree on**. The question must be asked of everyone who gets the unit
(not in **Only for some coders**), in unit questions every coder gets (no
condition).

With **parts** (`part_set`) it is more involved. A coder draws a part's
units in the first unit questions that go through that part, so the
agreement on a part is counted on a question there. Choose at most one
question for each. Unit questions later in the design that go through the
same part can't have one: their coders get the units they drew before.
The first unit questions through a part without an agreement question
count coders instead: a unit is done once _at least_ coders coded it
(deploying warns). Unit questions with only test units draw nothing.

## Limits

**At most coders per unit** is required with an agreement rule. **At most
units per coder** (per part) is worth setting: it limits fatigue, fixes the task size
for panel payment, lets coders see their progress (_unit 12 of 40_), and is
needed to spread [units everyone codes](overlap.md).

Sample size: 1000 units × 3 coders / 50 units per coder = at least 60
coders who finish. Recruit a few more.

### Near the end of the queue

When no unit needs more coders, a coder still gets a unit that isn't
**full** (at _at most_, or agreed on), the least-coded first. Only when
every unit is full do they get nothing.

### A minimum per coder

A late coder could get few units or none. **At least units per coder**
lets such a coder exceed _at most coders per unit_ (with an agreement
rule, never on agreed units), least-coded first. It costs extra codings:
set it only as high as needed (e.g. a panel paying for 20 units).

## Order

You choose the order; there is no default. Both are random: the queue is
one random order of the units, the same for all coders.

- **Random**: every unit gets a first coder before any gets a second, the
  least-coded first. Each unit is coded by a mix of coders who worked at
  different times: the least bias. Plan enough coders: if you stop early,
  many units are half coded.
- **Random, in batches**: coders work on a batch of units (**Units in a
  batch**), the least-coded first; a finished unit makes room for the
  next. Units are finished steadily from the start, so if you stop early,
  most units are done or not started. Units coded early are coded by the
  coders who came early. Make a batch at least as large as the number of
  coders who work at the same time. A coder who can start nothing in the
  batch (they coded it all, or others are coding it) gets the next unit
  after it.

## Units being coded right now

A unit handed out is **reserved** for that coder for 15 minutes (a browser
loads up to five ahead), so the last needed coding doesn't go to five
coders at once. A reload gets the same units; a coder who leaves frees
them after 15 minutes. A unit occasionally gets one coding more than
needed. The time is `leaseSeconds` in the distribution's `divide` (default
`900`), set with the API or MCP tools (`set_distribution`).

## What this means for analysis

- **Units have different coders**: use a reliability measure that allows
  this, such as Krippendorff's alpha.
- **Different numbers of codings** with an agreement rule; more codings
  means harder to agree.
- **Agreement rules inflate reliability**: coding stops when coders agree.
  Compute reliability on [units everyone codes](overlap.md).
- **Majority labels**: the most frequent answer.
- **Coders differ in how much they coded**: check per coder (`coder`
  column of the [results](results.md)).

> Follow each queue's progress on the **Overview** page.
