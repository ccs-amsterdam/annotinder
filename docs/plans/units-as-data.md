# Plan: units as data

Status: approved, to build. Each study stays standalone
(studies-and-projects.md).

## 1. The idea

- **Unit data is fixed.** It is made and changed only by importing units.
  Nothing a study does (sets, test units, assignments, answers) writes to
  it; anything that would (deciding answers into a column) is an explicit
  import step.
- **Everything that is about a study lives apart from the unit data**:
  sets (parts, groups, the coder set), team assignments, which units are
  test units and of what kind, and the answers.
- **The promise:** how a unit was shown to a coder is fully described by
  the unit version and the design version kept with the answer.

## 2. Uploading

- **The id column**: a dropdown, with **Make random ids**.
- **A row per column in the file**: an existing unit field to fill (a text
  box that completes existing columns and fills in an exact match), or a
  new one. Empty: not uploaded.
- **The type**: a dropdown, filled in with the inferred type. The Fields
  panel can change it later. No roles, and no column names with a special
  meaning (`coder_set`, `part_set`, `test_set`, `answer_*`, `feedback_*`
  are ordinary names).
- **Inferring**: the id column is always text. A column is a number only if
  every value reads back unchanged (`007` stays text). Dates stay text. A
  cell that starts with `[` or `{` is read as JSON; a column of such cells
  is a list or (later) a json column.
- **The design checks take over**: a column the design uses that doesn't
  exist blocks a deploy (as now); a column with the wrong type for its use
  is a new warning (for example "options from" a text column).

## 3. Sets

- **A set is made from the unit data, then stands on its own.** Making
  groups or parts: pick a column, and each value becomes a set. Or make one
  from a filter or a selection on the Units page (§7).
- **A column can hold several sets and positions**, in JSON:
  - `"post"`: one set;
  - `["pre", "post"]`: several sets, no order;
  - `{"pre": 1, "post": 4}`: sets with the unit's position in each.

  Any single-value column works (numbers become set names: `"1"`, `"2"`).
- **Changing a set changes only the set**, never the column. If it no
  longer matches the data, that is the researcher's choice.
- **The design can't read sets.** What should change how a unit is shown
  belongs in the data, or in a coder's condition (§3.1).
- **Draft and deployed sets stay** as now.
- **The CSV export** has `sets.csv` in long form: a row per unit per set
  (`unit_id`, `set_column`, `set`, `position`). `units.csv` holds only the
  data. The raw export keeps `sets.jsonl`.
- **`annotations.csv` gets `unit_assigned`**: whether this coder would get
  this unit now, the way the study gives out units (their coder set, their
  groups; with all units or divided, whether the unit is still in the
  study).

### 3.1 Experimental conditions

How a unit was shown follows from the unit version and the design version
kept with each answer, and the coder's conditions, which never change once
given.

- **Per coder** (between coders), as now: Random groups in a coder block
  (`$var.<name>`, stored as an answer), or a group set
  (`$coder.groups.<name>`, stored with the coder's session, set once). A
  unit's own group is never needed: a coder gets only units of their
  groups. A group set added later gives coders a group at their next unit
  block; units they had before weren't filtered by it. That is accepted.
- **Per coder and unit** (within coders): **Random groups in a unit
  block**. Only the conditions and their weights: no URL parameter, no
  balance. Drawn by the server when it hands out the unit (no extra
  request), stored as an answer on that unit, read as `$var.<name>` inside
  the block.
- A condition fixed per unit and the same for every coder is unit data:
  researchers put it in their data before importing.

## 4. Team assignments

- Their own storage: the draft of the coder set. A deploy makes the coder
  set from it, as for other sets.
- **Import assignments**: its own action, a file with `id`, `email` and
  optionally `order`.
- **Assign by data**: through the set editor (§7): filter the units, then
  assign them to coders.

## 5. Unit versions

- **A version is the fields the deployed design uses**: every
  `$unit.<field>`, the columns of span questions, and the right-answer
  columns of check and practice questions. A change to any other column (a
  note) makes no new version.
- Today a version is every uploaded field.
- A design that starts using another column makes new versions of the
  units where it has a value, at that deploy.

## 6. Test units

**Gold becomes check** (check units, check questions), in the UI, the API
and the design format (through the format upgrade).


- **Not unit data.** A study's test units and their kinds are kept apart,
  as now (the test set).
- **The kind is recorded with the coding**: each served unit keeps the kind
  it had then (practice, check, overlap or none). Changing a unit's kind
  later leaves history as it was. Exports include it.
- **Right answers are a column, of any name.** A practice or check question
  names the column that holds its right answer.
- **Practice messages are a template**, like question texts and unit
  layouts: they can use any unit value (`{$unit.explanation}`).
- **A right answer must not reach the browser**: a deploy warning when a
  right-answer column is also shown to coders.
- The upgrade: designs that use `answer_<question>` and
  `feedback_<question>` get those as their column and template.

## 7. The set editor is the Units page

- **A filter on columns** (in Postgres), next to the existing set picker.
- **One dialog** behind **Distribute units over coders** (team),
  **Make groups** (crowd) and **Split into parts**:
  - **which units**: all, the selection, or the filter;
  - **order by**: optional columns;
  - **stratify by**: optional columns. For coders and groups, their values
    spread as evenly as possible; for parts, each part gets the same mix.
- Later: a preview that shows at once how the units will be divided.

## 8. The order of a coder's units

A set is ordered when its units have positions (all or none). The first
ordered set decides, in this priority: the part set, then group sets, then
the coder set. With none, the units' own order. (Today a part set's order
is never used.)

## 9. Stopping a unit, for whom

The stop item's `groups` scope becomes **for whom**: everyone / my group /
me. With **me**, the rule is the coder's own answer (two coders agreeing
means nothing for one), and the unit is skipped in all of that coder's
later unit blocks; no blocks setting. Within one block a branch does it.

## 10. Not in this plan

- A new study from another study's units and answers, and grouping
  studies: studies-and-projects.md.
- Making right answers by coding (double coding, then deciding):
  final-answers.md.
- Question options from unit data: separate. The options stay listed by
  the researcher, so a valid option missing from the data is still there.

## 11. Open questions

- Does the filter (§7) need more than equals / contains / a range of
  numbers?
- Stratify on more than one column: the combinations, or each column
  separately?

## 12. Order of work

1. The order rule (§8), on its own.
2. Uploading (§2) and sets made from data (§3), with the JSON cells.
3. Test units (§6): check instead of gold, the kind recorded with the
   coding, right-answer columns, practice templates, the upgrade.
4. Random groups in a unit block (§3.1).
5. Unit versions by used fields (§5).
6. Team assignments (§4) and the set editor (§7).
7. The stop item's scope (§9).
8. The CSV export: `sets.csv` and `unit_assigned` (§3).
