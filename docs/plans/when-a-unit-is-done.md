# Plan: when a unit is done

Status: built (0.11), except §7 (open). §7 is open and is not part of this plan.

How units go to coders has three separate questions:

1. **Which units a coder may get**: their own set, their group, the unit
   block's part.
2. **How many coders a unit gets**: everyone, or min/max coders per unit.
3. **When a unit is done**: enough coders, coders agree, a coder says it is
   irrelevant.

Today "Units that still need coders" mixes 2 and 3: agreement is part of
its numbers. This plan separates them. Question 1 (sets, groups, Random
groups) is still open (§7).

## 1. Stopping rules: an item in a unit block

A new item in a unit block, **Stop this unit**, replaces "until coders
agree" (`divide.until`).

- **The rule** is a condition on the questions above it in the same unit
  block: "5 coders gave the same answer to *sentiment*", "1 coder answered
  *irrelevant* = yes", or both. Validation is local to the design: only
  questions above the item, in the same block.
- **A reason**: the item names why the unit stops (for example "done",
  "irrelevant"). The reason is kept with the unit and shown in the
  results.
- **Scope**, with defaults:
  - this unit block (default) or all unit blocks;
  - all groups (default) or only the coder's group.
- **Where it is in the block matters.** When a coder reaches the item, the
  answers above it are saved (it is a save point), then the rule is
  checked.
  - For this coder: when the rule holds, the rest of the unit's
    questions are skipped. A rule that needs only the coder's own answers
    is checked in the browser, at once.
  - For everyone else: the unit leaves the queue (server).
- **A unit can come back.** "Stopped" is not an event but the rule holding
  for the unit's current answers. It is checked again whenever someone
  saves an answer to that unit. When a coder corrects "irrelevant", the
  unit returns to the queue.
