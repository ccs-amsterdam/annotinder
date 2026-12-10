---
title: Coder, condition and part sets
section: Units and distribution
order: 2
summary: The units' columns with a role - each unit's coder sets (coder_set), each condition's units (condition_set), parts of the study (part_set) and test units (test_set).
---

Four columns of your units have a fixed name and meaning. Any other column
is data (text to show, metadata).

| Column          | Label         | Says                                                   | Used by                                                                                                 |
| --------------- | ------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `coder_set`     | Coder set     | the unit's coder sets: `set01`, `set01;set02`          | **Expert coders** (see [Giving each coder their own units](own-units.md))                               |
| `condition_set` | Condition set | the experiment's conditions the unit is for            | an [experiment](experimental-conditions.md) that gives each condition its own units                     |
| `part_set`      | Part set      | the part of the study, e.g. `pre`, `post`              | a unit loop shows one part (see [Handing out units](unit-distribution.md))                              |
| `test_set`      | Test set      | `overlap`, `practice` or `gold` (empty: a coding unit) | where loops put test units, and their checks (see [Overlap, gold and practice units](special-units.md)) |

Without them every coder gets all units. Each value of a `*_set` column is
a **set**: the units with that value.

## Role columns in your CSV

Name a column like the role and it is that column (see
[Uploading units](uploading-units.md)). Each cell lists the unit's values:

| Cell          | Means                           |
| ------------- | ------------------------------- |
| `set01`       | in `set01`                      |
| `set01;set02` | in `set01` and `set02`          |
| `set01#3`     | in `set01`, as its third unit   |
| _(empty)_     | in no set                       |

`test_set` takes one of `overlap`, `practice` or `gold` per unit. Values
can't contain `;` or `#`. Uploading a role column again replaces it.

Each set of `coder_set` goes to one expert coder, on the **Coders** page
(see [Coder sets](coders-and-progress.md#coder-sets)). A set named after
a coder (their name or email address, ignoring capitals) goes to that
coder by itself, so a column `anna;bob` works too.

## Seeing them

On **Units**, each role column has a row with its label, values and
counts; click a value to see its units. The table shows each unit's cell.

## Making them in AnnoTinder

**Create special set…** on **Units** makes any of them:

- **Coder set**: divides the units into a set per expert coder you tick,
  and gives each coder theirs (also **Make coder sets** on **Coders** and
  in **Who codes**; see [Giving each coder their own units](own-units.md)).
- **Part set** or **condition set**: a number of values (`part1`,
  `part2`, ...) or names, one per line (`pre`, `post`). Units are shuffled
  and divided evenly (also **Make a part set…** in a loop's form, **Make a
  condition set…** in an experiment's).
- **Test set**: a number of overlap, practice and gold units, drawn at
  random (practice units in the order drawn). The coder set dialog can
  draw them too (**Redistribute test units**), or put selected units in
  `overlap`, `practice` or `gold` of `test_set` on **Units**.

If the column exists, making it again overwrites it, after asking. For a
coder, part or condition set you can instead **Assign units without a
value, keep the rest**: units with no value that aren't test units get
one (a coder set puts them in the sets of the coders you tick, those with
the fewest units first, with the coders per unit you give; a part or condition set spreads
them evenly over its values, at random). Every current value stays.

## Adding units later

New units with the column get their values. Without it, you choose per
column: leave them out, spread them over existing values, or make new
values. Test
units stay as they are.

Expert coders keep their session: once you deploy the units, they pick up
their new units on their next visit, and are told how many (the message is
set when you deploy). A finished session opens again for them, unless it has
closed (**When coders finish** in the study's **Settings**).

## Moving units between coders

**Coders** in the coder set's row opens the
[Coders page](coders-and-progress.md#the-coders-page): per coder their
sets, what they did and what is left, and how many units no coder has.

- Give a set nobody started to another coder: drag it, or **Assign
  to…** in its menu. This is live: no deploy needed.
- A started set stays with its coder. **New set from uncoded units** in
  its menu makes the units they haven't got yet a new set, for someone
  else.
- **Make coder sets** → **Assign units without a value, keep the rest**
  puts the units without a set in the sets of the coders you tick.
- **Make coder sets** → **Make it anew** divides everything again; **Keep
  the units coders already coded** keeps coded units with their coders.

Which units are in a set is a draft until you deploy the units; who has
a set is not.

## Changing values by hand

Tick units, then **Put in set**: a value and the column → **Put in**.
While a value is shown, **Remove from** takes units out. These are drafts
until you deploy; units a coder already got stay theirs.

## Sets are lists, not rules

A set is a fixed list, not a rule such as _"all units from 2024"_: it
doesn't change when you upload more, so a running study stays the same
and results say exactly who got what (see
[A design describes a process](design-reproducible.md)).

## Deleting a column

The bin icon next to it. Units stay. A column the deployed or latest
design uses can't be deleted.
