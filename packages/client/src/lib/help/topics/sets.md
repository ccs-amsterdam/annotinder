---
title: Coder, group and part sets
section: Units and distribution
order: 2
summary: The study's sets - who codes each unit (coder_set), parts of the study (part_set), test units (test_set) and a crowd's unit groups (group sets) - made from a column of the units or in AnnoTinder.
---

A study's **sets** say which units go where: who codes each unit, the
parts of the study, the test units, and in a crowd its
[unit groups](coders-and-progress.md#unit-groups). They are kept apart
from the units' data: made from it, then on their own.

| Set column  | Label     | Says                                                   | Used by                                                                                 |
| ----------- | --------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `coder_set` | Coder set | who codes the unit, by coder                           | the **Coders** page (see [Giving each coder their own units](own-units.md))             |
| `part_set`  | Part set  | the part of the study, e.g. `pre`, `post`              | unit blocks show one part (see [Handing out units](unit-distribution.md))               |
| `test_set`  | Test set  | `overlap`, `practice` or `gold` (empty: a coding unit) | where unit blocks put test units, and their checks (see [Test units](special-units.md)) |

A crowd can also have **group sets** of any other name: each set a group,
a unit in none of its groups is for every group.

Without them every coder gets all units. Each value of a set column is a
**set**: its units.

## Sets from a column

Every column you upload is data, also one named `coder_set` (see
[Uploading units](uploading-units.md)). To make sets from a column:
**Create special set…** on **Units** → **From a column**, choose the
column and the set column it makes (a crowd can name a new group set),
then **Make the sets**. After an upload with a column named like a set
column, **Units** offers **Make sets from …** for it.

Each value becomes a set. A cell can hold several sets, in JSON:

| Cell                     | Means                                                 |
| ------------------------ | ----------------------------------------------------- |
| `post`                   | in set `post`                                         |
| `["pre", "post"]`        | in `pre` and `post`                                   |
| `{"pre": 1, "post": 4}`  | in `pre` as its first unit, in `post` as its fourth   |
| _(empty)_                | in no set                                             |

Any single value works: numbers become set names (`1`, `2`), and a `list`
field's items are its sets. A set with positions needs one for each of its
units. `test_set` takes one of `overlap`, `practice` or `gold` per unit.
Set names can't contain `;` or `#`. Making the sets again replaces what the
set column had.

The sets stand on their own: changing a set never changes the column, and
the column never changes the sets. If they no longer match, that is your
choice. A design never reads sets: what should change how a unit is shown
belongs in the units' data.

For a coder set, each value is looked up as an email address of your
coders who sign in (ignoring capitals), then as a coder id (as in a
downloaded file). Addresses without a coder are listed, with **Add these
coders**; then make the sets again. AnnoTinder keeps the coders by id.

## Seeing them

On **Units**, each set column has a row with its label, sets and counts;
click a set to see its units. The table shows each unit's sets.

## Making them in AnnoTinder

**Create special set…** on **Units** makes any of them (or **From a
column**, above):

- **Coder set**: opens the **Coders** page, where **+**, **−** and
  **Distribute units** assign the units to the coders who sign in (see
  [Assigning units](coders-and-progress.md#assigning-units)).
- **Part set**: a number of values (`part1`, `part2`, ...) or names, one
  per line (`pre`, `post`). Units are shuffled and divided evenly (also
  **Make a part set…** in the form of unit questions).
- A crowd's **group sets** are made on **Coders** (**Assign groups…**).
- **Test set**: a number of units everyone codes, practice and gold
  units: the units with the most coders (practice units in the order
  taken). Or change a unit's **Kind…** in its menu on **Units** (see
  [Test units](special-units.md)).

If the column exists, making it again overwrites it, after asking. For a
part set you can instead **Assign units without a value,
keep the rest**: units with no value that aren't test units get one,
spread evenly over its values, at random. Every current value stays.

## Adding units later

New units are in no set. The upload asks per set column: leave them out,
spread them over its sets, or make new sets (not for a coder set: new
coders are added on **Coders**). Test units stay as they are. Or make the
sets from a column again.

Coders with a set keep their session: once you deploy the units, they pick up
their new units on their next visit, and are told how many (the message is
set when you deploy). A finished session opens again for them, unless it has
closed (**When coders finish** in the study's **Settings**).

## Moving units between coders

**Coders** in the coder set's row opens the
[Coders page](coders-and-progress.md#the-coders-page): per coder the
units done of those they have (and their units in the draft, where it
differs), and how many units no coder has. Units a coder coded always stay theirs.

- **Give units to other coders…** in a coder's menu gives the units they
  haven't coded to the others, those with the fewest left first (the ones never sent to
  them first: a unit they were sent may be on their screen). A coder who
  coded nothing leaves the coder set (they can't start a session).
- **+** and **−** in a coder's **Uncoded** cell add units or take uncoded
  units away, and **Distribute units over the selected coders** gives out
  every unit that can still take a coder; **Save** writes them (see
  [Assigning units](coders-and-progress.md#assigning-units)). Units a
  coder coded stay theirs.

Like every change to sets, these are drafts until you deploy the units;
the Coders page shows **Set (draft)** while the draft differs from what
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
