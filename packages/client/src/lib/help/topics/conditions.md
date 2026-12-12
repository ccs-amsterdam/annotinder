---
title: Only for some coders, and conditions
section: Editor
order: 4
summary: Show items (Only for some coders, or its otherwise items) or unit questions only when earlier answers (or the unit) say so.
---

**Only for some coders** holds items that only some coders get: it has
a **condition**, and its items are shown only when the condition holds.
Otherwise the coder gets its **otherwise items**, if it has any, or skips
to what comes after it. An optional **label** (e.g. _Screen-out_) names it
in the tree. (In the design format it is a `branch`.)

It works the same at the top level, inside another **Only for some
coders** or inside unit questions:

```text
Unit questions
  Topic                   categories: politics, economy, sports, ...
  if topic is "politics"
    ├ Actors              mark text: the politicians mentioned
    └ Party               categories: ...
  Otherwise
    └ Main actor          short text
  Tone                    asked for every unit
```

## Adding it

1. At the top level: **add item +** on the **Start** row → **Only for
   some coders**. Elsewhere: click an item's **+** and choose **Only for
   some coders** (see [The design editor](design-editor.md#adding-items)).
2. Set its condition under **Only show these items if…**: a new one has
   none yet, and the editor flags it until it does.
3. Optionally fill in **Label (optional)**, e.g. _Screen-out_ (shown in
   the tree).
4. Add items inside it, or move existing ones in. A new one starts
   empty.

It can hold questions, [Random groups](random-condition.md) (outside unit
questions), another **Only for some coders**, [End here](end-items.md)
and, in unit questions, [How the unit looks](layout-templates.md#in-the-tree).
Unit questions can't go inside it: give the unit questions a condition
instead (see [Conditions for unit questions](#conditions-for-unit-questions)).

## Otherwise items

**Only for some coders** can also have items shown when its condition
doesn't hold. Click the **+** on its row and choose **Otherwise** (its
items are **If …**): this adds an **otherwise** part, under its items.

## Conditions for unit questions

Unit questions can have a condition too: tick **Only give coders these
unit questions if…** in their form. Coders get them only if it holds. It
can use answers given before them (`$var`), not the unit's data (`$unit`).

## The rules editor

With **Rules** selected, each row is a question, an operator and a value.
**+ Rule** adds a row. With several rows, choose **All rules must hold**
(and) or **Any rule may hold** (or). Only questions answered before the
condition are listed, and values come from their options.

| Question                               | Operators                                                                |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Categories (one answer), swipe, random | is, is not, is one of, is none of                                        |
| Ordered options, a scale item          | the same, and >, ≥, <, ≤                                                 |
| Number                                 | =, ≠, >, ≥, <, ≤, between                                                |
| Categories with multiple answers       | has, doesn't have, has any of, has none of, has all of, count ≥, count ≤ |
| Mark text, relation                    | has, doesn't have, count ≥, count ≤                                      |
| Confirm, a whole scale                 | is answered, is not answered                                             |

Every question also has **is answered** / **is not answered**.

A question's [special answers](nominal-and-ordinal.md#special-answers)
(don't know, not applicable) are among the values of **is** and **has**
(a number with special answers gets **is** / **is not** for them).

> "Not" rules (_is not_, _is none of_, _≠_) also hold when the question
> wasn't answered. If that matters, add _is answered_ with **All rules
> must hold**.

## Script mode

**Script** shows the condition as a script, and lets you write what rules
can't: a mix of and/or, or unit data.

```text
$var.topic.is("politics")
$var.age.gte(18) && $var.consent.answered
$var.consent.answered && ($var.age.lt(18) || $var.country.is("other"))
$unit.source === "blog"
!$var.group.is("control")
```

A script of rules joined all by `&&` or all by `||` switches back to
**Rules**. **References and helpers you can use here** lists what fits;
click one to add it. See also [Scripts](scripts.md).

## Helper methods

| Method                       | Works on                                                    | Holds when the answer ...     |
| ---------------------------- | ----------------------------------------------------------- | ----------------------------- |
| `is(v)`, `isAny(...)`        | one answer (categories, ordered, swipe, random, scale item) | is `v` / one of them          |
| `gt(n)`, `gte(n)`            | ordered, number, scale item                                 | is above (or equal to) `n`    |
| `lt(n)`, `lte(n)`            | ordered, number, scale item                                 | is below (or equal to) `n`    |
| `eq(n)`                      | number                                                      | equals `n`                    |
| `between(a, b)`              | number                                                      | is from `a` to `b`, inclusive |
| `has(v)`                     | multiple answers, span, relation                            | includes `v`                  |
| `hasAny(...)`, `hasAll(...)` | multiple answers                                            | includes one / all of them    |
| `count()`                    | multiple answers, span, relation                            | the number of answers         |

- Helpers compare **values**, not labels: `is("human_interest")`. See
  [Values and labels](references.md#values-and-labels).
- Ordered values are numbers: `is(2)`, not `is("2")`.
- Helpers are false while unanswered (`count()` is 0).
- A scale item: `$var.trust.items.media.gte(4)`.
- A special answer by its kind: `$var.age.is("dont_know")`,
  `$var.topics.has("not_applicable")`, or `$var.age.special` (the kind
  given, else null).

## Questions a condition skips

A skipped question counts as **unanswered** for what follows. In unit questions it
is stored as _skipped_ and empty in the results; a unit is finished when
every question is answered or skipped. Conditions are checked again when
the coder moves on, so changing an earlier answer can show or skip later
questions.

## Inside and outside unit questions

- **Outside** unit questions: about the coder (screening, consent,
  groups). To skip unit questions as a whole, give them a condition.
- **Inside** unit questions: checked per unit, with this unit's earlier answers
  and its data (in script mode: `$unit.lang === "nl"`).

## Conditions in How the unit looks or a text

To show part of How the unit looks or a text only in some cases, write a
`::: if` block; no **Only for some coders** needed:

```example
answers:
  group: experiment | control
---
::: if $var.group.is("experiment")
**Note:** this article was flagged by fact-checkers.
:::

Read the article and answer the questions below.
```

See [Showing parts conditionally](template-blocks.md). Which units a coder
gets is set by the unit questions' units, not by conditions (see
[Handing out units](unit-distribution.md)).
