---
title: Handing out units
section: Units and distribution
order: 3
summary: Which units a coder codes - all units, units that still need coders or a set per coder, random groups, the kinds and part a unit block shows, test units and the order of units.
---

Three things decide which units a coder gets:

1. **How the coder gets units**: all units, units that still need
   coders, or the units of their set. Every coder has one way: the
   study's, or in a **Mixed** study their own.
2. **Random groups** whose groups are linked to condition sets
   (`condition_set`) narrow this: a coder gets the units of their
   group's set, and the units without a condition set.
3. **Unit blocks** select from those: all by default, or one part
   (`part_set`), with the test units (units everyone codes, practice,
   gold) placed among them.

## How coders get units

You choose it when you make the study. In **Settings**, under
**Coders**, the line **How coders get units** has **Change**:

| Choice                           | A coder gets                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **All units**                    | every unit, in all unit blocks                                                                                      |
| **Units that still need coders** | units while they code, until each unit has enough coders (see [Units that still need coders](shared-queues.md))     |
| **A set per coder**              | the units of their set: those with the coder in `coder_set` (see [Giving each coder their own units](own-units.md)) |
| **Mixed**                        | each coder their own way (offered once coders are in)                                                               |

**A set per coder** needs coders who sign in and whom you add yourself
(**Sign in by email**, without **Anyone with the link can sign up**).
With it, a coder without a set can't start.

Settings holds only the way. The numbers of **Units that still need
coders** (how many coders per unit, units per coder, the batch) are on
the **Coders** page, so you can adjust them while the study runs.

The setting is saved as a draft: deploying applies it. A study without
units has one line instead of the setting: _"This study has no units:
every coder answers the questions."_

### Once coders are in

Before coders are in, you can switch freely. A coder who is in keeps
their way. So once coders are in, one way for every coder is offered only
if every coder who can still continue has it. To give new coders another
way, choose **Mixed**:

- Coders who are in keep their way.
- When you add coders by email address, you choose how they get units.
- The study has a link per way (**All units**, and **Units that still
  need coders** once that is set up): a coder who joins by a link gets
  that link's way.
- The coders table shows each coder's way in the **Units** column, and
  their menu has **Change how they get units…**, which applies at once
  (see [How a coder gets units](coders-and-progress.md#how-a-coder-gets-units)).
- **Units that still need coders** has one set of numbers for the study,
  which every coder with that way shares.

When every coder who can still continue has the same way, you can go back
to that one way.

Test units (`test_set`) are for everyone, besides these. The form of a
unit block sums up what a coder gets.

## The units of a unit block

Select the unit block. Its **Units** section lists the kinds of units
there are, each with a checkbox, all ticked by default:

- **Normal units**: the units that aren't test units. Untick them for a
  block of only test units, e.g. a practice round.
- **Units everyone codes**, **Practice units**, **Gold units**: the test
  units, each with where they go (see [Test units](#test-units)).
- **Part**: **All units** (default), or one value of the units'
  `part_set`: e.g. a unit block for `pre`, some survey questions, a unit
  block for `post`. Off when the units have no parts; **Make a part
  set…** makes one. A test unit with a part is only in that part's unit
  blocks; without one, in all of them.

Without units yet the section says **No units yet**, with the way to the
**Units** page.

With **Units that still need coders**, a coder gets a part's units in the
first unit block that goes through it. Later unit blocks through the same part give
each coder the units they finished there, in that order: e.g. a second
round of questions on the same units.

## Test units

Test units come from the units' `test_set`. Each kind the units have is
listed in the **Units** section of a unit block; ticked, it has where it
goes: **Before the normal units** (the default for practice units),
**After the normal units** or **Spread throughout** (the default for
units everyone codes and gold units). Unticked, the block leaves it out.
See [Units everyone codes](overlap.md) and [Test units](special-units.md).

## Order

Under **Order** (folded) in the form of a unit block:

| Order                                   | Coders get                                          |
| --------------------------------------- | --------------------------------------------------- |
| **In set order**                        | the set's order (or upload order), the same for all |
| **Random (each coder their own order)** | their own random order, kept across reloads         |

**Random** is safer for most content analysis: fatigue and learning
average out. **In set order** when order matters (a thread, easy to
hard); set it with `#` in a role column (`anna#1`, `anna#2` in
`coder_set`). Which order counts: the condition set's (if it has
one), else the coder set's (with their own units), else the upload order. With
**Units that still need coders**, its own [order](shared-queues.md#order-and-batches) applies instead.

## When coders run out

A coder with no units left in a unit block continues with what comes after it.

> Check the distribution in **Preview**: it uses your draft units, stores
> nothing and doesn't use up the queue.
