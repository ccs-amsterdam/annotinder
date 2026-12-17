---
title: Your first study
section: Getting started
order: 2
summary: Step by step from an empty study to coders at work - units, questions, coders, preview, deploy, link, results.
---

A small study in about fifteen minutes: coders read news articles and say
what each is about and how positive it is. Each step links to more detail,
but you don't need it to get through.

To follow along, save this as `articles.csv`:

```text
id,headline,text
a001,Storm hits the coast,"Heavy rain and wind caused flooding in several towns on Tuesday."
a002,Minister resigns,"The minister of finance stepped down after weeks of criticism."
a003,Local team wins cup,"Thousands celebrated in the city centre after the final."
```

## 1. Create a study

On the **Studies** page, click **Create new study** and choose:

- **Empty study**: type a name, choose who the coders are (step 5 says
  more), and click **Create study**. Follow the steps
  below.
- **From an example**: a ready study to look around in.

The study opens on **Overview**. The other pages: **Units**, **Questions**,
**Coders**, **Deploy**, **Results** and **Settings**;
**Preview** is at the top right. Start with the units: the unit blocks
of the design show them.

## 2. Upload the units

1. **Units** → **Upload CSV** → **Choose a CSV file**.
2. Check that `id` has the type **unit id**, and click **Use column
   names** (`headline` and `text` become fields).
3. Click **Upload 3 units**.

More: [Uploading units](uploading-units.md).

## 3. Write the questions

Open **Questions**. Left: the design as a tree of blocks. Right: the
form of what you select.

1. Click **Create block** (on the **Start** row) → **Unit block**. A
   unit block asks its questions for every unit. Select it and give it a **Label**, e.g.
   _News articles_.
2. Open the block's menu (**⋯** at the end of its row, or right-click
   it): **New item** → **Inside** → **Annotation question**.
3. **Item Name**: `topic` (its column in the results). Choose the answer
   type **Categories**. **Question**: _What is this article mainly
   about?_ **Options**: _Politics_, _Disasters_, _Sports_.
4. In the menu of `topic`: **New item** → **Below** → **Annotation
   question**. Name it `tone`, choose **Ordered options**, ask _How positive is the
   article?_ with _Negative_, _Neutral_, _Positive_ (stored as 1, 2, 3).

Survey questions, asked once per coder, such as consent or background
questions, go in a coder block before or after the unit block (**Create
block** → **Coder block**, then in its menu **New item** → **Inside** →
**Survey question**).

More: [The design editor](design-editor.md), [Questions](questions.md),
[Choosing a question type](question-types.md).

## 4. Show the units

Select **How the unit looks** (the first item in the unit block).
Click **Title** and choose `headline`, then **Body** and choose `text`:

```example
unit:
  headline: Storm hits the coast
  text: Heavy rain and wind caused flooding in several towns on Tuesday.
---
# $unit.headline

$unit.text
```

Select the unit block itself to see which units it shows: by default all
the coder's units, of every kind there is. More: [How the unit looks](layout-templates.md).

## 5. Who the coders are

You chose who the coders are when you made the study, and it stays (to
change it, copy the study in the studies list):

- **A crowd**: one link for anyone. At first every coder codes all
  units. Optionally individual links with a participant id (for a
  panel), on **Coders**; in **Settings** at most a number of coders.
- **A team**: coders you know. You add them on **Coders** by email
  address. They open the link, or their **Code** page, and sign in with
  that address.

For this study, choose **A crowd**: its link needs no settings. Which
units each coder gets is on **Coders**, under **How are units divided?**;
here it is **Everyone codes all units**.
More:
[The study's link](links.md#a-team-or-a-crowd),
[Giving each coder their own units](own-units.md).

## 6. Save and preview

1. Click **Save** above the tree. This is a draft (v1): coders don't see
   it. A red issue count in the toolbar says what to fix first.
2. Click **Preview** at the top right and code the study as a coder
   would. Nothing is stored.
3. Change what reads badly on **Questions**, save, and preview again.

More: [Preview, save and deploy](previewing-and-publishing.md).

## 7. Deploy and share the link

1. Save the design, then on **Deploy** click **Deploy**.
2. Click **Copy link** under "The study is live" (or at the top of
   **Coders**).
3. Send the link to your coders.

> Test with **Preview**, not the link: opening the link makes you a coder,
> and your answers end up in the results.

More: [The study's link](links.md), [What coders see](coder-experience.md).

## 8. Follow progress and download results

- **Overview** shows coders started, answers per day and progress per
  unit block; **Coders** has a row per coder. See
  [Following progress](coders-and-progress.md).
- **Results › Download** → **Download**: CSV files (or one Excel workbook), with a row per unit and coder
  in `annotations.csv`. See [Downloading results](results.md).

## Next

Pilot the questions with two or three coders on the same units and sharpen
them where they disagree. See
[Designing an annotation task](design-annotation-tasks.md).
