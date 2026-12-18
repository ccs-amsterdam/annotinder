---
title: Experimental conditions
section: Units and distribution
order: 4.5
summary: Random groups - how coders get a condition and using it in the design; unit groups give coders their own units.
---

A **condition** (such as `control` or `treatment`) is assigned by a
[Random groups](random-condition.md) item when the coder reaches it.
Everyone uses the same link. The condition is drawn, at random or
balanced; a URL parameter of the link can set it instead.

## Adding Random groups

1. In a coder block, a row's menu (**⋯**): **Add inside** (or **Add below**) → **Random groups**.
2. **Item Name**, e.g. `framing` (used as `$var.framing`).
3. **Assigned**: **Balanced** (equal groups) or **At random**
   (independent, as most experiments assume; optionally weighted).
   Optionally tick **A URL parameter can set the condition** (e.g. a
   panel that sends each group its own link).
4. **Conditions**: the groups, each listed.

Put it first to assign at the start, or later, after screening or to balance on earlier answers.

## Using a condition

`$var.framing.is("treatment")` as the condition of a
[If/else branch, or of a block](conditions.md), a `::: if` in
How the unit looks, or the return link of **End here**. To show the unit
differently per condition, put a **How the unit looks** item in **Only for some
coders** (see [How the unit looks](layout-templates.md#in-the-tree)).

## A condition per unit

To compare conditions within coders, put Random groups directly in a
unit block: each unit a coder gets is drawn a condition at random (see
[Random groups in a unit block](random-condition.md#in-a-unit-block)).

## Giving each group its own units

Random groups never choose the units. In a crowd, assign the coders to
**unit groups** instead: on **Coders**, answer **Assign coders to unit
groups?** with **Yes**, then import the groups with the units or divide
the units into groups at random (see
[Coders and progress](coders-and-progress.md#unit-groups)). Each coder
gets a group and its units; in the design the group is
`$coder.groups.<group set>`, e.g. `$coder.groups.framing.is("treatment")`.

## Conditions from a URL parameter

Declare a [URL parameter](session-parameters.md) with a list of values
(the conditions), e.g. `arm` with `control` and `treatment`. In Random
groups, tick **A URL parameter can set the condition** and choose it.

- A coder whose link carries a value gets that condition
  (`?arm=treatment`).
- A coder without a value is drawn, at random or balanced, as
  **Assigned** says: a link without the parameter, or a coder you added.
- A value that isn't one of the conditions is refused: the link doesn't
  start.

The results say how each condition was assigned (see
[Random groups](random-condition.md#url-parameter)).

## Two factors

One Random groups item per factor: `framing` (control, treatment) and
`valence` (positive, neutral, negative), each its own column in the
results. For units per factor, use two group sets of unit groups: a
coder gets the units of both their groups.
