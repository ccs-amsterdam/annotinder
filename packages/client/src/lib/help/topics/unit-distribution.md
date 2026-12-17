---
title: Handing out units
section: Units and distribution
order: 3
summary: Which units a coder codes - all units, units that still need coders or a set per coder, unit groups, the kinds and part a unit block shows, test units and the order of units.
---

Three things decide which units a coder gets:

1. **How the coders get units**: all units, units that still need
   coders, or the units of their set: one way for the whole study.
2. A crowd's **unit groups** narrow this: a coder gets the units of
   their group, in every group set where the unit has a value (see
   [Unit groups](coders-and-progress.md#unit-groups)).
3. **Unit blocks** select from those: all by default, or one part
   (`part_set`), with the test units (units everyone codes, practice,
   check) placed among them.

## How coders get units

On the **Coders** page, two choices, by who the coders are (a team or a
crowd, chosen when you make the study; a team's question is **How are
units assigned to coders?**, a crowd's **How are units divided?**):

| Choice                         | For     | A coder gets                                                                                                        |
| ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------- |
| **I assign them**              | a team  | the units of their set: those with the coder in `coder_set` (see [Giving each coder their own units](own-units.md)) |
| **Everyone codes all units**   | a crowd | every unit, in all unit blocks                                                                                      |
| **Automatically divide units** | both    | units while they code, until each unit has enough coders (see [Units that still need coders](shared-queues.md))     |

Until you set it up, a team has **I assign them**, a crowd **Everyone
codes all units**. With **I assign them**, a coder without a set can't start.
The numbers of units that still need coders (how many coders per unit,
units per coder, the batch) go with the choice, in the setup on
**Coders** (**Change setup** adjusts them while the study runs). With **I
assign them**, **Max coders per unit** says how many coders a unit gets
at most.

A choice is saved as a draft: deploying applies it, for every coder.
Answers already given stay. A team switching ways keeps only the units
each coder coded: the rest go back (see
[How coders get units](coders-and-progress.md#how-coders-get-units)).

Test units (`test_set`) are for everyone, besides these. The form of a
unit block sums up what a coder gets.

## The units of a unit block

Select the unit block. Its **Units** section lists the kinds of units
there are, each with a checkbox, all ticked by default:

- **Normal units**: the units that aren't test units. Untick them for a
  block of only test units, e.g. a practice round.
- **Units everyone codes**, **Practice units**, **Check units**: the test
  units, each with where they go (see [Test units](#test-units)).
- **Part**: **All units** (default), or one value of the units'
  `part_set`: e.g. a unit block for `pre`, some survey questions, a unit
  block for `post`. Off when the units have no parts; **Make a part
  set…** makes one. A test unit with a part is only in that part's unit
  blocks; without one, in all of them.

Without units yet the section says **No units yet**, with the way to the
**Units** page.

With **Automatically divide units**, a coder gets a part's units in the
first unit block that goes through it. Later unit blocks through the same part give
each coder the units they finished there, in that order: e.g. a second
round of questions on the same units.

## Test units

Test units come from the units' `test_set`. Each kind the units have is
listed in the **Units** section of a unit block; ticked, it has where it
goes: **Before the normal units** (the default for practice units),
**After the normal units** or **Spread throughout** (the default for
units everyone codes and check units). Unticked, the block leaves it out.
See [Units everyone codes](overlap.md) and [Test units](special-units.md).

## Order

Under **Order** (folded) in the form of a unit block:

| Order                                   | Coders get                                          |
| --------------------------------------- | --------------------------------------------------- |
| **In set order**                        | the set's order (or upload order), the same for all |
| **Random (each coder their own order)** | their own random order, kept across reloads         |

**Random** is safer for most content analysis: fatigue and learning
average out. **In set order** when order matters (a thread, easy to
hard); set it with positions in a set column
(`{"anna": 1}`, `{"anna": 2}`, see [Set columns](uploading-units.md#set-columns)). A set has an order when all its units have a position.
Which order counts: the block's part's (if its set has one), else the
coder's group's, else the coder set's (with their own units), else the
upload order. With
**Automatically divide units**, its own [order](shared-queues.md#order-and-batches) applies instead.

## When coders run out

A coder with no units left in a unit block continues with what comes after it.

> Check the distribution in **Preview**: it uses your draft units, stores
> nothing and doesn't use up the queue.
