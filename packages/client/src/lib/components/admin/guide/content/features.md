---
title: Useful features
order: 3
---

## A question for some coders {#conditional}

<!-- page: Design, state: conditional, select: retired, mark: tree -->

**Only for some coders** holds questions asked only when its condition holds.

- In the age question's menu choose **New item** → **Below** → **Only for some coders**.
- Condition: `$var.age.value >= 65`.
- Put the questions for these coders inside it: here, whether they are retired.

## Screen coders out {#screening}

<!-- page: Design, state: screening, select: screening, mark: tree -->

With **End here** in **Only for some coders**, the session ends there for those coders.

- Here: coders under 18 get a message, and the session ends.
- **End here** can send them back to a panel, with how it ended in the link.

## Values from the link {#url-params}

<!-- page: Design, state: screening, select: session, mark: item-form -->

A panel adds values to the link, such as the participant's id: `?pid=123`.

- Add them as **URL parameters** on **Start**: here `pid`.
- Use them like answers, as `$var.pid.value`: here in the link of **End here** back to the panel.
- They are in the data, with each session.

## Random groups {#experiment}

<!-- page: Design, state: experiment, select: version, mark: item-form -->

**Random groups** put each coder in a group (a condition), drawn at random.

- Here: some coders see the headline only, others the headline and its body.
- The condition is in the data as an answer: `version`.
- In a unit block, **Random groups** draw a group for each unit instead: `$var.<name>` in that block. More in [Random groups](random-condition.md#in-a-unit-block).

## How the unit looks, per group {#condition-layout}

<!-- page: Design, state: condition-layout, select: by-version, mark: tree -->

**Only for some coders** in a unit block can hold its own **How the unit looks**.

- Here: coders in the `headline` group see the headline only. The others see the full unit (the otherwise part).
- The questions after it are the same for everyone.

## Comments {#comments}

<!-- page: Design, state: comments, select: topic, mark: item-preview -->

Coders can add a comment to their answer: tick **Coders can add a comment** on the question.

- Useful in a pilot, or for units that don't fit the options.
