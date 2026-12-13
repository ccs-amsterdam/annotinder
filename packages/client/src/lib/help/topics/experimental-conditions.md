---
title: Experimental conditions
section: Units and distribution
order: 4.5
summary: Random groups - how coders get a condition, using it in the design, and giving each condition its own units.
---

A **condition** (such as `control` or `treatment`) is assigned by a
[Random groups](random-condition.md) item when the coder reaches it.
Everyone uses the same link. The condition is drawn, at random or
balanced; a URL parameter of the link can set it instead.

## Adding Random groups

1. In a coder block: **+** → **Random groups**.
2. **Item Name**, e.g. `framing` (used as `$var.framing`).
3. **Assigned**: **Balanced** (equal groups) or **At random**
   (independent, as most experiments assume; optionally weighted).
   Optionally tick **A URL parameter can set the condition** (e.g. a
   panel that sends each group its own link).
4. **Conditions**: the groups, each listed (with condition sets, each can get one: below).

Put it first to assign at the start, or later, after screening or to balance on earlier answers.

## Using a condition

`$var.framing.is("treatment")` as the condition of a
[Only for some coders, or of a block](conditions.md), a `::: if` in
How the unit looks, or the return link of **End here**. To show the unit
differently per condition, put a **How the unit looks** item in **Only for some
coders** (see [How the unit looks](layout-templates.md#in-the-tree)).

## Giving each condition its own units

The quick way: in **Settings**, **How coders get units** → **Change**,
click **Coders see units based on their assigned condition**. Type the
conditions (one per line) and click **Make them**: the units are split over the conditions at random (a
`condition_set`), and Random groups at the start of the design draw
each coder's condition. The box is ticked once the design has such Random
groups; clicking it then says where the condition is set.

By hand:

1. Give the units a **condition set**: a column `condition_set` with each
   unit's condition (see [Coder, condition and part sets](sets.md)), or
   **Make a condition set…** in the form of Random groups.
2. Beside each group, choose **units: <set>**, or click **Add groups
   from the condition sets**: each free condition set goes to the group
   of its name, or to a new group. Unit blocks after it give each coder
   the units of their groups' sets, the units without a condition set,
   and the test units.

Deploying checks that every condition set a group gets has units. A group
without a condition set gets no units of its own, and a condition set
goes to one group at most.

Two Random groups items (a crossed design) each give their own condition
sets: a coder gets the units of both their groups' sets.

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
results. Each can link its own condition sets (see above): a coder gets
the units of both. For units per combination, make one with the
combinations as conditions (`control_positive`, ...).
