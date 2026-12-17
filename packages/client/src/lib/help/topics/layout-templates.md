---
title: How the unit looks
section: Unit blocks
order: 2
summary: How a unit is shown to coders - one markdown text in the unit blocks, with the unit's data filled in.
---

A **How the unit looks** item in unit blocks sets what coders see of
each unit, above the questions after it. New unit blocks start with
one; select it in the tree to edit it. (In the design format it is a
`layout` item, and its text a layout template.)

**The simple way**: a sketch with a **Title**, **Byline** and **Body**.
Click a place to choose a field, drag a field onto it, or click a field to
add it to the body. A field of type image, audio or video (see
[Uploading units](uploading-units.md#types)) goes in the body, as a picture
or a player.

**The template**: **Advanced** opens the template behind the sketch, for
anything more (styles, conditions, snippets). It is
[markdown](https://commonmark.org/help/) with **values** filled in per
unit:

```example
unit:
  headline: Storm hits the coast
  source: Daily Planet
  text: Heavy rain and wind caused flooding in several towns on Tuesday. Residents were evacuated as water levels kept rising.
---
# $unit.headline

*Published by $unit.source*

$unit.text
```

The examples in the help are live: edit the template and see the result.

## In the tree

How the unit looks is an item in the unit blocks, shown in the tree by
its **Label**, or as **How the unit looks** without one. An empty one says
_unit not shown_: the questions after it show without the unit. It shows
the unit for the questions after it, until the next How the unit looks.

- **Several**: add one from a row's menu (**New item**) → **How the unit looks** in the unit
  questions, e.g. only the headline for the first question, then the whole
  article.
- **None**: questions before the first How the unit looks, or in unit
  questions without one, are asked without the unit. This is on purpose,
  e.g. for a short question at the start of every unit (its text can
  still use `$unit.headline`), or for units that are only a series of
  questions.
- **In Only for some coders**: How the unit looks there applies only when
  its items are shown; otherwise what applied before. After it, either may
  apply. E.g. an experiment on how units look: a default first, then
  **Only for some coders** _if condition is B_ with its own How the unit
  looks, then the questions for both.
- **Snippets** belong to How the unit looks (see [Snippets](snippets.md)).
  Question texts, instructions and end messages in the unit blocks can
  use the snippets of all of them.

[Mark text](span.md) fields and a question's **Focus on** must be shown by
every How the unit looks that may apply to that question. A mark text
question without one before it is an error.

## Values

| Write              | Filled in                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `$unit.headline`   | the unit's field `headline`                                                               |
| `$unit.id`         | the unit's id                                                                             |
| `$unit.test_set`   | `practice`, `overlap` or `check` on [test units](special-units.md); empty on coding units |
| `$var.topic.label` | an earlier answer (see [Referring to answers and unit data](references.md))               |
| `{{ ... }}`        | a small script (see [Scripts](scripts.md))                                                |

Type `$` for a list of what you can use. Unknown fields get a warning.
Empty values show nothing; `\$unit.headline` shows the text itself.

```example
unit:
  headline: Storm hits the coast
  likes: 128
  shares: 17
---
## $unit.headline

This article was liked $unit.likes times and shared $unit.shares times,
{{ $unit.likes + $unit.shares }} reactions in total.
```

## Text is shown as text

A value is shown **exactly as in your data**: `**`, `#` or `<b>` in a
unit's text are shown as characters, not as markdown or HTML. Coders see
what is in your data, and odd characters can't break how the unit looks.

```example
unit:
  text: Breaking: #storm hits the *coast*, <b>evacuations</b> ordered
---
$unit.text
```

## Suffixes: showing a value as something else

| Suffix       | Shows the value as                                   |
| ------------ | ---------------------------------------------------- |
| `::text`     | plain text (the default)                             |
| `::markdown` | markdown                                             |
| `::image`    | an image from the URL in the value                   |
| `::audio`    | an audio player for the file at the URL in the value |
| `::video`    | a video player for the file at the URL in the value  |
| `::html`     | HTML, in a safe frame (see [Showing HTML](html.md))  |

```example
unit:
  body: |
    The storm hit **three towns**:

    - Smallville
    - Riverdale
  photo: https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camponotus_flavomarginatus_ant.jpg/320px-Camponotus_flavomarginatus_ant.jpg
---
$unit.body::markdown

$unit.photo::image
```

Use image URLs that stay available while the study runs. After a script,
the suffix goes after the braces: `{{ ... }}::markdown`.

### Audio and video

`::audio` and `::video` show a player with its own controls; a clip never
starts by itself, and dragging its controls doesn't swipe the card.

```template
$unit.headline

$unit.clip::audio
```

AnnoTinder doesn't store media: put the files on a web server or in
cloud storage, and put each file's URL in a unit field. Give that field
the type **audio URL** or **video URL** (it is suggested when the links end
in `.mp3`, `.mp4` and the like): the upload then checks every link, and the
sketch shows the field as a player.

- The link must point to the **file itself** (`.mp3`, `.m4a`, `.ogg`,
  `.wav`; `.mp4`, `.webm`). A YouTube or Vimeo page is no file: it won't play.
- The link must start with `https://`. Other links show a note instead of
  a player.
- Use a host that supports seeking (range requests), as most web servers
  and cloud storage do; otherwise coders can't skip ahead.

## Markdown in the template

Around the values: `# Heading`, `**bold**`, `*italic*`, lists, `> quotes`,
links (`[the source]($unit.url)`), tables, and `---` for a line. A value
alone on its line is a paragraph; inside a sentence it stays in the
sentence.

## Highlights

Under **Highlights**, add words to mark in every unit, each with a
colour, e.g. names of politicians or the words your codebook defines.
They help coders find what matters, without changing the text.

| Write                | Marks                                                       |
| -------------------- | ----------------------------------------------------------- |
| `climate energy`     | either word (spaces are _or_)                               |
| `climate AND energy` | both words, if both are in the unit (`AND` in capitals)     |
| `"climate change"`   | the words in this order                                     |
| `"climate policy"~5` | the words within 5 words of each other, in any order        |
| `climat*`            | words starting with _climat_ (`*` works anywhere in a word) |

Capitals and accents don't count. `AND` binds tighter than a space:
`EU AND nuclear energy` is _energy_, or _EU_ and _nuclear_ together. A
query searches all the unit fields How the unit looks shows as text; pick fields
under **In** to search (and mark) only those. Highlights show in plain
text and in text coders mark spans in (where a span is, its own colour
shows).

## Beyond values

- [Showing parts conditionally](template-blocks.md): `::: if` and
  `::: from`.
- [Colours and styles](colours-and-styles.md): `::: style`.
- [Snippets](snippets.md): reusable pieces.
- [Typed blocks and names](typed-blocks.md): larger pieces as markdown or
  HTML, named for questions.

The **Insert** menu above the template writes most of these for you.
Question texts use the same syntax.
