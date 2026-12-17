---
title: Unit blocks
section: Unit blocks
order: 1
summary: Questions that are asked once for every unit - how a unit block works, how it shows units, and which units it shows.
---

A **Unit block** asks its questions for every unit a coder gets: the
first unit with its questions, then the next, until the coder's units are
done. These are **annotation questions**. **Survey questions**, asked once
per coder, go in a coder block before or after it. (In the design
format, a unit block is a `unit_loop`.)

## Adding a unit block

1. Click **Create block** in the tree (on the **Start** row) → **Unit block**.
2. Optionally give it a **Label**, e.g. _News items_ (shown in the tree,
   the coders' menu and the `loop_label` column of `variables.csv`).
3. A new unit block starts with a **How the unit looks** item: select it
   to set how units are shown.
4. Add questions from a row's menu in the block (**⋯** or right-click:
   **New item**).

A unit block can be added before the study has units: its form then says
**No units yet**, with the way to the **Units** page. Deploying checks
that it has units.

## The id

A unit block has an id (`loop_1`, `loop_2`, …), shown small in its form.
It is how results and exports refer to it (`finished_loop_1` in
`sessions.csv`, the `loop` column of `variables.csv`), and it stays the
same when you move or relabel the block. You can't change it. A new unit
block gets the next number never used in the design, so the number says
nothing about the order, and a deleted id isn't used again.

Deleting a unit block that coders already worked in asks first: once
deployed, coders don't get it any more (their answers are kept).
Deploying warns about it too.

## How units are shown

A **How the unit looks** item shows the unit for the questions after it,
until the next one. A unit block can have several, or none: questions
before the first are asked without the unit. See
[How the unit looks](layout-templates.md#in-the-tree).

## Its units

Select the unit block to set which units it shows: the kinds of units
there are (normal units, units everyone codes, practice and check units),
each ticked by default, where the test units go, a **Part**, and the
**Order**. See [Handing out units](unit-distribution.md).

## Annotation questions

Each is answered per unit: a row per unit and coder in
`annotations.csv`. In a unit block, texts and conditions can also use
the unit's data (`$unit.headline`) and earlier answers for the same unit.
[Mark text](span.md) and [relations](relation.md) only work here;
[Random groups](random-condition.md) only outside.

Answers stay in their unit block: other unit blocks can't use them.

## Survey questions before them

Answers given before a unit block can be used everywhere in it,
e.g. an experimental group that changes how units are shown:

```example
unit:
  headline: Storm hits the coast
  text: Heavy rain and wind caused flooding in several towns on Tuesday.
answers:
  role: student | journalist | -
---
::: if $var.role.answered
*You code as a $var.role.label.*
:::

# $unit.headline

$unit.text
```

## Several unit blocks

Use several for parts that work differently: **training** unit blocks
then the **main** ones, headlines then full articles, or units, survey
questions, and units again. Coders go through them in order.

## Order of units

By default the set's order (all units: upload order). **Order** →
**Random (each coder their own order)** averages out order effects. See
[Order](unit-distribution.md#order).

Try new unit blocks in **Preview** before sending the link. See
[What coders see](coder-experience.md).
