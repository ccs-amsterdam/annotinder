---
title: What is AnnoTinder?
section: Getting started
order: 1
summary: The main ideas - studies, designs, units, coders - and how they fit together.
---

AnnoTinder is a tool for **annotation and surveys**: coders look at units
(news articles, posts, images) and answer questions about them, or answer
questions on their own, as in a survey or experiment. Every coder gets the
same task on every device, everything they saw and answered is kept, and a
design can be shared so others can repeat the study.

New here? Follow [Your first study](first-study.md).

## The parts of a study

| Part        | What it is                                                                      | Where            |
| ----------- | ------------------------------------------------------------------------------- | ---------------- |
| **Design**  | The questions, how units are shown and handed out. Versions v1, v2, ...         | Questions        |
| **Units**   | The material to code: rows with an id and fields such as `headline` and `text`  | Units            |
| **Sets**    | Columns of the units that say which coder (or condition) gets which units       | Units            |
| **Links**   | The links coders open to start, made when you deploy                            | Links            |
| **Coders**  | How coders join and get units (in Settings), who they are, and how far they got | Coders, Settings |
| **Results** | All answers, as a zip of CSV files                                              | Results          |

## How a design is built

A design is a list of items:

- **Survey questions** asked once per coder (consent, background
  questions, instructions).
- **Unit questions**: annotation questions asked for every unit a coder
  gets. They also say how a unit is shown and which units a coder gets.
  See [Unit questions](unit-loops.md).

In unit questions and around them you add **questions** (see
[Question types](question-types.md)), **Only for some coders**: items
only some coders get, if a condition holds (see
[Only for some coders, and conditions](conditions.md)), and in it **End
here** (see [Ending a session](end-items.md)). Unit questions can have a
condition too. Above
the tree, **URL parameters** say what a link carries, and **Display** how
the screen looks. How coders join (signed in, or by a link) is the
study's: you choose it on **Coders**.

```text
Instructions          confirm
Unit questions        every coder gets 100 news articles
  ├ Topic             categories: politics, economy, sports, ...
  ├ Tone              ordered options: negative, neutral, positive
  └ Actors            mark text: the people mentioned
```

## From draft to coders

1. Create a study and upload your units.
2. Write the design. Saved versions are drafts: coders don't see them.
3. **Preview**: code the study yourself; nothing is stored.
4. **Deploy**: coders now get this version, and the links are made.
5. Send coders a link, follow progress, download the results.

You can keep improving the design after deploying; every answer remembers
the version it was given under. See
[Preview, save and deploy](previewing-and-publishing.md).

Most parts of the editor have a **?** button that opens help on that part.
