---
title: Uploading units
section: Units and distribution
order: 1
summary: Upload the material to code from a CSV file - ids, fields and their types, and replacing units.
---

**Units** are what coders code: articles, posts, survey answers, image
links. Upload them as a CSV file on **Units**. Each row is a
unit; the columns you choose become **fields**, shown in a design as
`$unit.headline`. Uploaded units are drafts until you deploy.

A study without units (a survey) needs none: its design has no unit
questions. Adding unit blocks to a study without units asks you to
upload them first.

## Preparing the file

- first row: column names;
- separated by commas, or by semicolons (what a spreadsheet writes in many
  countries);
- values with the separator, quotes or line breaks between double quotes
  (spreadsheets, R and Python do this); a quote inside such a value is
  written twice (`""`);
- saved as UTF-8.

**Semicolons.** A file is read as separated by semicolons when its first
line has semicolons and no comma; the upload then says _Read as separated
by semicolons (;)_ above the columns. Check that the columns are the ones
you expect. In such a file a cell that itself holds semicolons must be
between double quotes, such as a `list` of words (`"EU; NATO"`). Unquoted,
they are read
as separate cells, and the upload warns that rows have more cells than the
first line.

The upload also warns about a quote that is never closed (everything after
it was read as one cell) and about rows with more or fewer cells than the
first line (missing cells are empty, extra cells are left out). Fix the
file when you see either: the units are probably not what you meant.

One column holds a **unique id** per unit (an article number, a tweet id):
it identifies units in the results and on re-upload.

```text
id,headline,source,text
a001,Storm hits the coast,Daily Planet,"Heavy rain and wind caused flooding in several towns on Tuesday."
a002,Minister resigns,Morning Post,"The minister of finance stepped down after weeks of criticism."
```

> Upload only what coders may see plus what you need to recognize units.
> Coders only receive fields the design uses (see
> [What coders get](#what-coders-get)).

## Uploading step by step

1. **Upload CSV** → **Choose a CSV file** (or drop it).
2. Check **Each unit's id**: the column with the ids (AnnoTinder picks a
   column named `id`, `externalid` or `external_id`). Shown as `$unit.id`,
   and always text. No id column? Choose **Make random ids**: AnnoTinder
   adds an `id` column of random ids. We recommend your own ids: they link
   the coded units to your own data.
3. Under **Columns to upload**, give each column you want a field under
   **Upload as field**: a field the study has (the box completes it) or a
   new name. Or click **Use column names** (`Publication date` becomes
   `publication_date`). A column left empty isn't uploaded. Check each
   column's **Type**.
4. Check the preview and click **Upload … units**.

Field names: letters, digits and `_`, not starting with a digit, at most
64 characters.

### Types

| Type      | Values                | Example                       |
| --------- | --------------------- | ----------------------------- |
| `text`    | anything              | headlines, texts, image links |
| `number`  | numbers (`.` decimal) | `128`, `-3.5`                 |
| `boolean` | `true` or `false`     | whether a post was deleted    |
| `list`    | a list per unit       | `EU; NATO`, `["EU", "NATO"]`  |
| image URL | an `https://` link    | a photo to show               |
| audio URL | an `https://` link    | a clip to play                |
| video URL | an `https://` link    | a clip to play                |

The type is suggested from the values; change it in the **Type** dropdown,
or later on the **Units** page. Values that don't fit block the upload
(_3 values aren't numbers ('n/a', '3,5')_). A column is suggested as
`number` only if every value reads back as written: `007` and `1.50` stay
`text`. Dates stay `text`. A cell that starts with `[` or `{` is read as
JSON: a column of JSON lists is a `list`.

**image URL**, **audio URL** and **video URL** (`image`, `audio` and
`video` in the API) are text that must be a link to such a file, starting
with `https://`. The type is suggested for a column of links ending
in `.jpg`, `.png`, `.mp3`, `.mp4` and the like; choose it yourself for links
without such an ending. The sketch in **How the unit looks** shows these
fields as a picture or a player
([Audio and video](layout-templates.md#audio-and-video)). A field can
change between `text` and these types on the **Units** page, keeping its
values, if every value is such a link.

A `list` is for things that differ per unit, such as the topics or
people a question offers for this unit
([options from data](nominal-and-ordinal.md#options-from-data)). A cell
is words with `;` between them, or a JSON list: of words, or of options
with a label and optionally a value and colour
(`[{"label": "EU", "value": "eu", "color": "blue"}]`). JSON lists are
recognized by themselves; choose `list` for a column of words with `;`.

### Set columns

A column of JSON objects is a **set column**, not data: each cell gives
the unit's sets there, with its position in each or `null`
(`{"pre": 1}`, `{"overlap": null}`, `{"a": null, "b": 2}`; empty or `{}`:
in no set). Its type is **set column**, and its name one of the study's
set columns: `coder_set` (a team that assigns its units), `part_set`,
`test_set`, or a group set the study has (a crowd adds group sets on
**Coders** first). It replaces the sets of the uploaded units in that
column; other units keep theirs. A `units.csv` from the data download has
its set columns so, and uploads again with the same sets. See
[Sets](sets.md).

A column of other values named like a set (`coder_set`, `part_set`, …)
is data. After the upload **Units** offers **Make sets from …** for it,
which turns it into a set column (see
[Sets from a column](sets.md#sets-from-a-column)).

## Uploading more units later

All units share the study's fields. A column named like an existing field
keeps its type; new columns become new fields (empty for earlier units).

The fields are listed at the top of **Units**; **Details** shows how the
design uses each (_shown_, _sent, not shown_, _server only_, _not used_).
Unused fields can be removed; a field the design uses but no upload
brought can be declared there.

## Replacing units

Uploading ids that exist asks you to tick **Replace the … units that
already exist**: for fixing a typo. **Coded** units need a second tick,
**Also replace the … coded units**:

- after deploying, coders get the new content;
- earlier answers stay linked to the version their coder saw (both are in
  the [results](results.md));
- spans made on the old text may no longer fit.

Avoid this in a running study, and report it if you do.

## Looking at, deleting and removing units

Click a unit's id to see all its fields. Each unit has a menu (**⋯**, or
a right-click on the row): **Show**, **Reset answers…** and **Delete…**.
Tick units (Shift for a range; on a phone, press a row long, then tap
others) to reset or delete them all from the bar above the table.

A unit that was coded (a lock shows) or deployed is **removed** instead
(**Remove…**): from the next deploy coders no longer get it, and it no
longer counts for anyone's units or progress. Its answers stay, in the
results and the download (units.csv marks it `removed`). Removed units
are under **Removed** next to **All units**: **Restore** brings one back,
with its last content, from the next deploy. Its sets don't come back:
put it in them again. Uploading a unit with the same id restores it too,
with the uploaded content.

## What coders get

Only the fields the design uses (How the unit looks, texts, conditions). Metadata such
as dates or weights stays on the server.

Next: [coder, group and part sets](sets.md), [handing out units](unit-distribution.md),
[How the unit looks](layout-templates.md). Scripts can upload too: see
[Scripts and the researcher API](researcher-api.md).
