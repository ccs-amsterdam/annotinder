---
title: A simple coding study
order: 1
---

## Upload the units {#upload}

<!-- page: Units, state: units, mark: upload-units -->

Units are what coders code: here, news headlines.

- On the **Units** page, click **Upload CSV**.
- Each column becomes a field of the units: here **headline** and **body**.
- A column with ids is useful, but not needed: AnnoTinder can create them.

## Ask the coder a question {#age}

<!-- page: Design, state: age, select: age, mark: tree -->

The **Design** page holds what coders see, from top to bottom.

- Click **+** under **Start** and choose **Question**.
- A question at the top level is asked once per coder: here, their age.

## The question form {#question-form}

<!-- page: Design, state: age, select: age, mark: item-form -->

Selecting an item opens its form.

- Give the question a name: its answers get this name in the data.
- Write the question and choose its type: here, a number.
- The preview beside it shows the question as coders see it.

## Add a unit loop {#loop}

<!-- page: Design, state: loop, select: loop, mark: tree -->

A unit loop shows coders their units, one by one.

- Click **+** under the age question and choose **Unit loop**.
- What is inside the loop is asked for every unit.

## The unit layout {#layout}

<!-- page: Design, state: loop, select: layout, mark: item-form -->

The layout says how a unit looks.

- It is a short text with the unit's fields in it, as `$unit.headline`.
- **Insert** adds a field for you.
- Markdown works: `#` makes the headline a heading.

## Ask about each unit {#topic}

<!-- page: Design, state: topic, select: topic, mark: item-preview -->

Add a question inside the loop: coders answer it for every unit.

- Here: what the headline is about, with four options.
- Options get keys, so coders can answer with the keyboard.

## Who codes {#who-codes}

<!-- page: Coders, state: topic, mark: who-codes -->

On the **Coders** page, choose who codes.

- **Expert coders**: coders you know, who sign in with their email address. They can come back to their units.
- **Crowd**: one link for anyone, such as a panel or an experiment.

This study has expert coders.

## Unit distribution {#distribution}

<!-- page: Coders, state: expert, mark: distribution -->

The unit distribution says which units each coder gets.

- **All units**: every coder codes everything.
- **Divided from a shared queue**: coders take units from one queue, until each unit has enough coders.
- **A set per coder**: each coder gets their own set.

This study gives each coder a set.

## A set per coder {#sets}

<!-- page: Coders, state: sets, mark: set-per-coder -->

Fill in the coders' email addresses, one per line, and how many coders code each unit.

- Here: three coders, and two units that all of them code.
- Units coded by more than one coder let you check how well coders agree.

## Deploy {#deploy}

<!-- page: Deploy, state: sets, mark: deploy -->

Coders see the study once it is deployed.

- The **Deploy** page checks the study first and says what is missing.
- Changes you make later reach coders when you deploy again.

## The study's link {#links}

<!-- page: Links, state: deployed, mark: links -->

The **Links** page has the study's link.

- Send it to your coders.
- They sign in with their email address and get their own units.

## What coders see {#coding}

<!-- page: Coding, state: deployed -->

This is the study as Anna, one of the coders, sees it.

- First the age question, then a headline at a time.
- Coders can stop and come back later.

## Results {#results}

<!-- page: Results, state: coded -->

The **Results** page shows how far coders are, and their answers.

- **Questions**: the answers per question.
- **Agreement**: how well coders agree on units they both coded.

## Download the data {#download}

<!-- page: Download, state: coded, mark: download -->

**Download** gives a zip with a file per table, as CSV or one Excel workbook:

- **annotations.csv**: a row per unit and coder, a column per question.
- **sessions.csv**: a row per coder session, with the answers outside unit loops (here, age).
- **coders.csv**: the coders, also those who haven't started.
- **units.csv**: the units as coders saw them.
- **variables.csv**: each question's options and labels.
- **timings.csv** and **devices.csv**: how long coders took, and on what device.
- **README.txt**: what the columns mean.
