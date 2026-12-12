---
title: Handing out units
section: Units and distribution
order: 3
summary: Which units a coder codes - all units, units that still need coders or a set per coder, random groups, the part unit questions show, test units and the order of units.
---

Three things decide which units a coder gets:

1. **How the coder gets units**: all units, units that still need
   coders, or the units of their set. Each coder has their own way, taken
   from the study's **Unit distribution** when they join.
2. **Random groups** that give each condition its own units
   (`condition_set`) narrows this: a coder only gets their condition's
   units.
3. **Unit questions** select from those: all by default, or one part
   (`part_set`), with the test units (units everyone codes, practice,
   gold) placed among them.

## Unit distribution

On the **Coders** page, below **How coders join**, the line **Unit
distribution** has **Change**:

| Choice                           | A coder gets                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **All units**                    | every unit, in all unit questions                                                                                                         |
| **Units that still need coders** | units while they code, until each unit has enough coders (see [Units that still need coders](shared-queues.md))                           |
| **A set per coder**              | the units of their set: those with the coder in `coder_set` (see [Giving each coder their own units](own-units.md))                       |

**A set per coder** needs coders who sign in and whom you add yourself
(**Sign in by email**, without **Anyone with the link can sign up**).
With it, a coder without a set can't start.

The setting is saved as a draft: deploying applies it. A study without
units has one line instead of the setting: _"This study has no units:
every coder answers the questions."_

### Each coder has their own way

The setting is what coders get **when they join**. A coder who is in
keeps their way, also when you change the setting. The coders table shows
it in the **Units** column: _All units_, _Their set_ or _Units that still
need coders_.

When you change the setting and coders who can still continue have
another way, saving asks what happens to them:

- **Keep**: they continue as they were.
- **Move**: they get the new way too. It isn't offered when the new way
  is **A set per coder**.
- **Block**: they can't continue. Their answers stay, and you can undo
  it per coder.
- **Cancel**: the setting isn't changed.

The next deploy applies your answer. To change a coder's way, choose
**Change how they get units…** in their menu on **Coders** (see
[How a coder gets units](coders-and-progress.md#how-a-coder-gets-units)):
that applies at once.

Test units (`test_set`) are for everyone, besides these. The form of the
unit questions sums up what a coder gets.

## The units of unit questions

Select the unit questions:

- **Part**: **All units** (default), or one value of the units'
  `part_set`: e.g. unit questions for `pre`, some survey questions, unit
  questions for `post`. Without a part set, **Make a part set…** makes
  one. A test unit with a part is only in that part's unit questions;
  without one, in all of them.
- **Coding units**: **Include** (default) or **Leave out (only test
  units)**, e.g. for a practice round.

With **Units that still need coders**, a coder gets a part's units in the
first unit questions that go through it. Later unit questions through the same part give
each coder the units they finished there, in that order: e.g. a second
round of questions on the same units.

## Test units

Test units come from the units' `test_set`. Each type has a row in the
form of the unit questions, under **Test units** (folded): **Spread throughout**
(default), **Before coding units**, **After coding units** or **Leave out** (not available when the units have
none). See [Units everyone codes](overlap.md) and
[Test units](special-units.md).

## Order

Under **Order** (folded) in the form of the unit questions:

| Order                                   | Coders get                                          |
| --------------------------------------- | --------------------------------------------------- |
| **In set order**                        | the set's order (or upload order), the same for all |
| **Random (each coder their own order)** | their own random order, kept across reloads         |

**Random** is safer for most content analysis: fatigue and learning
average out. **In set order** when order matters (a thread, easy to
hard); set it with `#` in a role column (`anna#1`, `anna#2` in
`coder_set`). Which order counts: the condition set's (if it has
one), else the coder set's (with their own units), else the upload order. With
**Units that still need coders**, its own [order](shared-queues.md#order) applies instead.

## When coders run out

A coder with no units left in unit questions continues with what comes after them.

> Check the distribution in **Preview**: it uses your draft units, stores
> nothing and doesn't use up the queue.
