---
title: Typed blocks and names
section: Unit questions
order: 5
summary: Show a larger piece of how the unit looks as markdown, plain text, HTML, an image, audio or video, and name it so questions can point at it.
---

A [suffix](layout-templates.md#suffixes-showing-a-value-as-something-else)
shows one value as markdown, an image, audio, video or HTML. A **typed block** does this
for a larger piece, with your own text and several values: the content is
put together first, then shown as one thing. A block can also get a
**name**, so questions can point at it.

```template
::: markdown
**$unit.speaker** said: $unit.quote
:::
```

## The types

| Block          | Shows its content as                               |
| -------------- | -------------------------------------------------- |
| `::: text`     | plain text, line breaks kept                       |
| `::: markdown` | markdown, also markdown inside the values          |
| `::: html`     | HTML in a safe frame (see [Showing HTML](html.md)) |
| `::: image`    | an image; the content is its URL                   |
| `::: audio`    | an audio player; the content is the file's URL     |
| `::: video`    | a video player; the content is the file's URL      |

`$unit.body::markdown` is short for a markdown block around `$unit.body`.

### Values are put in as they are

Inside a markdown block, markdown in the values is read too:

```example
unit:
  lead: The storm hit **three towns** on Tuesday.
  towns: |
    - Smallville
    - Riverdale
    - Hill Valley
---
$unit.lead

::: markdown
$unit.lead Most damage was in:

$unit.towns
:::
```

Careful: then every `*` or `_` in a tweet counts. For plain texts, values
outside a block are safer.

### Text blocks

Combine values into one plain text, e.g. to give it a name for
[Focus on](#focus-on):

```example
unit:
  headline: Storm hits the coast
  text: Heavy rain and wind caused flooding in several towns on Tuesday.
---
::: text article
$unit.headline

$unit.text
:::
```

### Image blocks

Build an image URL from parts:

```example
unit:
  file: a/a7/Camponotus_flavomarginatus_ant.jpg/320px-Camponotus_flavomarginatus_ant.jpg
---
::: image
https://upload.wikimedia.org/wikipedia/commons/thumb/$unit.file
:::
```

### Audio and video blocks

Like image blocks, they build the URL of a file from parts, and a name marks
the player, so a question can point at it:

```template
::: video interview
https://media.example.org/interviews/$unit.file_id.mp4
:::
```

See [Audio and video](layout-templates.md#audio-and-video) for which links
play.

### Rules

- **No suffixes inside** a typed block (_leave out ::markdown_).
- **No typed blocks inside typed blocks.** They can be inside `::: if`,
  `::: from` and `::: style`, and the other way round.
- **`::: style` only inside markdown.** In HTML, use `style="..."`.
- Fences go on their own lines; close with `:::`.

## Ids

Parts of How the unit looks get **ids** that questions can refer to:

| How the unit looks shows              | Id                             |
| ------------------------------------- | ------------------------------ |
| `$unit.headline` (also with a suffix) | `unit.headline`                |
| `$var.topic.label`                    | `var.topic`                    |
| a named block: `::: html scores`      | `scores`                       |
| a script `{{ ... }}`                  | none (put it in a named block) |

The name follows the type (`::: markdown intro`): letters, digits and
`_`, unique in How the unit looks. Values inside a block have no id of their own.

### Focus on

An annotation question's **Focus on (optional)** picks ids the question is about:
the unit scrolls there and highlights it; **Dim the rest of the unit**
fades the rest. If How the unit looks doesn't show an id, the editor says so.

### Fields span questions select in

A [span question](span.md) can only select in fields shown as **plain
text** (`$unit.text`, no suffix, not in a typed block), so selections match
your data exactly.
