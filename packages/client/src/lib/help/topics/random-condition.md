---
title: Random groups
section: Question types
order: 7
summary: An item that assigns each coder (or, in a unit block, each unit a coder gets) one of its conditions, without asking - drawn at random or balanced, optionally set by a URL parameter.
---

**Random groups** give every coder one of its **conditions** (groups) when they
reach it, without asking: drawn at random or balanced. A URL parameter of
the link can set it instead. Use the condition
like any answer, to show different questions or texts (see
[Experimental conditions](experimental-conditions.md)).

## Adding one

In a coder block, a row's menu: **Add inside** (or **Add below**) → **Random groups**. Give it an
**Item Name**, e.g. `group`, and its **Conditions** (the groups: every
group is listed). It can also go in a unit block: see
[In a unit block](#in-a-unit-block). (In the design format it is an
`experiment` item.)

Put it first to assign the condition at the start, or after screening or
background questions to assign later.

## Assigned

| Assigned                                    | The coder gets                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| **At random**                               | a condition at random; **weights** 2 and 1 give about two thirds and one third |
| **Balanced (the value fewest coders have)** | the condition fewest coders have so far; ties at random                        |

**At random** is what most experiments assume, but group sizes vary (with 40
coders, 25/15 is quite possible). **Balanced** keeps groups equal; it
counts the coders who reached it and are still coding or completed the
study. Coders who stopped, were screened out or blocked later, or ran out
of their [time to finish](coder-experience.md#time-to-finish), free their
place.

## Balanced within groups

With **Balanced**, under **Balance within groups of**, choose earlier questions or
[URL parameters](session-parameters.md): with `gender`, the conditions are
balanced among women and among men; with `session.wave`, per wave. Those
questions must come before it, in a coder block.

## Assigned when reached, never changed

The condition is drawn when the coder **reaches** the item: after
screening, screened-out coders never get one and don't count in the
balance. Once assigned it never changes (going back, reloading, another device, a new
design version). Changing options or weights only affects coders who
reach it afterwards.

### URL parameter

A value from the link (`?wave=2`) is a [URL parameter](session-parameters.md):
`$var.wave.value`. To let it set the condition (e.g. a panel that
assigns the groups and sends each its own link), list its values (the
conditions) in the Study entry, tick **A URL parameter can set the
condition** and choose the parameter.

- A link that carries a value decides the condition. That isn't random:
  the randomisation is then the panel's.
- A coder without a value is drawn, as **Assigned** says: a link without
  the parameter, a coder you added, a coder who started before the
  Random groups or the parameter were there.
- A value that isn't one of the conditions is refused: the link doesn't
  start.

In `sessions.csv`, the column `<name>.assigned` says how each
condition was assigned: `link` (the link's URL parameter set it) or
`drawn`.

## In a unit block

Random groups directly in a unit block give a condition **per unit**:
each unit a coder gets is drawn at random (by the weights) when the
coder gets it. That compares conditions within coders: every coder sees
units in each condition.

- Only conditions and weights: no URL parameter, no balance.
- The condition is stored as an answer on the unit, and never changes.
- Read it as `$var.<name>` anywhere in that unit block, also in **How the
  unit looks** (the unit is drawn before it is shown). Other blocks can't
  read it.
- Not in **If/else branch**: every unit gets one.

A condition that is the same for every coder belongs in the unit data.

## Using the condition

Like a single category: `$var.group.value`, `$var.group.label`.

- **Conditions**: `$var.group.is("treatment")` (see [Conditions](conditions.md)).
- **How the unit looks**:

```example
unit:
  headline: Storm hits the coast
  text: Heavy rain and wind caused flooding in several towns on Tuesday.
answers:
  group: treatment | control
---
::: if $var.group.is("treatment")
> **Note:** this article was written by an AI system.
:::

# $unit.headline

$unit.text
```

- **Units**: Random groups never choose the units. To give coders their
  own units, a crowd assigns them to unit groups on **Coders** (see
  [Experimental conditions](experimental-conditions.md#giving-each-group-its-own-units)).

The conditions are in `sessions.csv` (see [Downloading results](results.md)).
