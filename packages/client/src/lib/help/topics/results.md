---
title: Results
section: Results
order: 1
summary: Answers and agreement so far, and the results zip - annotations, coders, units and variables as CSV files - and how to read and join them in R or Python.
---

On **Results › Download**, choose **CSV** (the default: plain files for R,
Python or SPSS) or **Excel (.xlsx)** (one workbook, a sheet per table), and
click **Download**: everything answered so far, as a zip. Download as often
as you like, also while coding runs. **Download settings** (folded) has the
label columns, reset answers, and the raw export.

The files name coders by their coder id and pseudo-ID. Where your coders
have a **name**, **email address**, **participant id** or **personal
details from the link** ([coder details](session-parameters.md#coder-details)), the download asks
for each whether it goes along, and **Download** waits for your choice:
_Include_ or _Leave out_, and for a participant id also _Hash_ (see
[coders.csv](#coderscsv)). Your browser remembers the choice per study.

| File                  | A row per                        | Holds                                                   |
| --------------------- | -------------------------------- | ------------------------------------------------------- |
| `annotations.csv`     | unit and coder                   | answers to annotation questions                         |
| `sessions.csv`        | coder session                    | who, how far, and answers to survey questions           |
| `coders.csv`          | coder                            | the study's coders: id, pseudo-ID, and what you chose   |
| `units.csv`           | unit version                     | the units as coders saw them, with their sets           |
| `variables.csv`       | design version, question, option | the codebook: values and labels                         |
| `designs/v<n>.json`   | design version                   | the whole design, with the AnnoTinder release it ran on |
| `devices.csv`         | device                           | kind, browser, operating system                         |
| `display_changes.csv` | display change                   | shortcut style, theme                                   |
| `timings.csv`         | answer                           | time per question                                       |
| `deleted_coders.csv`  | deleted session                  | to delete them from earlier downloads too (by `coder`)  |
| `reset_answers.csv`   | reset answer                     | only with **Include answers that were reset**           |
| `README.txt`          |                                  | what the columns mean                                   |

Files are UTF-8; times are UTC (`2026-10-27T14:05:00.000Z`). As Excel, each
table is a sheet of the same name in `results.xlsx`.

## Don't open the CSV files in a spreadsheet

CSV cells are written as coders typed them. A spreadsheet program (Excel,
LibreOffice, Google Sheets) runs a cell that starts with `=`, `+`, `-` or
`@` as a formula, so a coder's open answer such as `=HYPERLINK(...)` would
be run, not shown. The Download page says so next to the CSV choice, and
`README.txt` repeats it.

- **For R, Python, SPSS or Stata**: use the CSV files. These programs read
  the text as text; nothing is changed or escaped, so what you read is what
  the coder typed.
- **To look at the data in a spreadsheet**: download as **Excel (.xlsx)**.
  Its text cells are plain text, never run as formulas.

**Raw export** (under **Download settings**) saves the data as the server keeps
it, for scripts: a JSON-lines file per table and `manifest.json`. See the
[researcher API](researcher-api.md) for reading it in R or Python.

## Looking at the answers in the app

Before **Download**, four views of the answers so far (click **Refresh**
for the latest); Results opens on **Questions**:

- **Questions**: per question, how often each option was chosen; for
  numbers the range, median and mean.
- **Agreement**: per annotation question, over units two or more coders
  answered: Krippendorff's alpha (1 is full agreement, 0 what chance gives;
  from 0.8 commonly taken as reliable) and the share of pairs of coders
  who agree.
  Click a question to see, **Per coder**, each coder's agreement with the
  others, with their mean Cohen's kappa (the average of their kappa with
  each other coder, weighed by the units they share), lowest first: who to
  look at; or **Kappa per pair**, a matrix of up to ten coders (hover a cell
  for the units the pair shares). Several answers: a row per option. Spans: a row per label, each word labelled or not.
- **Units**: the units two or more coders answered, the ones they disagree
  on most first. Open one to see it as the first How the unit looks of its unit block shows it, with
  each coder's answers.
- **Coders**: every coder session, with progress, deletion requests,
  resetting and deleting (see [Coders and progress](coders-and-progress.md));
  then per coder their median seconds per unit (marked **fast** when far
  under the others), practice tries, and their mean kappa with the other
  coders over all questions, lowest first.

## annotations.csv

A row per unit a coder coded:

| Column                             | Meaning                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `unit_id`                          | your unit id                                                                    |
| `unit_version_id`                  | the version the coder saw (see `units.csv`)                                     |
| `unit_kind`                        | the unit's kind when the coder got it: `practice`, `check`, `overlap` or `none` |
| `session_id`, `coder`, `link`      | the session, coder id and link label                                            |
| `first_answer`, `last_change`      | first answer and last change for this unit                                      |
| `design_version`                   | the version first answered under                                                |
| `device_id`                        | the device (see `devices.csv`)                                                  |
| `unit_ms_client`, `unit_ms_server` | time on the unit, by the browser and by the server                              |
| `unit_assigned`                    | `true`: the coder would get this unit now (see below)                           |
| one column per question            | the answers (a [scale](scale.md): one per item, `trust.police`)                 |

### How answers are written

- **Values, not labels**: `2` or `pos`. With **Add label columns** (on by
  default) a `<question>.label` column has the label the coder saw.
- **Several answers**: joined with `; `.
- **Special answers** (don't know, not applicable): their code, or empty
  without one; a `<question>.special` column says which.
- **Spans**: `person: Angela Merkel`; parts of a gapped span joined with
  `…`.
- **Relations**: `criticizes: Merkel → Commission`.
- **Confirm**: `true`.
- **Empty**: skipped, or not in the coder's design version.
- **`<question>.json`** for spans, relations and several answers: the
  full answer, with span positions (`offset` from 0, `length`, `text`)
  and span ids. Read with `jsonlite::fromJSON` or `json.loads`.

See [Values and labels](design-values-and-labels.md).

## sessions.csv

A row per session (`session_id`; a coder who restarted on another device
has two):

| Column                                                    | Meaning                                                                                                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `session_id`, `coder`, `email`, `link`                    | who (`email` only for coders who [sign in](links.md#login), and if you chose to include email addresses)                                                           |
| `joined_by`                                               | how the coder came in: `invited` (a team's coder, added by you), `participant_id` (a crowd's, by a link with a participant id) or `public` (by a link without one) |
| `coder_blocked`                                           | `true`: you blocked the coder                                                                                                                                      |
| `researcher`                                              | `true`: a researcher of the study coded it on the study's link anyway ([What coders see](coder-experience.md)); leave it out if it doesn't belong in the results   |
| `started`, `last_active`                                  | start and last answer                                                                                                                                              |
| `ended`, `ended_at`                                       | `complete`, `screenout` ([End here](end-items.md)) or `quit` (the coder chose **Stop for good**)                                                                   |
| `first_completed`                                         | when the session was first completed: a coder who went back to their answers gave later answers after that                                                         |
| `deletion_requested`                                      | when they asked for deletion (see [Deleting a coder's data](coders-and-progress.md#deleting-a-coders-data))                                                        |
| `display`                                                 | keys and theme, e.g. `numbers; letters, dark`                                                                                                                      |
| `session.<name>`                                          | URL parameters and `source`                                                                                                                                        |
| `finished_<loop id>`                                      | units finished per unit block, e.g. `finished_loop_1` (see `variables.csv` for their labels)                                                                       |
| `overlap_finished`, `check_finished`, `practice_finished` | test units finished (see [Test units](special-units.md))                                                                                                           |
| one column per question                                   | answers to survey questions and [Random groups](random-condition.md)                                                                                               |
| `<name>.assigned`                                         | after the column of Random groups, how its condition was assigned: `link` (the link's URL parameter set it) or `drawn`                                             |

## coders.csv

A row per **coder** of the study (see
[The Coders page](coders-and-progress.md#the-coders-page)), also coders
who haven't started; join `sessions.csv` and `annotations.csv` on `coder`.

| Column                | Meaning                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `coder`               | the coder id (random, the same in every download)                                                                       |
| `joined_by`           | `invited`, `participant_id` or `public` (as in `sessions.csv`)                                                          |
| `coder_blocked`       | `true`: you blocked the coder                                                                                           |
| `pseudo_id`           | their pseudo-ID                                                                                                         |
| `detail.<name>`       | a [coder detail](session-parameters.md#coder-details) from their first link; personal ones if you chose to include them |
| `name`                | the name of a coder who signs in, if you chose to include it                                                            |
| `email`               | their email address, if you chose to include it                                                                         |
| `email_verified_at`   | with `email`: when the coder first signed in with it                                                                    |
| `participant_id`      | the participant id of their link, if you chose to include it                                                            |
| `participant_id_hash` | the SHA-256 of the participant id, if you chose to hash it                                                              |
| `created`             | when the coder was added, or first started                                                                              |

`participant_id_hash` is the SHA-256 of the participant id exactly as
stored (as the panel spelled it), in hexadecimal: hash the panel's ids the
same way to match them. In R:
`digest::digest(participant_id, algo = "sha256", serialize = FALSE)`; in
Python: `hashlib.sha256(participant_id.encode("utf-8")).hexdigest()`. It is
pseudonymised, not anonymous: an id that can be guessed can be found. Names
and email addresses have no hash: they are easy to guess, so a hash would
only look safe.

## units.csv

A row per **unit version** that was coded: `unit_version_id`, `unit_id`,
`hash`, `deployed` and every field. A unit replaced after coding (see
[Uploading units](uploading-units.md#replacing-units)) has a row per
version: join on `unit_version_id` to know which text an answer is about.
A version holds the fields the deployed design uses (what coders see, and
the right answers): a change to another column makes no new version.

The units' fields come only with the units' data: in the web page always,
through an API key only with **Read unit data** (`units:read`). Without
it, `units.csv` has only the id columns (`unit_version_id`, `unit_id`,
`hash`, `deployed`), so answers still join to their units.

After the fields come the deployed [set columns](sets.md) (`coder_set`,
`part_set`, `test_set`, group sets): per unit its sets there, with its
place in an ordered set, e.g. `{"pre": 1}`, `{"overlap": null}` (no
order), empty for none. A coder set names coders by coder id. Uploaded to
a study, these columns give the same sets.

`unit_assigned` in `annotations.csv` says whether the coder would get the
unit now, the way the study gives out units: the unit is still in the
study, it is in their coder set (when coders get their own units), and in
their group of each group set (or in no group of it). Test units go to
everyone. `false` means the sets changed, or the unit left the study,
after the coder coded it.

## devices.csv and display_changes.csv

`devices.csv`: `device_id`, `session_id`, `device_type` (phone, tablet,
desktop), `browser`, `os`, `first_used`. Coarse categories, not a
fingerprint.

`display_changes.csv`: per change, `session_id`, `at`, `keys` (`numbers`,
`letters`, `filter`) and `theme`. The display at an answer is the last row before
it.

## timings.csv

Per answer, in milliseconds:

| Column                                       | Meaning                                                    |
| -------------------------------------------- | ---------------------------------------------------------- |
| `unit_id`, `session_id`, `coder`, `variable` | which answer                                               |
| `first_ms`                                   | on screen until the first answer                           |
| `total_ms`                                   | on screen over all visits                                  |
| `hidden_ms`                                  | page hidden meanwhile (not in `total_ms`)                  |
| `edits`                                      | how often the answer changed                               |
| `practice_tries`                             | tries on a practice unit                                   |
| `server_ms`                                  | the server's own measure                                   |
| `exceeds_server`                             | `true` if the browser claims more time than the server saw |

Browsers can be tampered with, the server can't: `exceeds_server` flags
that.

## Column names

A question's name is its column, so a question can't be called like one of
the download's own columns (`coder`, `link`, `session_id`, `started`, …):
the design editor says so. Names are also unique without regard to capitals
(`Topic` and `topic` can't both be questions), since SPSS, Stata and
spreadsheets don't tell them apart. A question's extra columns are named
after it with a dot: `topic.label`, `topic.special`, `topic.comment`,
`topic.json`; a scale's items likewise (`media.emotional`,
`media.emotional.label`), so a scale item can't be called `label`,
`special`, `comment` or `json`. In R, read the files with
`check.names = FALSE` (or readr) to keep the dots as they are; in Stata and
SPSS the dots become underscores on import.

`README.txt` starts with `export_format: 2`: the version of these file and
column names.

## variables.csv

The codebook: per design version, question and option, the
`loop` and `loop_label` (the id of the unit blocks, e.g. `loop_1`, and
their label; empty for survey questions), `variable`, `type`, `question`, `value`, `label` and `special`
(a special answer's kind: `not_applicable`, `dont_know`; its value is its
code, empty if it has none).
`loop` matches the coders'
`finished_<loop id>` columns.

## Reading the files in R

```r
library(readr)
library(dplyr)

unzip("news_tone_2026-10-27.zip", exdir = "results")

annotations <- read_csv("results/annotations.csv", col_types = cols(unit_id = "c"))
coders      <- read_csv("results/sessions.csv")
units       <- read_csv("results/units.csv", col_types = cols(unit_id = "c"))

# Answers with the coder's background and the text they coded
d <- annotations |>
  left_join(select(coders, -coder, -link), by = "session_id") |>
  left_join(select(units, -unit_id), by = "unit_version_id")
```

Reading `unit_id` as text keeps ids such as `007` intact.

## Reading the files in Python

```python
import zipfile
import pandas as pd

with zipfile.ZipFile("news_tone_2026-10-27.zip") as z:
    z.extractall("results")

read = lambda name, **kw: pd.read_csv(f"results/{name}.csv", encoding="utf-8-sig", **kw)
annotations = read("annotations", dtype={"unit_id": str})
coders = read("coders")
units = read("units", dtype={"unit_id": str})

d = (annotations
     .merge(coders.drop(columns=["coder", "link"]), on="session_id", how="left")
     .merge(units.drop(columns=["unit_id"]), on="unit_version_id", how="left"))
```

## Joining the files

| To add                               | Join on                                              |
| ------------------------------------ | ---------------------------------------------------- |
| coder details and background answers | `session_id`                                         |
| the unit as the coder saw it         | `unit_version_id`                                    |
| the device                           | `device_id`                                          |
| response times                       | `unit_id`, `session_id`, `variable` in `timings.csv` |
| labels of a design version           | `design_version`, `variable` (and `value`)           |
| your own data                        | `unit_id`                                            |

## Reset answers and scripts

Answers that were reset no longer count: they are not in `annotations.csv`,
and the units are coded again (see
[Resetting answers](changing-a-live-design.md#resetting-answers)). They are
kept, though. **Include answers that were reset** (under **Download
settings**, off by default) adds `reset_answers.csv`, a row per reset
answer:

| Column                       | Meaning                                     |
| ---------------------------- | ------------------------------------------- |
| `unit_id`, `unit_version_id` | the unit, and the version the coder saw     |
| `session_id`, `coder`        | who answered                                |
| `variable`                   | the question                                |
| `value`                      | the answer, written as in `annotations.csv` |
| `value_label`                | its label (with **Add label columns**)      |
| `value_json`                 | the full answer as JSON                     |
| `design_version`             | the version it was answered under           |
| `answered`, `reset_at`       | when it was given, and when it was reset    |

The new answers to the same units are in `annotations.csv`. Use
`reset_answers.csv` to compare coding before and after a change of the
design, or to show what was set aside.

Scripts can get the same data, or only what is new: see
[Scripts and the researcher API](researcher-api.md).

## Backing up or moving a study

For a full copy (to restore or move servers), study admins use
**Settings** → **Export study**: units, design versions, links, coders and
answers in one file. **Create new study** → **From a file** makes a copy,
with or without coders and answers; it gets new links and session ids
(match by `coder`). Keep the file as safe as the study.
