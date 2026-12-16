---
title: Test units
section: Units and distribution
order: 7
summary: Test units - every coder codes them (units everyone codes), their known answer is checked silently (gold) or with feedback (practice) - written in your CSV, or made in AnnoTinder.
---

**Test units** are the units with a value in the units' `test_set`
column: `overlap`, `practice` or `gold` (one per unit; empty: a coding
unit). They are everyone's: every coder gets them besides their own units
(`coder_set` and group sets don't select them). A test unit with a
part (`part_set`) is only in the unit blocks of that part.

A unit block mixes them in with each coder's units. Its **Units**
section lists each kind the units have, ticked by default, with where it
goes: **Spread throughout** (the default for units everyone codes and
gold units), **Before the normal units** (the default for practice
units) or **After the normal units**; unticked, the block leaves it out
(see [Units everyone codes](overlap.md#placement)). The checks on
practice and gold units are under their kind.

| `test_set` | Its units                             | Coders notice             |
| ---------- | ------------------------------------- | ------------------------- |
| `overlap`  | units everyone codes, for reliability | nothing                   |
| `gold`     | known answer, checked silently        | nothing, unless they fail |
| `practice` | known answer, coders told when wrong  | feedback, answer again    |

## Write them in your units

A column with each unit's test set (`overlap`, `practice`, `gold`; made
into the test set with [Sets from a column](sets.md#sets-from-a-column)),
plus a column with the right answer per checked question, `answer_<question>` (for practice and gold units alike),
and optional feedback on practice units in `feedback_<question>`:

```text
id,text,coder_set,test_set,answer_sentiment,feedback_sentiment
a1,The minister resigned.,anna,,,
a2,Prices fell again.,bob,,,
a3,The team won the cup.,,overlap,,
a4,The factory closed.,,gold,negative,
a5,A new park opens.,,practice,positive,It is good news for the neighbourhood.
```

After the upload, **Units** offers to make the test set (and the coder
set) from the columns of those names. Coders never get the answer and
feedback columns (_server only_).

## Or make them in AnnoTinder

- **A number of test units**: **Create special set…** → **Test set** on
  **Units**, or **Assign test units** on the **Coders** page with **I
  assign them**: give a number of units everyone codes, practice and gold
  units, and the units with the most coders become them (equals at
  random). An existing test set is overwritten, after asking
  (**Reassign test units**).
- **Single units**: **Kind…** in a unit's menu on **Units** (or for the
  selected units, in the bar): a normal unit, or `overlap`, `practice` or
  `gold`. You can change it at any time.
- **Right answers**: **Right answers…** in the menu of a practice or gold
  unit on **Units**, or in the form of the unit block, under **Gold
  units** or **Practice units** in **Units**: tick the questions and click **Create gold values…**
  or **Write practice answers…**. Step through the units (shown with the
  first How the unit looks) and pick the right answer (and, for practice
  units, the message when wrong). They are written to `answer_<question>`
  (and `feedback_<question>`). Drafts until deployed.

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
**Practice units: questions with feedback when a coder answers wrong**. A
wrong answer shows the unit's feedback (`feedback_<question>`), else the
**Message when wrong** of the unit block, else the expected answer, and the coder
answers again (untick **Answer again until right** to let them go on).
Tries are in `timings.csv` (`practice_tries`).

`$unit.test_set` is a unit's test set: `"practice"` on practice units
(`::: if $unit.test_set === "practice"`), `"overlap"` or `"gold"` on
those, and empty on coding units. When a design uses it, it comes with
every unit, so a coder looking behind the scenes can tell gold units apart.
A question's [instructions](questions.md#instructions) can open by
themselves on practice units. Practice answers reach the browser; gold
answers never do.

## Gold units

Tick the questions under **Gold units: questions checked silently**. With
**End the session when a coder answers too many wrong**, coders start with
a _health_ (e.g. 5) that drops per wrong answer (and optionally rises per
right one); at 0 the session ends as screened out. Under **At 0:
screened out**, write the **Message** coders see and, optionally, where
**Then send coders to** (a link or a setting, as for
[End here](end-items.md)). Gold answers are in the results, for accuracy
afterwards.
