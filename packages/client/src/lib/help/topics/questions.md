---
title: Questions
section: Editor
order: 2
summary: What a question item is - its name, its text and instruction, where it goes in the design, and its answer type.
---

Add a question with the **+** in the tree (see
[The design editor](design-editor.md#adding-items)). It has a **name**, a
**question text**, an **answer type** and, as an annotation question (in
unit questions), optional **instructions**. A question outside unit
questions is a **survey question**: asked once per coder.

## The name

**Item Name** is the question's column in the results and how other parts
refer to it (`$var.topic`, see
[Referring to answers and unit data](references.md)).

- letters, digits and `_` only (`topic`, `q3_actor`); at most 128
  characters;
- unique in the design, including **End here** items.

Use short names that say what is measured: `tone`, not `question_4`.

### Renaming is a new question

Answers are stored under the name. Once coders answered, a new name is a
new question: old answers stay under the old name, coders are asked again,
and finished units count as unfinished. To change only the wording, edit
the question text. See
[Changing a design while coding runs](changing-a-live-design.md).

## The question text

**Question** is what coders read above the answers. It is a template:
markdown, earlier answers (`$var.role.label`), in unit questions the unit's data
(`$unit.headline`) and [snippets](snippets.md), and `{{ }}`
[scripts](scripts.md).

```example
unit:
  headline: Minister resigns
answers:
  role: student | journalist
---
You said you are a **$var.role.label**.
Is *$unit.headline* about politics?
```

A question can only use questions asked **before** it, and only
annotation questions can use `$unit`; the editor says when something is wrong.

A short one-paragraph question (up to about 150 characters) is shown as a
heading; longer texts are shown as written. Keep the first line short: the
coder's menu lists questions by it.

## Instructions

An annotation question can have an instruction (tick **Add
instruction**): how to
apply the question, for coders to look up while coding. It is your
codebook text for this question, as long as needed.

```text
Question:     What is the main topic of this article?
Instruction:  The topic the article spends most words on. Ignore topics
              mentioned in passing. With two equal topics, choose the
              first one mentioned.
```

Coders open it with the **?** button by the question or the **?** key. A
dot marks the button until it was opened once. **Also opens by itself**:
the first time a coder gets the question, or on
[practice units](special-units.md).

Survey questions have no instruction: write everything in the
question text.

## Comments

Tick **Coders can add a comment** to let coders add a note to their
answer: something odd in the unit, a doubt, a reminder. A speech-bubble
button by the question opens a text box. Written before answering, the
comment goes with the answer; added to an answer already given (after
going back), it is saved when the coder leaves the box, without moving on.
In span and relation questions coders comment on each span (when editing
it) or relation (in the list); these are saved with **Done**, as the spans
and relations are. The results download has a
`<question>.comment` column; span and relation comments are in the
`.json` column.

## Focus on

For an annotation question, **Focus on (optional)** picks the part of the unit
the question is about: the unit scrolls there and highlights it; **Dim the
rest of the unit** fades the rest. The list offers what How the unit looks
before the question shows (`unit.headline`, or a named block, see
[Typed blocks and names](typed-blocks.md#ids)).

## Where a question goes

| Where                                      | Asked                         | Results                                     |
| ------------------------------------------ | ----------------------------- | ------------------------------------------- |
| Outside unit questions (survey question)   | once per coder                | `sessions.csv`: a row per coder session     |
| In unit questions (annotation question)    | once per unit                 | `annotations.csv`: a row per unit and coder |
| In **Only for some coders**                | only when the condition holds | as above; empty when skipped                |

Texts, How the unit looks and conditions can only use earlier answers, and
the answers of unit questions can't be used in other unit questions.

## The answer type

A new question asks you to **choose an answer type**: categories, ordered
options, a number, a scale, swipe, confirm, and for annotation questions also mark text
and relations. Its settings appear below. See
[Choosing a question type](question-types.md).

Changing the type keeps the question text; between categories and ordered
options the options are kept too.
