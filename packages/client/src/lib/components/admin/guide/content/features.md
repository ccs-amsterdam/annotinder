---
title: Useful features
order: 3
---

## A question for some coders {#conditional}

<!-- page: Design, state: conditional, select: retired, mark: tree -->

A **branch** is asked only when its condition holds.

- Click **+** under the age question and choose **Branch**.
- Condition: `$var.age.value >= 65`.
- Put the questions for these coders inside it: here, whether they are retired.

## Screen coders out {#screening}

<!-- page: Design, state: screening, select: screening, mark: tree -->

With an **End** in a branch, the session ends there.

- Here: coders under 18 get a message, and the session ends.
- The End can send them back to a panel, with how it ended in the link.

## Values from the link {#url-params}

<!-- page: Design, state: screening, select: session, mark: item-form -->

A panel adds values to the link, such as the participant's id: `?pid=123`.

- Add them as **URL parameters** on **Start**: here `pid`.
- Use them as `$session.pid`: here in the End's link back to the panel.
- They are in the data, with each session.

## An experiment {#experiment}

<!-- page: Design, state: experiment, select: version, mark: item-form -->

An **Experiment** gives each coder a condition, drawn at random.

- Here: some coders see the headline only, others the headline and its body.
- The condition is in the data as an answer: `version`.

## A layout per condition {#condition-layout}

<!-- page: Design, state: condition-layout, select: by-version, mark: tree -->

A branch in the unit loop can hold its own layout.

- Here: coders in the `headline` condition get a layout with the headline only. The others get the full layout (the branch's else part).
- The questions after it are the same for everyone.

## Comments {#comments}

<!-- page: Design, state: comments, select: topic, mark: item-preview -->

Coders can add a comment to their answer: tick **Coders can add a comment** on the question.

- Useful in a pilot, or for units that don't fit the options.
