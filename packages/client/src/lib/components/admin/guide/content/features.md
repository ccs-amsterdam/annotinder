---
title: Useful features
order: 2
---

## Screen coders out {#screening}

<!-- page: Design, state: screening, select: screening, mark: tree -->

Here the study first asks coders their age. A branch is asked only when its condition holds; with an **End** in it, the session ends there.

- Click **+** under the age question and choose **Branch**.
- Condition: `$var.age.value < 18`.
- Inside it, add an **End** with a message for the coder.

## What coders see {#screening-coding}

<!-- page: Coding, state: screening -->

A coder who answers an age under 18 gets the message, and the session ends. Older coders go on to the headlines.
