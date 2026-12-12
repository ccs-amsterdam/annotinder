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

- **Empty study**: type a name and click **Create Study**. Follow the
  steps below.
- **From an example**: a ready study to look around in.

The study opens on **Overview**. The other pages: **Units**, **Design**,
**Coders**, **Deploy**, **Links**, **Results** and **Settings**;
**Preview** is at the top right. Start with the units: unit questions in
the design need them.

## 2. Upload the units

1. **Units** → **Upload CSV** → **Choose a CSV file**.
2. Check that `id` has the type **unit id**, and click **Use column
   names** (`headline` and `text` become fields).
3. Click **Upload 3 units**.

More: [Uploading units](uploading-units.md).

## 3. Write the questions

Open **Design**. Left: the design as a tree of items. Right: the
form of what you select.

1. Click **add item +** on the **Start** row → **Questions about units**.
   Unit questions ask their questions for every unit. Give them a
   **Label**, e.g. _News articles_.
2. Hover over the last row inside them, click **+** → **In "News
   articles"** → **Annotation question**.
3. **Item Name**: `topic` (its column in the results). Choose the answer
   type **Categories**. **Question**: _What is this article mainly
   about?_ **Options**: _Politics_, _Disasters_, _Sports_.
4. Hover over `topic`, click **+** → **Annotation question**. Name
   it `tone`, choose **Ordered options**, ask _How positive is the
   article?_ with _Negative_, _Neutral_, _Positive_ (stored as 1, 2, 3).

Survey questions, asked once per coder, such as consent or background
questions, go before or after the unit questions (**add item +** →
**Survey question**).

More: [The design editor](design-editor.md), [Questions](questions.md),
[Choosing a question type](question-types.md).

## 4. Show the units

Select **How the unit looks** (the first item in the unit questions).
Click **Title** and choose `headline`, then **Body** and choose `text`:

```example
unit:
  headline: Storm hits the coast
  text: Heavy rain and wind caused flooding in several towns on Tuesday.
---
# $unit.headline

$unit.text
```

Select the unit questions themselves to see which units they code: by default all the
coder's units. More: [How the unit looks](layout-templates.md).

## 5. How coders join

A new study hasn't chosen how coders join yet, and deploying needs the
choice. Open **Coders**: the line **How coders join** says _"not chosen
yet"_. Click **Choose** and pick one:

- **By a link, without signing in**: one link for anyone. Without more
  settings, every coder codes all units. Optionally the link carries a
  participant id (for a panel), or takes at most a number of coders.
- **Sign in by email**: coders you know. You add them on **Coders** by
  email address. They all open one link and sign in with that address.

For this study, choose **By a link, without signing in** and click
**Save**: its link needs no settings. Which units each coder gets is set
on **Coders** too, under **Unit distribution**; here it stays **All
units**.
More:
[Links](links.md#how-coders-join),
[Giving each coder their own units](own-units.md).

## 6. Save and preview

1. Click **Save** above the tree. This is a draft (v1): coders don't see
   it. A red issue count in the toolbar says what to fix first.
2. Click **Preview** at the top right and code the study as a coder
   would. Nothing is stored.
3. Change what reads badly on **Design**, save, and preview again.

More: [Preview, save and deploy](previewing-and-publishing.md).

## 7. Deploy and share the link

1. Save the design, then on **Deploy** click **Deploy**.
2. Open **Links** and click **Copy link**.
3. Send the link to your coders.

> Test with **Preview**, not the link: opening the link makes you a coder,
> and your answers end up in the results.

More: [Links](links.md), [What coders see](coder-experience.md).

## 8. Follow progress and download results

- **Overview** shows coders started, answers per day and progress per
  unit questions; **Coders** has a row per coder and per session. See
  [Following progress](coders-and-progress.md).
- **Results › Download** → **Download**: CSV files (or one Excel workbook), with a row per unit and coder
  in `annotations.csv`. See [Downloading results](results.md).

## Next

Pilot the questions with two or three coders on the same units and sharpen
them where they disagree. See
[Designing an annotation task](design-annotation-tasks.md).
