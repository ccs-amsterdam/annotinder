# Plan: units as data

Status: an idea to discuss, after team-and-crowd.md. Nothing decided.

## 1. The idea

Units are just data. Columns have no types to set: they are inferred when
uploaded. Sets (coder, part, group) are something you make from the data,
not something you declare while importing.

## 2. Importing

- **The id column**: a dropdown, with **Make random ids**.
- **A row per column in the file**: an existing unit field to fill (a text
  box that completes existing columns and fills in an exact match), or a new
  one. Empty: not uploaded.
- **Types are inferred.** The design's checks take over:
  - a column the design uses that doesn't exist: "create it";
  - a column with the wrong type for its use: a new warning.
- This is probably close to what exists; the main change is dropping the
  type choice.

## 3. Sets apart from the upload

- **A column can become a set** (a part set, a group set), when you ask for
  it: when making groups or parts, you pick a column.
- **The column stays.** The design refers to columns by name
  (`$unit.time == "post"`) and that must keep working when `time` is used as
  a part set. So a set is a view over its column: changing the set changes
  the column.
- **Unlinking a set** leaves the column as a normal column.
- The serialization already exports sets with the units.

## 4. Team assignments are the odd one out

- For a team, sets are an internal detail: researchers see units assigned to
  coders, not sets.
- **Importing assignments** is its own action: a file with columns like
  `id`, `email`, `order`.
- **Assigning by other columns**: "assign the units where `group` is
  `control` to these coders".
- Updating a column whenever assignments change could be expensive, so team
  assignments may not need a column at all.

## 5. A set editor

The same tool for teams and crowds:

- **Filter and sort units** (in Postgres), optionally stratify on a column.
- **Make a set from the selection and order**:
  - team: assign the selection to coders, or make it a part;
  - crowd: make a group or a part.
- For example: units with an `order` and a `group` column (control,
  experiment): sort on `order`, make a group for each value of `group`.

## 6. The order of units when a coder has several sets

Check what the code does. The wanted rule: the order comes from the first of
the coder's sets that has an order; only when several have one, a fixed
priority decides. A part set and a group set can each be the intended order,
so neither should always win.

## 7. Open questions

- Does a set keep its column always, or only when the design refers to it?
- How are team assignments stored and exported if not as a column?
- How does stratifying work in the set editor (a column, or an answer)?
- Is the inferred type ever wrong in a way that matters (ids that look like
  numbers, dates)?
