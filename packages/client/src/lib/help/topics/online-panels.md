---
title: Online panels and crowd coding
section: Coders
order: 2
summary: Run a study with coders from Prolific, MTurk or another panel - ids in the link, screenouts, completion links and sample sizes.
---

Panels (Prolific, MTurk, CloudResearch) send participants to your link and
expect them back when done.

## The flow

1. The panel sends a participant to your link with its id for them (on
   Prolific `PROLIFIC_PID`).
2. AnnoTinder stores it as the coder's **participant id**
   (`$session.participant_id`), plus other values from the link if you
   like. The coder gets a random coder id of their own (`$session.coder`).
3. The coder answers and codes.
4. **End here** sends them to the panel's return link, with the
   participant id in it.
5. You match the panel's records to the results by participant id: choose
   to include it (or its hash) when you download.

## The link for the panel

1. Make the study with **A crowd** as who the coders are. On **Coders**,
   under **How do coders take part?**, choose **Individual links with a
   participant id**, and type the panel's name for it under **URL
   parameter** (`PROLIFIC_PID`); optionally a **Pattern** such as
   `[0-9a-f]{24}`. Click **Save**. In **Settings** › **Access**, choose the **Contact
   person** that participants who need you see.
2. Deploy. The link at the top of **Coders** ends in
   `PROLIFIC_PID=<participant id>`.
3. Replace `<participant id>` with the panel's placeholder (Prolific:
   `{{%PROLIFIC_PID%}}`) and give that link to the panel.
4. Optionally set **At most … coders** (in **Settings**) a bit above
   the number of places. It applies when you save it.

The participant id shows on **Coders** and finds a returning participant;
the results name the coder by their random `coder` id, and add the
participant id (as it is, or as its hash) only if you choose so when you
download (see [Coder ids](links.md#coder-ids)). One participant can start
at most 5 sessions in a study, so they can't fill your study by starting
over and over.

## Values from the link

For more values (a study id, a session id), add
[URL parameters](session-parameters.md): a name (`study`) and **In the URL
as** (`STUDY_ID`). Use them as `$var.study.value` in texts, conditions and
return links. A link missing a required value doesn't start and says
which, so a broken link shows in your first test.

```text
<your link>&PROLIFIC_PID={{%PROLIFIC_PID%}}&STUDY_ID={{%STUDY_ID%}}&SESSION_ID={{%SESSION_ID%}}
```

> If the link already contains a `?`, add parameters with `&`.

## Sending coders back

Use [End here](end-items.md), one per return link:

```text
Consent                   categories: yes, no
if consent is "no"
  └ End here: no_consent  screened out → panel's "no consent" link
Age                       number
if age < 18
  └ End here: too_young   screened out → panel's screenout link
Unit block                10 news articles
At the end                complete → panel's completion link
```

In each **End here** (and the tree's **End**), **Then send coders to** → _A panel's return link_, with a
name (e.g. `panel_complete`). Put the actual links in the study's
**Settings** › **Coder sessions** under **Panel return links**: they apply at once, without
deploying, and each run fills in its own. (A fixed link can go in the end
item: _This URL_.) References are URL-encoded:

```text
https://panel.example/complete?id=$session.participant_id&study=$session.study
https://app.prolific.com/submissions/complete?cc=C1A2B3C4
```

> Give **End** the completion link, or finishing coders see
> AnnoTinder's own closing screen and aren't sent back.

The outcome is in the `ended` column of `sessions.csv`, to check against the
panel.

## A page for the recruiter

Whoever recruits for you (the panel company, a research assistant) can
follow the study on a **recruiter page**, without an account. The page is
there for a crowd's study, and counts the coders who came by the
link. At the top of **Coders**, **Recruiter page**, then **Make a
recruiter page**, and send them its
address. It shows
the study's public title, the link with its URL parameters, where
participants are sent at the end (so they can check their return links),
and how many started, completed, were screened out or stopped, per day
too. No answers and nothing about who the participants are.

Anyone with the address can open the page. **New address** gives it
another one (the old one stops working); **Turn off** ends it.

## Screening and attention checks

- **Screening**: screening questions first, each followed by **Only for
  some coders** with a condition and a screened-out **End here**.
  Pre-screen on the panel where you can.
- **Attention checks**: a question with one right answer and **Only for
  some coders** with a condition on other answers.

> Follow the panel's rules on screening out and rejecting (e.g. whether
> screened-out participants are paid).

## Experimental conditions

Add [Random groups](random-condition.md) and show different material
with [conditions](conditions.md) on **If/else branch** or unit
questions, or
`::: if`. See
[Experimental conditions](experimental-conditions.md).

## How many coders?

For crowd coding, set **How are units divided?** on **Coders** to
**Automatically divide units** (see
[Units that still need coders](shared-queues.md)), and set **Units per
coder**, **at most**:

```text
coders ≈ units × coders per unit ÷ units per coder
```

600 units × 3 ÷ 20 = 90 coders, plus a few for those who stop. When every
unit is full, later coders skip the unit blocks (and with **End here**
set to **Complete** after them, go straight back): stop recruiting when
the **Coders** page shows the units have their coders (see
[Units that still need coders](shared-queues.md#progress)).

For an experiment where everyone judges the same few messages, keep
**Everyone codes all units**; consider **Random** order.

## Before you launch

1. **Preview** the design, also on a phone.
2. Deploy and open the panel link yourself with made-up values
   (`PROLIFIC_PID=test1&STUDY_ID=s1`); check you land on the panel's page.
3. Check **Coders** shows the participant id. Test sessions are real
   coders (they take queue units too): give them recognisable ids and leave
   them out.
4. Run a small pilot batch first.
