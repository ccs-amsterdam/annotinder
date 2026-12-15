---
title: Referring to answers and unit data
section: Editor
order: 3
summary: Use a unit's data ($unit), earlier answers ($var), session values ($session) and the coder's groups ($coder) in texts, how the unit looks, conditions and redirect links.
---

A **reference** is replaced with a value while the coder works: a field of
the unit on screen, an earlier answer, or a value of the session.

| Write              | Gives                                      |
| ------------------ | ------------------------------------------ |
| `$unit.headline`   | the field `headline` of the unit on screen |
| `$var.topic.label` | the coder's answer to the question `topic` |
| `$session.coder`   | a value of the coder's session             |

```example
unit:
  headline: Storm hits the coast
answers:
  topic: politics | economy | -
  age: 34 | 15 | -
---
## $unit.headline

Topic you chose: $var.topic.label

Your age: $var.age.value

Topic answered: $var.topic.answered
```

Switch the answers above the example to see the text change (`-`: not
answered).

## Unit data: $unit

`$unit.<field>` gives a field of the current unit, as uploaded (a number
field is a number). It only works in [unit blocks](unit-loops.md). An
unknown field gets a warning (you may upload units later).

## Answers: $var

`$var.<question>.<property>`:

| Question                                                    | Properties                                              |
| ----------------------------------------------------------- | ------------------------------------------------------- |
| Categories (one answer), ordered, number, swipe, experiment | `.value`, `.label`                                      |
| Categories with multiple answers                            | `.values`, `.labels`                                    |
| Mark text (span)                                            | `.values`, `.labels`, `.texts`                          |
| Relation                                                    | `.values`, `.labels`                                    |
| Scale                                                       | `.values`, `.items.<item>.value`, `.items.<item>.label` |
| Confirm                                                     | only `.answered`                                        |

A question with [special answers](nominal-and-ordinal.md#special-answers)
also has `.special` (a scale item too: `.items.<item>.special`): the one
given, `"dont_know"` or `"not_applicable"`, else null. Its `.value` is the
special answer's code, or null without one; `.label` its label.

Every question has `.answered`: false if not answered or skipped by a
[condition](conditions.md). Using a property a question doesn't have is an
error that lists the ones it has.

### Values and labels

- `.value` / `.values`: what is stored (`human_interest`, `3`). Use them
  in conditions and redirect links.
- `.label` / `.labels`: what the coder saw (_Human interest_). Use them in
  texts coders read.

For a number, `.label` is its break-point label if any, else the number.
For spans, `.texts` gives the selected text.

### Unanswered and lists

Unanswered gives an empty value (`null` in a script) or an empty list,
shown as nothing. Lists are shown joined with commas; for another way use a
[script](scripts.md#lists): `{{ $var.topics.labels.join(" and ") }}`.

A [scale](scale.md) item: `$var.trust.items.media.value`.

## The session: $session

| Reference         | Gives                                                              |
| ----------------- | ------------------------------------------------------------------ |
| `$session.coder`  | the coder's id: random, the same as in the results' `coder` column |
| `$session.coder_name` | the name of a coder who signs in                               |
| `$session.participant_id` | the participant id the link carries, e.g. a panel's        |
| `$session.email`  | the address the session signed in with, if any                     |
| `$session.pseudo_id` | the coder's pseudo-ID                                           |
| `$session.source` | the link's `?source=`                                              |
| `$session.<name>` | a URL parameter of the design, e.g. a wave                         |

See [URL parameters](session-parameters.md).

## The coder's groups: $coder

In a crowd with [unit groups](coders-and-progress.md#unit-groups),
`$coder.groups.<group set>` is the coder's group in that group set, as
one answer: `$coder.groups.tone.value` is its name, and
`$coder.groups.tone.is("positive")` works in conditions. A coder gets
their groups at their first unit block; before it, the value is empty.

## Where references work

| Where                                  | `$unit`           | `$var` | `$session` | `{{ }}` |
| -------------------------------------- | ----------------- | ------ | ---------- | ------- |
| How the unit looks                     | yes               | yes    | yes        | yes     |
| Question and instruction texts         | in unit blocks    | yes    | yes        | yes     |
| Conditions (blocks, `::: if`)          | in unit blocks    | yes    | yes        | yes     |
| The condition of unit blocks           | no                | yes    | yes        | yes     |
| The message of End here                | in unit blocks    | yes    | yes        | yes     |
| The redirect link of End here          | no                | yes    | yes        | no      |

In redirect links values are URL-encoded. Inside `{{ }}` references are
JavaScript values (see [Scripts](scripts.md)).

## Which answers you can use

Only answers given by then:

- questions **before** this point (not the question itself, not those
  inside the condition);
- **survey questions**: everywhere after them, also in unit blocks;
- **annotation questions**: only in their unit blocks, for the same unit;
- in **How the unit looks**, the annotation questions only inside a `::: from`
  block (see [Showing parts conditionally](template-blocks.md)).

## Names are written out

References name things literally (`$var.topic.label`, never computed), so
the editor can check them when you save. A final full stop isn't part of
the name. To write a literal `$unit.headline`, type `\$unit.headline`.

## When a reference is wrong

| Message (shortened)                                                                | Fix                                         |
| ---------------------------------------------------------------------------------- | ------------------------------------------- |
| `'topc' is not a question`                                                         | a typo, or renamed or deleted               |
| `'topic' is asked after this point`                                                | move the question earlier                   |
| `'sentiment' is answered in these unit blocks; use it inside ::: from topics`   | use it in a `::: from` block                |
| `a question can't refer to itself`                                                 | refer to it from a later question           |
| `'tone' belongs to other unit blocks`                                           | answers stay in their unit blocks           |
| `$unit.text can only be used in unit blocks`                                    | there is no unit outside unit blocks        |
| `which has no .value; use .values, ...`                                            | use a property this question has            |
| `$var.topic needs a property`                                                      | add `.value`, `.label`, ...                 |
| `$var.topic.is(...) can only be used inside {{ }}`                                 | helpers work in scripts and conditions      |
| `$unit.headlne is not a unit field` (warning)                                      | a typo, or the units lack this column       |

In How the unit looks, type `$` for a list of what you can use here.
