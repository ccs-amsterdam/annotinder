---
title: The design editor
section: Editor
order: 1
summary: The blocks and items, the item form, the preview, errors and warnings, saving, undo, reverting, backups and co-editors.
---

**Questions** is the page where you write the design. From top to bottom:

- the **toolbar**: issue counts, **Visual** or **JSON**, undo and redo,
  **Revert**, **Export** (the design as a document, e.g. for an appendix),
  **Versions** and **Save** (deploying is on **Deploy**);
- a **banner** saying which version you edit (see
  [Preview, save and deploy](previewing-and-publishing.md));
- the **tree** on the left, the selected item's **form** on the right and,
  on wide screens, a **preview** in a third column.

## Above the tree

**Title shown to coders**: edit it in place. The study's own name stays
private.

## Blocks

The tree is **Start**, the **blocks** in order, and **End**.
Coders go through the blocks from top to bottom. There are two kinds:

- a **Coder block** asks survey questions and assigns coders to groups:
  **Survey question**, **Random groups** (see
  [Random groups](random-condition.md)), **If/else branch** and
  **End here**, each asked or drawn once per coder;
- a **Unit block** asks questions about each unit: **Annotation
  question**, **How the unit looks**, **If/else branch** and **End
  here**, for every unit it shows (see [Unit blocks](unit-loops.md)).

**If/else branch** holds items only some coders get, if a condition
holds (else its else items; see
[If/else branch, and conditions](conditions.md)). A whole block can
be only for some coders too: tick **Only for some coders** in the block's
form. [End here](end-items.md) always goes in **If/else branch**.

In the design format (JSON) the blocks are `coder_block`s and
`unit_loop`s; inside them are `question`s, `experiment`s (Random groups),
`branch`es (If/else branch), `end`s and `layout`s (How the unit
looks).

Click the **Start** row for the settings of the whole study:

- **Display**: light or dark, and on which questions coders may answer
  with keys.
- **URL parameters** (a crowd's study): values a link carries (see
  [URL parameters](session-parameters.md)).

