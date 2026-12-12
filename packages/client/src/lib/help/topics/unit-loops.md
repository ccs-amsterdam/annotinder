---
title: Unit questions
section: Unit questions
order: 1
summary: Questions that are asked once for every unit - how unit questions work, how they show units, and where you set their units.
---

**Unit questions** ask their questions for every unit a coder gets: the
first unit with its questions, then the next, until the coder's units are
done. These are **annotation questions**. **Survey questions**, asked once
per coder, go before or after them. (In the design format, unit questions
are a `unit_loop`.)

## Adding unit questions

1. Click **Add item** above the tree → **Questions about units**.
2. Optionally give them a **Label**, e.g. _News items_ (shown in the tree,
   the coders' menu and the `loop_label` column of `variables.csv`).
3. New unit questions start with a **How the unit looks** item: select it
   to set how units are shown.
4. Add questions with **+** → **In** the unit questions.

## The id

Unit questions have an id (`loop_1`, `loop_2`, …), shown small in their
form. It is how results and exports refer to them (`finished_loop_1` in
`sessions.csv`, the `loop` column of `variables.csv`), and it stays the
same when you move or relabel them. You can't change it. New unit
questions get the next number never used in the design, so the number says
nothing about their order, and a deleted id isn't used again.

Deleting unit questions that coders already worked in asks first: once
deployed, coders don't get them any more (their answers are kept).
Deploying warns about it too.

## How units are shown

A **How the unit looks** item shows the unit for the questions after it,
until the next one. Unit questions can have several, or none: questions
before the first are asked without the unit. See
[How the unit looks](layout-templates.md#in-the-tree).

## Their units

Select the unit questions to set which units they code, their **Order**,
and special units. See [Handing out units](unit-distribution.md).

## Annotation questions

Each is answered per unit: a row per unit and coder in
`annotations.csv`. In unit questions, texts and conditions can also use
the unit's data (`$unit.headline`) and earlier answers for the same unit.
[Mark text](span.md) and [relations](relation.md) only work here;
[Random groups](random-condition.md) only outside.

Answers stay in their unit questions: other unit questions can't use them.
Unit questions can't be nested.

## Survey questions before them

Answers given before the unit questions can be used everywhere in them,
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

## Several sets of unit questions

Use several for parts that work differently: **training** unit questions
then the **main** ones, headlines then full articles, or units, survey
questions, and units again. Coders go through them in order.

## Order of units

By default the set's order (all units: upload order). **Order** →
**Random (each coder their own order)** averages out order effects. See
[Order](unit-distribution.md#order).

Try new unit questions in **Preview** before sending the link. See
[What coders see](coder-experience.md).
