---
title: Ending a session
section: Editor
order: 6
summary: End here ends a coder's session early or on purpose - screened out or complete - with a message and an optional link back to a panel.
---

A session normally ends after the whole design; what coders see then, and
where they go, is set at **At the end**, the button below the tree. An
**End here** item ends the session earlier, for coders who:

- don't consent or don't fit the study;
- fail an attention check;
- must be sent back to an online panel (see
  [Online panels and crowd coding](online-panels.md)).

Put it inside [Only for some coders](conditions.md), so only some coders
reach it, or in a block with a condition. In the design format it is an
`end` item.

```text
Coder block
  Consent                 categories: yes, no
  if consent is "no"
    └ End here: no_consent  screened out
  Age                     number
  if age < 18
    └ End here: too_young   screened out
Unit block                20 news articles
At the end                "Thank you!", back to the panel
```

## Adding End here

Click **+** where the session should end and choose **End here** (see
[Adding items](design-editor.md#adding)).

| Field                   | Does                                                                            |
| ----------------------- | ------------------------------------------------------------------------------- |
| **Item Name**           | e.g. `too_young`; stored with the session                                       |
| **Outcome**             | **Screened out (not eligible)** or **Complete**                                 |
| **Message (optional)**  | the last screen's text: markdown and references (`$var.group.label`)            |
| **Then send coders to** | nowhere, **This URL**, or a panel's return link set in the study's **Settings** |

## Screened out or complete

The outcome is in the `ended` column of `sessions.csv` (time in
`ended_at`). Coders who reach the end of the design normally have an
empty `ended`; to mark completes, e.g. for payment, end with **End
here** set to **Complete**.

| Outcome          | For                                      | Heading           |
| ---------------- | ---------------------------------------- | ----------------- |
| **Screened out** | no consent, not eligible, failed a check | _Thank you_       |
| **Complete**     | did what was asked                       | _Study Complete!_ |

## What the coder sees

The heading and your message (or a standard sentence). With a redirect, a
**Continue** button, and after three seconds they are sent on. In unit
questions the message can use the unit's data; [snippets](snippets.md) don't work
here. Afterwards the session is closed; earlier answers are kept. The
preview shows a redirect but doesn't follow it.

## Redirect links

A redirect starts with `https://` and can contain `$var` and `$session`
references, URL-encoded:

```text
https://panel.example/return?status=complete&id=$session.participant_id&group=$var.group.value
```

`$session.participant_id` is the panel's id from the link (see
[The study's link](links.md#coder-ids)); `$session.coder` is the coder's random id. Use `.value`, not `.label`. No `$unit` or
`{{ }}`.

## Typical uses

- **Consent refused**: _"Do you agree to take part?"_, then **Only for
  some coders** if _consent is "no"_ with a screened-out **End here**.
- **Not eligible**: screening questions first, then **Only for some
  coders** with a condition (**Any rule may hold**) around a screened-out
  **End here**.
- **Failed attention check**: _"Choose 'Somewhat disagree'"_, then **Only
  for some coders** if _check is not "somewhat_disagree"_. In unit
  questions, the unit's answers are saved first.
- **Back to the panel**: **At the end** sends coders to the completion
  link; **End here** in screening conditions to the screenout link.

> Panels have rules about screening out and attention checks (e.g.
> whether to pay). Check them first.

**End here** goes in **Only for some coders** (in either kind of block),
or in a block with a condition, and needs a unique name. One after a unit
block is reached once the coder finished it.