- **Coders who missed a returned unit.** The end item checks for gaps and
  shows the usual message ("x new units were added while you were
  coding") with its button.
- **Coders already on the unit** finish it. The most coders per unit
  limits extra coding. The live event stream may tell them it is done (a
  nice extra, not needed).
- **Test units** (practice, gold, units everyone codes) ignore the rule.
- **Every way of getting units** can use it. With "Everyone codes every
  unit" a stopped unit is not coded by everyone: the help says so.
- **Two unit blocks with the same units:** a coder who coded a unit in the
  first block gets it in the second (it is theirs, as now). A stop only
  keeps a unit from new coders.

Format: a new item type in a unit block, and a new design format version.
The upgrade turns `divide.until` into a stop item at the end of each unit
block that has the agreement question. Because the distribution is a study
setting, not in the design, this needs a server data step.

## 2. Min and max coders, and batches

The `priority` setting (`random` | `batch`) goes. What is left: **min
coders**, **max coders**, **batch size**, and the units per coder.

- **Min** is how many coders a unit needs at least. **Max** is the hard
  limit. Everything between them is extra, spread as evenly as possible.
- **The order** a coder gets units in, among those they may still take:
  1. a unit in the window with fewer than min coders, the least coded
     first, at random among ties;
  2. if there is none in the window: the next unit below min after the
     window;
  3. once every unit has min coders: any unit below max, the least coded
     first.
- **The window** is the first `batch size` units, in the queue's order,
  that have fewer than min coders. It is not a stage to finish. When a
  lease runs out, that unit is below min again and back in the window, so
  it goes out first.
- **Empty batch size** means one window of all units: every unit is handed
  out at random until it has min coders, then the second round up to max.
  With min 1 this is "every unit once first".
- **Leases** count toward min, as now, so units don't get more coders than
  needed.
- **Changes in behaviour:** max is no longer only a cap. When every unit
  has min coders, a new coder still gets work, up to max.
- "Until coders agree" goes from the numbers (§1), and with it the
  refinements that tie it to max and min.

## 3. Time to finish

A study setting in Settings, for every way of getting units:

- **A time after starting** (for example 2 hours, 3 days), and/or **a
  date** to finish before.
- The coder is told at the start, and sees what is left in the User menu
  ("3 days left").
- After it, the coder gets a closed state, "time's up", which fits the
  existing closed states. Their answers stay.
- **Used by the balanced draw of Random groups:** it counts only coders who
  are still active or finished, so coders who ran out of time free their
  place. Today everyone who reached the draw counts.
- §7 uses the same rule for groups.
- **One card in Settings, "Time limits"**, holds both time settings: **Time
  to finish** (this one) and the existing reopen time (how long a coder can
  go back after finishing, `reopenMinutes`), with one sentence each.

## 4. Settings and the Coders page

**Settings holds what is fixed once coders are in; the Coders page holds
what you adjust while the study runs.**

- **Settings** (and the new-study dialog): how coders join, which way
  coders get units, and the time to finish.
- **Coders page**: the numbers (min/max coders, batch size, units per
  coder), the sets, moving units, and progress, all next to each other.
- The deploy check sends you to the Coders page when numbers are missing.
- No design question is chosen on the Coders page any more: the agreement
  question moves into the design (§1). (§7's "balance on an answer" would
  bring one back; see there.)

## 5. Moving units when a unit is in several sets

A unit can be in several coder sets (`anna;bob`). Moving acts on one set:
"move from anna to carol" takes the unit out of anna's set and puts it in
carol's. bob keeps it. The row shows "also in: bob". A unit a coder
already coded stays theirs, as now. Check what moving does today and make
it so.

## 6. Small

- `packages/contracts/src/distribution.ts:14`: the comment still says "an
  experiment that selects units".

## 7. Sets, groups and Random groups

Decided in [team-and-crowd.md](team-and-crowd.md); the notes below led to it.

Not decided, so not part of the build. Notes so far:

- **The common case:** units in sets, each set coded by several coders.
  Today this needs Random groups linked to condition sets, with every group
  listed in the design. That works but feels wrong: it is a distribution
  feature in the design.
- **The direction:** which units a coder gets is the distribution's job,
  including putting coders into groups that share a unit set. Random groups
  become only a design variable (questions, instructions, layout). The
  link runs the other way: the coder's unit set is a value the design can
  read, in "Only for some coders".
- **One `unit_set` column** instead of `coder_set` and `condition_set`; a
  coder has a unit set. With You assign you give it; with groups it is
  given automatically. `part_set` stays (a filter of a unit block).
- **Groups:**
  - a coder is put in a group at their first unit block, so coders
    screened out before it never take a place;
  - the group with the fewest places taken goes first;
  - a place counts while the coder is active or finished; time to finish
    (§3) frees it;
  - the group is in the results.
- **Balancing groups on an earlier answer:** possible by reusing Random
  groups' `stratify` draw. The answer must be a one-choice question in a
  coder block before the first unit block, and the unit set can't be used
  in a condition before the first unit block. But this puts a design
  question on the Coders page again, which §4 just removed for agreement.
  It may be unavoidable here.
- **What it costs:**
  - Random groups lose `units` (just built);
  - the format upgrade turns linked Random groups into groups and rewrites
    conditions on that variable;
  - crossed unit narrowing goes (combined sets instead);
  - drawing a group from earlier answers goes for units (unless kept as
    above).
- **The list of ways**, not decided. Candidates:
  - You assign;
  - Divide units;
  - groups (Coder groups, Group sets, Auto-assign coders to groups);
  - Everyone codes every unit.

  One idea: groups don't divide, but Divide units can add groups. Another:
  Divide units and Everyone are groups with one group.
- **Mixed** stays as built for now. Each coder still has their own way;
  only the names change.

## 8. Order of work

1. Time to finish (§3): independent.
2. Min/max and batches (§2), and the numbers to the Coders page (§4).
3. Stopping rules (§1): the item, the format upgrade and data step, and
   "until coders agree" removed.
4. Moving units in several sets (§5), and §6.
5. Words, help, guide, docs, CHANGELOG and tests with each step.
