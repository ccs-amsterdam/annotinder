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

| Part        | What it is                                                                     | Where            |
| ----------- | ------------------------------------------------------------------------------ | ---------------- |
| **Design**  | The questions, how units are shown and handed out. Versions v1, v2, ...        | Questions        |
| **Units**   | The material to code: rows with an id and fields such as `headline` and `text` | Units            |
| **Sets**    | Columns of the units that say which coder (or group) gets which units          | Units            |
| **Link**    | The link coders open to start, made when you deploy                            | Coders, Deploy   |
| **Coders**  | Who the coders are, how they get units, and how far they got                   | Coders, Settings |
| **Results** | All answers, as a zip of CSV files                                             | Results          |

## How a design is built

A design is a list of **blocks**, in the order coders meet them:

- **Coder blocks**: survey questions asked once per coder (consent,
  background questions, instructions), and **Random groups** that put
  each coder in a group.
- **Unit blocks**: annotation questions asked for every unit a coder
  gets. They also say how a unit is shown and which units it shows.
  See [Unit blocks](unit-loops.md).

In a block you add **questions** (see
[Question types](question-types.md)), **If/else branch**: items
only some coders get, if a condition holds (see
[If/else branch, and conditions](conditions.md)), and in it **End
here** (see [Ending a session](end-items.md)). A whole block can be only
for some coders too. The **Start** row opens **Display**, how the screen
looks, and for a crowd **URL parameters**, what a link carries. Who the coders are (a
team who sign in, or a crowd by the link) is the study's: you choose it
when you make the study.

```text
Coder block           1 survey question
  └ Instructions      confirm
Unit block            every coder gets 100 news articles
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