Who the coders are is the study's, not the design's: you choose it when
you make the study (see [The study's link](links.md#a-team-or-a-crowd)).

## The tree

Each block is a card on the line from **Start** to **End**. A
study opens with every block folded to one line, its summary: _3 survey
questions · Random groups (2)_, or _Normal and practice units · 4
questions · 120 units_. Click the arrow before a block to open or fold
it; selecting an item opens its block. While the browser tab is open, the
editor keeps which blocks are open.

Inside a block, **If/else branch** lines up with the items around
it, its items one step in; its else items follow under an
**ELSE** row on its line (one step out from them), as far in as its
other items.

Each item shows an icon for its type (a question: its answer type). An **If/else
branch** shows a bold **IF**, then its label and/or its condition (_IF
age < 18_); without either it says **If/else branch**. Its form's
**Else** switch adds an **ELSE** part, under its items, for the coders the condition doesn't
hold for; its row's menu adds items to it.

At the bottom of the tree, **End** is what coders see after the whole study,
and where they go next (see [Ending a session](end-items.md)).

Marks after an item: an **amber dot** for unsaved changes, a **red icon**
for an issue (hover to read it).

## Adding

Open the menu of a row (its **⋯**, or right-click it): it lists what fits
there, to choose from right away. While you point at one, a line in the
tree shows where it goes.

- **Add inside**, in a row that holds items (a block, an **If/else
  branch**, its **ELSE** row; on **Start**, the blocks): after the
  items in it (in a branch, before its else part).
- **Add below**, next to any item but a block: below it. To put it above
  instead, use the ↑ button at the end of its line (**Insert above**).
- **New block below**, on a block, below a line: a coder block or a unit
  block, below it (or with ↑, above it).

A new unit block starts with **How the unit looks**; a new coder block is
empty.

  It offers only what fits there; while a place is pointed at, a line in
  the tree shows it.

New questions are `question_1`, ... and need an answer type; a new **End
here** starts as **Screened out**; a new **If/else branch** starts
without a condition: set one in its form.

## Moving and deleting

Each item has a menu: the **⋯** at the end of its row, or a right-click
on the row (with the keyboard: Shift+F10 or the menu key on the row):

- **Move**: the arrows up and down move it past the item before or after
  it, at its own level.
- **Delete…**: after asking once.

A right-click opens the menu where you clicked.

To move an item further, drag it by its handle (the dots at the start of its row) onto another
item's place; a line shows where it goes. Drop it on a block's row to put
it inside that block, at its end (also an empty one, or out of an **If/else
branch** at the end of the block), on the lower half of an
**If/else branch** row to put it at the end of its items (its upper
half: above it), or on an **ELSE** row for the end of its else
items; the row lights up. To put it at the top of a block, drop it on the
block's first item. An item moves within its block, or into another block of the
same kind. Blocks move as wholes, among the blocks (their handle is a
square of dots, in colour), and **If/else branch** with everything
in it.

To delete several items at once, select them: Ctrl-click (Cmd-click on a
Mac) adds one or takes it out, Shift-click a range, Space the focused
row; on a phone, press an item long, then tap the others. Selected rows
are marked (a bar on their left); blocks and **If/else branch**
take their contents along. The bar above the tree has **Delete…** for
all of them; **×**, **Esc**, a plain click on an item or on the tree's
empty space ends the selection.

Undo takes back a move or delete.

## The item form

Three views:

- **Form**: the settings, with **Help** buttons. Problems in red under
  their field, warnings in amber.
- **JSON**: the item as JSON. Applied as soon as it is valid; until then
  **Not applied:** says why. **Format** tidies it.
- **Preview**: the item as coders see it, with unsaved changes (on screens
  wider than 1500 pixels, always shown in a third column).

### The preview

For a unit block, How the unit looks or an annotation question, the
preview shows a unit: How the unit looks with itself, a question with the
last How the unit looks before it (none: without the unit), a unit block
with its first. Above it:

- **Unit** with arrows: step through units (try short, long and odd ones);
- **On screen**: which question coders are at (for a unit that changes,
  see [Showing parts conditionally](template-blocks.md));
- a picker per question How the unit looks uses, to try each answer.

To try the whole study, use **Preview** at the top right.

## Errors and warnings

The toolbar counts:

- **issues** (red): must be fixed before preview or deploy, e.g. a
  duplicate name, an empty block, a reference to a question that isn't
  asked yet, a unit field the design doesn't declare;
- **warnings** (amber): worth checking, block nothing.

Click a count for the list, and a line to open its item. A red mark on
an item's row in the tree shows where the problem is. You can save with
issues.

## Saving, undo and revert

- **Save** stores the draft (see
  [Preview, save and deploy](previewing-and-publishing.md#saving)).
- **Undo** / **Redo**: the last 100 changes.
- **Revert**: back to the last save, for one item (**Revert item**) or
  everything (**Revert all changes**).

Leaving the **Questions** page with unsaved changes asks to **Save changes**, **Discard
changes** or **Cancel**.

## Backups in your browser

Unsaved changes are copied to your browser's storage. After a crash, a
banner **You have unsaved changes on the Questions page** offers
**Continue editing** (then save) or **Discard**. One backup, in this browser only: a safety
net, not a replacement for saving.

## Working with co-editors

Everyone with access (see [Working together](working-together.md)) edits
the same draft; your unsaved changes are yours alone. The study's header
shows who else is active and on which page ("Anna · Questions"), and the
editor says when someone is also on the **Questions** page.

When someone saves while you have the design open, the editor shows it at
once. Without unsaved changes of yours it takes their version ("Updated
with Anna's changes"). With unsaved changes it keeps yours, says who saved
and when, and your save then stops and asks:

- **Save mine over theirs**: their saved changes are lost;
- **Discard mine, load theirs**.

Agree who edits when, and save often.

## The whole design as JSON

**JSON** in the toolbar shows the whole design as one document, with
completion and explanations on hover: for an overview, copying between
studies, or renaming many things at once. Parts: `public` (title),
`session` (URL parameters, display, the end) and `items`.
**Fold details** shows only the structure; **Format** tidies it.
