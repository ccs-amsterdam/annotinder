---
title: A simple study where coders sign in
order: 1
---

## Upload the units {#upload}

<!-- page: Units, state: units, mark: upload-units -->

Units are what coders code: here, news headlines.

- On the **Units** page, click **Upload CSV** and choose the file.
- **Id column**: the column with the units' ids, or **Make random ids**.
- Every other column is data: a field of the units, with its type. Here **headline** and **body**, both text.

## Add a unit block {#loop}

<!-- page: Design, state: loop, select: loop, mark: tree -->

The **Questions** page holds what coders see, from top to bottom. A **Unit block** shows coders their units, one by one.

- Open the **Start** row's menu (**⋯**) → **Unit block**.
- What is inside it is asked for every unit.

## How the unit looks {#layout}

<!-- page: Design, state: loop, select: layout, mark: item-form -->

**How the unit looks** says what coders see of a unit.

- It is a short text with the unit's fields in it, as `$unit.headline`.
- **Insert** adds a field for you.
- Markdown works: `#` makes the headline a heading.

## Ask about each unit {#topic}

<!-- page: Design, state: topic, select: topic, mark: item-form -->

Add an annotation question inside the unit block: coders answer it for every unit.

- Give the question a name: its answers get this name in the data.
- Write the question and choose its type: here, one of four topics.

## The preview {#preview}

<!-- page: Design, state: topic, select: topic, mark: item-preview -->

The preview beside the form shows the question as coders see it, with a unit.

- Options get keys, so coders can answer with the keyboard.

## Who the coders are {#who-codes}

<!-- page: Settings, state: topic, mark: who-codes -->

You choose who the coders are when you make the study, and it stays that way. **Settings** shows it.

- **A team**: you add coders by email address, and they sign in with it. In the setup on the **Coders** page you can also let anyone with the link join.
- **A crowd**: anyone with the link takes part, such as a panel or a class.

This study's coders are a team. To make a crowd's study from it, copy it in the studies list.

## How units are assigned to coders {#distribution}

<!-- page: Coders, state: topic, mark: distribution -->

**How are units assigned to coders?**, in the setup at the top of the **Coders** page, says which units each coder gets. A team's coders get:

- **I assign them**: you give each coder their units.
- **Automatically divide units**: coders get units while they code, until each unit has enough coders (how many: in the same dialog).

A crowd chooses between **Everyone codes all units** and **Automatically divide units**. This study's researchers assign the units. You can change it while the study runs: deploying applies it.

## Assign units {#sets}

<!-- page: Coders, state: sets, mark: assign-units -->

On the **Coders** page, add the coders by email address. In the coders table, **+** gives a coder units and **−** takes uncoded units away. **Save** keeps the changes in the draft; deploying gives coders their units.

- **Distribute units over the selected coders** gives every unit its coders at once: which units, in what order, and stratified by a column.
- **Import assignments…** reads them from a CSV file, with `id` and `email`.
- The table at the top counts the units by their number of coders: unassigned, assigned and done.
- **Max coders per unit** (in the setup) above 1 lets you check how well coders agree.

## Sets from a column {#sets-from-column}

<!-- page: Units, state: coder-column, mark: create-set -->

Who codes which unit can also come with the units, as a column: here **coder**, with each unit's coder.

- On the **Units** page, choose **Create special set…** → **From a column**, into the coder set, and **Make the sets**.
- A value is an email address of a coder, or several in JSON: `["anna@uni.example", "bob@uni.example"]`.
- The column then leaves the units' data: it is the coder set.
- Or upload a `coder_set` column of JSON objects, such as `{"anna@uni.example": null}`: it is the coder set right away. More in [Sets](sets.md).

## Deploy {#deploy}

<!-- page: Deploy, state: sets, mark: deploy -->

Coders see the study once it is deployed.

- The **Deploy** page checks the study first and says what is missing.
- Changes you make later reach coders when you deploy again.

## The study's link {#links}

<!-- page: Coders, state: deployed, mark: study-link -->

The top of the **Coders** page has the study's link: send it to your coders. Once the study is live, the **Deploy** page shows it too.

## Coders sign in {#sign-in}

<!-- page: Coders, state: coded, mark: coders-table -->

These coders sign in with the account of their email address, so you always know who coded what. The first time, they see the study and its researchers, and press **Join**: you then see each other's name and email address. A coder without an address can join with a claim link (**Copy claim link…** in their menu).

- Their answers are theirs: you can follow each coder's progress.
- They can come back at any time to change answers.
- When you give them more units and deploy, their coding screen shows them at once.

## What coders see {#coding}

<!-- page: Coding, state: deployed -->

This is the study as Anna, one of the coders, sees it: a headline at a time.

## Results {#results}

<!-- page: Results, state: coded -->

The **Results** page shows how far coders are, and their answers.

- **Questions**: the answers per question.
- **Agreement**: how well coders agree on units they both coded.
- **Units** and **Coders**: the answers per unit, and each coder's progress.

## Download the data {#download}

<!-- page: Download, state: coded, mark: download -->

**Download** gives a zip with a file per table, as CSV or one Excel workbook:

- **annotations.csv**: a row per unit and coder, a column per question.
- **sessions.csv**: a row per coder session, with how it ended.
- **coders.csv**: the coders, also those who haven't started.
- **units.csv**: the units as coders saw them, with their sets, such as each unit's coders.
- **variables.csv**: each question's options and labels.
- **timings.csv** and **devices.csv**: how long coders took, and on what device.
- **README.txt**: what the columns mean.
