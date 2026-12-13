---
title: The design editor
section: Editor
order: 1
summary: The item tree, the item form, the preview, errors and warnings, saving, undo, reverting, backups and co-editors.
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

- **Title shown to coders**: edit it in place. The study's own name stays
  private.
- **URL parameters**: values a link carries (see
  [URL parameters](session-parameters.md)).
- **Display**: light or dark, and on which questions coders may answer
  with keys.

## Items

The tree lists the **items**, in the order coders meet them:

- a **Survey question** or **Random groups** (see
  [Random groups](random-condition.md)), asked or drawn once per coder;
- **Only for some coders**: items only some coders get, if a condition
  holds (else its otherwise items; see
  [Only for some coders, and conditions](conditions.md));
- **Unit questions**: annotation questions asked for every unit (see
  [Unit questions](unit-loops.md)).

Unit questions can have a condition too, so only some coders get them.
[End here](end-items.md) goes in **Only for some coders**, not at the top
level.

In the design format (JSON) these are a `unit_loop`, a `branch`, an
`experiment`, an `end` and a `layout` (How the unit looks). The design's
top level is a list of blocks: `unit_loop`s and `coder_block`s, which hold
the survey questions, Random groups, Only for some coders and End here
around them.

The **Start** row says how coders join, as you chose it on **Coders** (see
[Links](links.md#how-coders-join)). Its **add item +** adds a **Survey
question**, **Random groups**, **Only for some coders** or **Questions
about units** **At the start** or **At the end**. A new **Only for some
coders** starts empty, without a condition: set one in its form.

## The tree

The items before, between and after unit questions are grouped in a
lightly tinted card; unit questions are a card of their own. **Only for
some coders** lines up with the items around it, its items one step in;
its otherwise items follow under an **Else** row, as far in as its other
items.

Each item shows an icon for its type (a question: its answer type). Unit
questions show their label and which units they hand out. **Only for some
coders** shows its label and/or its condition (_if age < 18_); without
either it says **Only for some coders**. Its **+** asks where: its items
(**If …**) or, while it has none, **Otherwise**; its **otherwise** part
shows under its items once it has items.

Below the tree, **At the end** is what coders see after the whole study,
and where they go next (see [Ending a session](end-items.md)).

Marks after an item: an **amber dot** for unsaved changes, a **red icon**
for an issue (hover to read it).

## Adding items

1. Hover over a row and click **+** at its right.
2. Where there is more than one place (e.g. below the last item of unit
   questions), choose **Where?**, by level: **In "News articles"**, **At
   the top level**, ... A line in the tree shows the place.
3. Choose the type: at the top level **Survey question**, **Random
   groups**, **Only for some coders** or **Questions about units**; in
   **Only for some coders** **Survey question**, **Random groups**, **Only
   for some coders** or **End here**; in unit questions **Annotation
   question**, **How the unit looks**, **Only for some coders** or **End
   here**.

The new item goes below the row (for unit questions or **Only for some
coders**: at the top inside it). New questions are `question_1`, ... and
need an answer type; a new **End here** starts as **Screened out**. Unit
questions can't be nested or put in **Only for some coders**.

## Moving and deleting

Each item has a menu: the **⋯** at the end of its row, or a right-click
on the row (with the keyboard: Shift+F10 or the menu key on the row):

- **Move up**, **Move down**: past the item before or after it, inside
  the same unit questions or **Only for some coders**.
- **Move…**: click the arrow on a row to move it below that row, or
  **Move to the top**. Arrows only show where the item may go. **Cancel**
  or **Esc** stops moving.
- **Delete…**: after asking once.

With a mouse, drag an item by its handle (the dots) onto another item's
place; a line shows where it goes.

For several items at once, tick them (the box appears on hover; Shift
ticks a range, Ctrl or Cmd one more; on a phone, press an item long,
then tap the others). Unit questions and **Only for some coders** take
their contents along. The bar above the tree has **Move…** and
**Delete…** for all of them; **Clear selection** or **Esc** clears it.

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

For unit questions, How the unit looks or an annotation question, the
preview shows a unit: How the unit looks with itself, a question with the
last How the unit looks before it (none: without the unit), unit questions
with their first. Above it:

- **Unit** with arrows: step through units (try short, long and odd ones);
- **On screen**: which question coders are at (for a unit that changes,
  see [Showing parts conditionally](template-blocks.md));
- a picker per question How the unit looks uses, to try each answer.

To try the whole study, use **Preview** at the top right.

## Errors and warnings

The toolbar counts:

- **issues** (red): must be fixed before preview or deploy, e.g. a
  duplicate name, empty unit questions, a reference to a question that isn't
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
banner **You have unsaved design changes** offers **Continue editing**
(then save) or **Discard**. One backup, in this browser only: a safety
net, not a replacement for saving.

## Working with co-editors

Everyone with access (see [Working together](working-together.md)) edits
the same draft; your unsaved changes are yours alone. The study's header
shows who else is active and on which page ("Anna · Design"), and the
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
