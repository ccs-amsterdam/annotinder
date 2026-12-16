---
title: Units everyone codes
section: Units and distribution
order: 6
summary: Units that every coder codes besides their own units - for intercoder reliability.
---

**Units everyone codes** are units every coder codes, besides their own:
when coders divide the work, they give units all of them coded, for
intercoder reliability (overlap). They are the units in the test set
`overlap` (see [Coder, group and part sets](sets.md)). For only some
coders, put a unit in each of their coder sets instead (`["anna","bob"]`
in the column the coder set is made from).

## Setting it up

1. Mark the units: **Create special set…** → **Test set** on **Units**
   (or **Assign test units** on **Coders**); or write `overlap` in a
   column of your CSV and make the test set from it
   ([Sets from a column](sets.md#sets-from-a-column)); or **Kind…** in a
   unit's menu on **Units**.
2. Select the unit block: **Units everyone codes** shows the count;
   choose where they go.

## Placement

| Placed                          | Coders get                           |
| ------------------------------- | ------------------------------------ |
| **Spread throughout** (default) | these units evenly among their own   |
| **Before the normal units**     | these first                          |
| **After the normal units**      | these last                           |
| unticked                        | none in this unit block              |

Spread: 100 own units and 4 that everyone codes gives one after every 20. With
[Units that still need coders](shared-queues.md) and no maximum of units per coder,
they come at random (about one in ten, at most twenty apart). Coders can't
tell which units everyone codes. Check and practice units are placed the same
way.

- **Spread** (best practice): coded fresh and tired alike, and coders
  can't take extra care with them.
- **Before**: a calibration round to retrain coders early, but it
  inflates reliability. Use it for training, not as the estimate.
- **After**: coders who stop early never reach it.

## Intercoder reliability designs

1. **Pilot**: two or three coders code the same 50 units; compute
   reliability, discuss disagreements, improve the codebook. Repeat.
2. **Main coding**: divide the sample, plus about 10% overlap (at least
   50-100 units), spread through (see
   [Giving each coder their own units](own-units.md)).
3. **Report** reliability on the overlap, e.g. Krippendorff's alpha.

Rare categories need a larger overlap: at 2% prevalence, 100 units hold
about two. With a [Stop this unit](stop-this-unit.md) item that stops
units once coders agree, the overlap is the honest place to measure
reliability.

## Check units

Units with a known answer: `check` in `test_set`; answers are checked and
coders who fail can be stopped. See
[Test units](special-units.md).
