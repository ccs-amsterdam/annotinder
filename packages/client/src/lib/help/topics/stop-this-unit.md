---
title: Stopping a unit
section: Unit blocks
order: 1.5
summary: A Stop this unit item ends a unit early when coders' answers say so - when enough coders agree, or a coder says it is irrelevant - and new coders don't get it.
---

A **Stop this unit** item in a unit block stops a unit when coders'
answers say it is done. For example:

- stop when 3 coders gave the same answer to `sentiment`: easy units get
  few codings, hard ones more;
- stop when 1 coder answered `relevant` = `no`: nobody codes the rest of
  an irrelevant unit.

```text
Unit block                     news articles
  How the unit looks
  relevant                     categories: yes, no
  Stop this unit (irrelevant)  1 coder answered relevant = no
  sentiment                    categories
  Stop this unit (done)        3 coders gave the same answer to sentiment
  topics                       categories
```

## Adding one

1. In a unit block, choose **Add** and **Stop this unit**. Put it below
   the questions its rules use.
2. Give a **reason**, such as `done` or `irrelevant`. The results keep it
   with the unit.
3. Under **Stop when**, add a rule:
   - _n coders give the same answer to_ a question with one answer
     (categories, ordered options, swipe);
   - _n coders answered_ an option of a question.
4. With more than one rule, all must hold.

## What happens

When a coder gets to the item, their answers so far are saved and the
rules are checked over every coder's answers to the unit.

- **For this coder**: when the rules hold, they skip the rest of the
  unit. A rule on the coder's own answer ("1 coder answered") is checked
  in the browser, at once.
- **For other coders**: new coders don't get the unit. Coders who have it
  already finish it.
- **A unit can come back.** "Stopped" means the rules hold for the
  answers as they are now. When a coder changes an answer and the rules
  no longer hold, the unit goes to new coders again. A coder at the end
  of the study is told about units that came back.

Test units (practice, check, units everyone codes) never stop.

It works with every way of getting units. With **All units**, a stopped
unit is not coded by every coder.

## More

Under **More**:

- **For whom**:
  - **Everyone** (default): every coder's answers count, and new coders
    don't get the unit.
  - **The coder's group**: only the answers of the coders in the coder's
    own group (of a group set) count. Then a unit stops for each group by
    itself.
  - **Only this coder**: the coder's own answer counts, so a rule is
    _the coder answered_ an option. The coder skips the rest of the unit,
    and the unit in all their later unit blocks. Other coders still get
    it. To skip items within one unit block, use
    [Only for some coders](conditions.md) instead.
- **Stops the unit in**: this unit block (default), or every unit block
  with the same units. Not for **Only this coder**: it counts in all the
  coder's later unit blocks.

## In the results

The results export has `stops.jsonl`: each stopped unit, its unit block
and reason (and group). A stop for only this coder isn't listed: the
coder's answers show it. The downloaded units table has a `stopped`
column with the reasons.

## In the design format

A `stop` item, directly in the unit block's `children`:

```json
{
  "type": "stop",
  "reason": "done",
  "when": [{ "question": "sentiment", "agree": 3 }],
  "scope": { "blocks": "this", "for": "everyone" }
}
```

A rule is `{ "question", "agree": n }` or `{ "question", "value", "coders": n }`.
`for` is `everyone`, `group` or `me`; with `me`, every rule is
`{ "question", "value", "coders": 1 }`, and there is no `blocks`.
