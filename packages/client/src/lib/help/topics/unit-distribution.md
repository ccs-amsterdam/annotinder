---
title: Handing out units
section: Units and distribution
order: 3
summary: Which units a coder codes - all, their own or divided units, experiments, a loop's part, test units and the order of units.
---

Three things decide which units a coder gets:

1. **Which units coders get**, a study setting on the **Coders** page:
   all units, their own units (expert coders), or units divided among the
   coders while they code.
2. **An experiment** that gives each condition its own units
   (`condition_set`) narrows this: a coder only gets their condition's
   units.
3. **Each unit loop** selects from those: all by default, or one part
   (`part_set`), with the test units (overlap, practice, gold) placed among
   them.

## Which units coders get

On the **Coders** page, under **Which units coders get**:

| Choice                   | A coder gets                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| **All units**            | every unit (the default for a crowd)                                                            |
| **Their own units**      | the units with the coder in `coder_set` (expert coders; the default for them, see [Giving each coder their own units](own-units.md)) |
| **Divided while coding** | units drawn from a queue, until each unit has enough coders (see [Shared queues](shared-queues.md)) |

With **Their own units**, an expert coder without a coder set can't start.
With the other choices, every expert coder can. The setting is saved as a
draft: deploying applies it.

Test units (`test_set`) are for everyone, besides these. The loop's form
sums up what a coder gets.

## A loop's units

Select the loop:

- **Part**: **All units** (default), or one value of the units'
  `part_set`: e.g. a loop for `pre`, some questions, a loop for `post`.
  Without a part set, **Make a part set…** makes one. A test unit with a
  part is only in that part's loops; without one, in every loop.
- **Coding units**: **Include** (default) or **Leave out (only test
  units)**, e.g. for a practice round.

With **Divided while coding**, a coder draws a part's units in the first
loop that goes through it. A later loop through the same part gives each
coder the units they finished there, in that order: e.g. a second round of
questions on the same units.

## Overlap, practice and gold units

Test units come from the units' `test_set`. Each type has a row in the
loop's form, under **Test units** (folded): **Spread throughout**
(default), **Before coding units**, **After coding units** or **Leave out** (not available when the units have
none). See [Overlap](overlap.md) and
[Overlap, gold and practice units](special-units.md).

## Order

Under **Order** (folded) in the loop's form:

| Order                                   | Coders get                                          |
| --------------------------------------- | --------------------------------------------------- |
| **In set order**                        | the set's order (or upload order), the same for all |
| **Random (each coder their own order)** | their own random order, kept across reloads         |

**Random** is safer for most content analysis: fatigue and learning
average out. **In set order** when order matters (a thread, easy to
hard); set it with `#` in a role column (`set01#1`, `set01#2` in
`coder_set`). Which order counts: the condition set's (if it has
one), else the coder set's (with their own units), else the upload order. With divided
units, the priority comes first.

## When coders run out

A coder with no units left in a loop continues with what comes after it.

> Check the distribution in **Preview**: it uses your draft units, stores
> nothing and doesn't use up the queue.
