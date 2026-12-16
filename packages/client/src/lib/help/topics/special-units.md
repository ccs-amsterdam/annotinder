---
title: Test units
section: Units and distribution
order: 7
summary: Test units - every coder codes them (units everyone codes), their known answer is checked silently (check units) or with feedback (practice) - written in your CSV, or made in AnnoTinder.
---

**Test units** are the units with a value in the units' `test_set`
column: `overlap`, `practice` or `check` (one per unit; empty: a coding
unit). They are everyone's: every coder gets them besides their own units
(`coder_set` and group sets don't select them). A test unit with a
part (`part_set`) is only in the unit blocks of that part.

A unit block mixes them in with each coder's units. Its **Units**
section lists each kind the units have, ticked by default, with where it
goes: **Spread throughout** (the default for units everyone codes and
check units), **Before the normal units** (the default for practice
units) or **After the normal units**; unticked, the block leaves it out
(see [Units everyone codes](overlap.md#placement)). The checks on
practice and check units are under their kind.

| `test_set` | Its units                             | Coders notice             |
| ---------- | ------------------------------------- | ------------------------- |
| `overlap`  | units everyone codes, for reliability | nothing                   |
| `check`    | known answer, checked silently        | nothing, unless they fail |
| `practice` | known answer, coders told when wrong  | feedback, answer again    |

## Write them in your units

A column with each unit's test set (`overlap`, `practice`, `check`; made
into the test set with [Sets from a column](sets.md#sets-from-a-column)),
plus a column with the right answers of each checked question, of any
name. The unit block names the column per question (see
[Practice units](#practice-units) and [Check units](#check-units)). A
practice message can use any column too:

```text
id,text,coder_set,test_set,sentiment_answer,sentiment_why
a1,The minister resigned.,anna,,,
a2,Prices fell again.,bob,,,
a3,The team won the cup.,,overlap,,
a4,The factory closed.,,check,negative,
a5,A new park opens.,,practice,positive,It is good news for the neighbourhood.
```

After the upload, **Units** offers to make the test set (and the coder
set) from the columns of those names. Coders never get a right-answer
column of check units (_server only_). Deploying warns when the unit
blocks also show it, as coders then get it with every unit.

## Or make them in AnnoTinder

- **A number of test units**: **Create special set…** → **Test set** on
  **Units**, or **Assign test units** on the **Coders** page with **I
  assign them**: give a number of units everyone codes, practice and check
  units, and the units with the most coders become them (equals at
  random). An existing test set is overwritten, after asking
  (**Reassign test units**).
- **Single units**: **Kind…** in a unit's menu on **Units** (or for the
  selected units, in the bar): a normal unit, or `overlap`, `practice` or
  `check`. You can change it at any time.
- **Right answers**: **Right answers…** in the menu of a practice or check
  unit on **Units**, or in the form of the unit block, under **Check
  units** or **Practice units** in **Units**: tick the questions, choose
  their columns and click **Write check answers…** or **Write practice
  answers…**. Step through the units (shown with the first How the unit
  looks) and pick the right answer. It is written to the question's
  column. Drafts until deployed.

## Test units and coders

A test unit is for all coders, not for the coders per unit. A test unit
that becomes a normal unit again keeps its coders: with **I assign
them**, each coder who coded it keeps it, also when that is more than
the coders per unit.

## Right answers

| Cell                | Right when the answer is                |
| ------------------- | --------------------------------------- |
| `positive`          | this option                             |
| `a;b`               | exactly these options (several answers) |
| `positive\|neutral` | any of them                             |
| `3..5`              | a number (or ordered value) from 3 to 5 |

Empty: not checked. Deploying warns about test units without answers and
answers that can never be right.

## Practice units

Best placed **Before the normal units** (the default), as a practice round. Tick the questions under
**Practice units: questions with feedback when a coder answers wrong**, and
choose the column with each one's right answers. A wrong answer shows the
question's message when wrong, a template like a question text (e.g.
`$unit.sentiment_why`), else the **Message when wrong** of the unit block,
else the expected answer, and the coder answers again (untick **Answer
again until right** to let them go on). Tries are in `timings.csv`
(`practice_tries`).

`$unit.test_set` is a unit's test set: `"practice"` on practice units
(`::: if $unit.test_set === "practice"`), `"overlap"` or `"check"` on
those, and empty on coding units. When a design uses it, it comes with
every unit, so a coder looking behind the scenes can tell check units apart.
A question's [instructions](questions.md#instructions) can open by
themselves on practice units. Practice answers reach the browser; check
answers never do.

## Check units

Tick the questions under **Check units: questions checked silently**, and
choose the column with each one's right answers. With
**End the session when a coder answers too many wrong**, coders start with
a _health_ (e.g. 5) that drops per wrong answer (and optionally rises per
right one); at 0 the session ends as screened out. Under **At 0:
screened out**, write the **Message** coders see and, optionally, where
**Then send coders to** (a link or a setting, as for
[End here](end-items.md)). Check answers are in the results, for accuracy
afterwards. Each annotation says the kind its unit had when the coder got
it (`unit_kind` in `annotations.csv`).
