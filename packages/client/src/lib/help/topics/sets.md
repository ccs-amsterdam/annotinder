---
title: Coder, condition and part sets
section: Units and distribution
order: 2
summary: The units' columns with a role - who codes each unit (coder_set), each condition's units (condition_set), parts of the study (part_set) and test units (test_set).
---

Four columns of your units have a fixed name and meaning. Any other column
is data (text to show, metadata).

| Column          | Label         | Says                                                   | Used by                                                                                    |
| --------------- | ------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `coder_set`     | Coder set     | who codes the unit, by email address: `anna@uni.nl`    | the **Coders** page (see [Giving each coder their own units](own-units.md))                |
| `condition_set` | Condition set | the conditions of Random groups the unit is for        | [Random groups](experimental-conditions.md) that give each condition its own units         |
| `part_set`      | Part set      | the part of the study, e.g. `pre`, `post`              | unit blocks show one part (see [Handing out units](unit-distribution.md))               |
| `test_set`      | Test set      | `overlap`, `practice` or `gold` (empty: a coding unit) | where unit blocks put test units, and their checks (see [Test units](special-units.md)) |

Without them every coder gets all units. Each value of a `*_set` column is
a **set**: the units with that value.

## Role columns in your CSV

Name a column like the role and it is that column (see
[Uploading units](uploading-units.md)). Each cell lists the unit's values:

| Cell       | Means                         |
| ---------- | ----------------------------- |
| `anna`     | for `anna`                    |
| `anna;bob` | for `anna` and `bob`          |
| `anna#3`   | for `anna`, as her third unit |
| _(empty)_  | in no set                     |

`test_set` takes one of `overlap`, `practice` or `gold` per unit. Values
can't contain `;` or `#`. Uploading a role column again replaces it.

`coder_set` names **your coders who sign in** only (the **Coders** page, **Add
coders**): each value is looked up as an email address (ignoring
capitals), then a coder id (as in a downloaded file); a value that
names none of them is refused, and the message lists them. AnnoTinder keeps
the coders by id.

## Seeing them

On **Units**, each role column has a row with its label, values and
counts; click a value to see its units. The table shows each unit's cell.

## Making them in AnnoTinder

**Create special set…** on **Units** makes any of them:

- **Coder set**: opens the **Coders** page, where **+**, **−** and
  **Distribute units** assign the units to the coders who sign in (see
  [Assigning units](coders-and-progress.md#assigning-units)).
- **Part set** or **condition set**: a number of values (`part1`,
  `part2`, ...) or names, one per line (`pre`, `post`). Units are shuffled
  and divided evenly (also **Make a part set…** in the form of unit
  questions, **Make a condition set…** in that of Random groups).
- **Test set**: a number of units everyone codes, practice and gold
  units: the units with the most coders (practice units in the order
  taken). Or change a unit's **Kind…** in its menu on **Units** (see
  [Test units](special-units.md)).

If the column exists, making it again overwrites it, after asking. For a
part or condition set you can instead **Assign units without a value,
keep the rest**: units with no value that aren't test units get one,
spread evenly over its values, at random. Every current value stays.

## Adding units later

New units with the column get their values. Without it, you choose per
column: leave them out, spread them over existing values, or make new
values (not for a coder set: new coders are added on **Coders**). Test
units stay as they are.

Coders with a set keep their session: once you deploy the units, they pick up
their new units on their next visit, and are told how many (the message is
set when you deploy). A finished session opens again for them, unless it has
closed (**When coders finish** in the study's **Settings**).

## Moving units between coders

**Coders** in the coder set's row opens the
[Coders page](coders-and-progress.md#the-coders-page): per coder the
units done of those they have (and their units in the draft, where it
differs), and how many units no coder has. Units a coder coded always stay theirs.

- The hand icon in a coder's row gives all the units they haven't coded to
  the others, those with the fewest left first (the ones never sent to
  them first: a unit they were sent may be on their screen). A coder who
  coded nothing leaves the coder set (they can't start a session).
- **+** and **−** in a coder's **Uncoded** cell add units or take uncoded
  units away, and **Distribute units over the selected coders** gives out
  every unit that can still take a coder; **Save** writes them (see
  [Assigning units](coders-and-progress.md#assigning-units)). Units a
  coder coded stay theirs.

Like every change to sets, these are drafts until you deploy the units;
the Coders page shows **Units (draft)** while the draft differs from what
is deployed.

## Changing values by hand

Tick units, then in the bar above the table **Put in set**: a value and
the column → **Put in**. While a value is shown, **Remove from** (in the
bar, or a unit's **⋯** menu) takes units out. These are drafts
until you deploy; units a coder already got stay theirs.

## Sets are lists, not rules

A set is a fixed list, not a rule such as _"all units from 2024"_: it
doesn't change when you upload more, so a running study stays the same
and results say exactly who got what (see
[A design describes a process](design-reproducible.md)).

## Deleting a column

The bin icon next to it. Units stay. A column the deployed or latest
design uses can't be deleted.
