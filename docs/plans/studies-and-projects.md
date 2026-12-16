# Plan: studies and projects

Status: preliminary. To discuss after units-as-data.md. Nothing decided.

## 1. What researchers ask for

- **Studies that share units.** A common design: one dataset, and
  several studies that code it (a crowd study for all 1000 units, a team
  study that double-codes a sample of 100 to make right answers).
- **Grouping studies** to keep them organised, without sharing anything.
- **Answers that become unit data.** After double coding and deciding the
  disagreements (final-answers.md), the decided answer is a column that
  other studies can use, for example as the right answer of gold units.

## 2. Options

1. **Projects hold the units.** Every study is in one project, fixed. A
   project has the unit data; studies use it. A study made today gets its
   own project.
2. **Sub-studies.** A study can have sub-studies that use its units. Clear
   which study owns the units, but there is no real hierarchy in the common
   design (a dataset and several studies of equal standing).
3. **Datasets apart from studies.** A dataset is its own thing; a study
   refers to one dataset. Grouping studies is a separate, simple folder
   feature.

Leaning: option 3, or option 1 with "project" meaning a dataset plus its
studies. Grouping for organisation alone is a separate, light feature
(folders or tags) either way.

## 3. What belongs where

- **The dataset (shared):** the units and their data columns, including
  columns made from answers (decided answers, right answers).
- **The study (its own):** the design, the coders, the answers, the sets
  (parts, groups, the coder set and team assignments), test units and their
  kinds, the way units are divided, settings and deployments, and unit
  versions (which fields a study shows decides its versions:
  units-as-data.md §5).

units-as-data.md keeps everything study-specific out of the unit data, so
this split needs no change there.

## 4. Database

- Tables already refer to units by their own id (`units.id`), not by
  (study, unit). That makes moving units to a dataset mostly a change to
  `units`, `unit_field_names`, `unit_values` and `unit_draft`.
- Per study, not per unit: `units.in_draft` and `units.coded` are study
  facts today and would move to a study–unit table.
- Field declarations (`design_versions.units`) are per study already.

## 5. Open questions

- Is a dataset changed in one place only, or can a study upload to it?
  When a dataset changes, which studies see it, and when (each at its next
  deploy)?
- Do studies of one dataset share their unit draft, or does each study
  choose which units it uses (all, a sample, a filter)?
- Adding answers to a dataset: from which study, by whom, and does it need
  a deploy of the studies that use the new column?
- Permissions: who may change a dataset that others' studies use?
- Export: a study's export includes the units it used (their versions);
  does a dataset have its own export?
- Is "project" the dataset, the folder, or both?
