# Plan: a study in three steps

Status: agreed, not built. Builds on
[easier-to-use.md](easier-to-use.md) and
[joining-and-distribution.md](joining-and-distribution.md).

## 1. The principle

AnnoTinder is a flexible annotation tool: a simple annotation of some
units, or a complex experiment. **Complexity is opt in.** The engine stays
general (each coder has their own way of getting units, the questions can
do many things); what a researcher sees follows what their study uses, and
grows only when they ask for more.

A study is made in three steps: **Units**, **Questions**, **Coders**.

## 2. Pages and words

- The navigation: **Overview · Units · Questions · Coders**, then Deploy,
  Links, Results, Settings.
- "Design" is called **Questions** in the interface. The code, the API and
  the design format keep "design".

## 3. A new study, and its settings

**Creating a study** asks, in one dialog with a sentence per choice:

1. Its name.
2. How coders join (sign in, or by a link).
3. How coders get units (one way: All units, A set per coder, Units that
   still need coders).

Each choice says "You can change this later in Settings", or what can't
change once coders are in.

**Settings** holds what the study can do: how coders join, how they get
units, and what is there already (reopen time, panel return links,
export, delete). The **Coders** page shows them in one line, e.g.
"Coders sign in · All units · Change in Settings", and lists the coders.

## 4. How coders get units: one way, or Mixed

- **One way.** Every coder gets units the same way. Before any coder is
  in, the way can change freely. That each coder has their own way stays
  hidden: there is no per-coder column or action.
- **Once coders are in**, the only change is to **Mixed**: coders who are
  in keep their way, and the researcher chooses a way for new coders:
  - coders who sign in and are added by email: the way is chosen when
    adding them (and per coder in the Coders table);
  - sign-up links and links without sign-in: one link per way. A coder
    gets the way of the link they joined by.
- **In Mixed** the Coders table shows the **Units** column, and a coder's
  menu has **Change how they get units**.
- **Back to one way** is offered when every coder who can still continue
  has that way.
- This replaces the Keep / Move / Block question for the distribution.
  Blocking stays a coder action. Changing how coders join keeps its
  question (Keep or Block), since a study has one way of joining.

## 5. The Questions editor: blocks

### 5.1 Two kinds of block

The tree is **Start**, the blocks in order, and **At the end**. A block is:

- a **Coder block**: "Ask survey questions and assign coders to groups".
  Survey questions about the coder, and Random groups.
- a **Unit block**: "Ask questions about each unit". Questions asked about
  each unit, with how the unit looks. (In the editor's words this is what
  was called "Unit questions".)

Questions and groups for coders share one kind of block: groups are often
balanced on earlier answers, and "Only for some coders" mixes both, so
one block keeps their order in one place.

### 5.2 Adding

- Between blocks: **Add a block**, with the two kinds. A block can have
  its own condition ("Only for some coders", on the whole block).
- Inside a block, **Add** offers only what fits:
  - in a coder block: Survey question, Random groups, Only for some
    coders, End here;
  - in a unit block: Annotation question, How the unit looks, Only for
    some coders, End here.

### 5.3 Moving

- Blocks move as wholes.
- An item moves within its block, or into another block of the same kind.
- "Only for some coders" moves with everything in it.
- Dragging, and **Move up**, **Move down** and **Move…** in the row menu.
- The selection stays, for **Delete** (and later Copy). There is no bulk
  move (until someone asks for it).

### 5.4 Folding

- A block folds to one line, e.g. "3 survey questions · Random groups (2)"
  or "Normal and overlap units · Part 1 · 4 questions".
- A study opens with every block folded. While the browser tab is open,
  the editor keeps which blocks are open (session storage).

### 5.5 The units of a unit block

- A unit block can be added before there are units. It then says
  "No units yet", with a link to the Units page. The deploy checks that it
  has units.
- With units, it lists the kinds there are: normal units, units everyone
  codes, practice, gold. Each has a checkbox, all ticked by default.
- A ticked kind of test unit has **where they go**: before, after, or
  spread. Defaults: practice before; units everyone codes and gold
  spread.
- **Part**: one part set, or none. Off when the units have no parts.
- The practice and gold checks are under their kind.

## 6. Random groups and condition sets

- Every group is listed; none is implied.
- **Add groups from the condition sets**: each group can be linked to one
  condition set of the units (`condition_set`). Its coders get that set's
  units.
- Two Random groups items (a crossed design) each link their own sets. A
  coder gets the units of every set they are linked to, and the units
  without a condition set. A condition set is linked once at most.
- A group without a link gets no units of its own.

## 7. The design format

Through the format upgrade, as always:

1. The top level is a list of blocks: `coder_block` (new) and
   `unit_loop`.
   - Top-level questions, Random groups, branches and end items go into
     coder blocks, in order.
   - "Only for some coders" around unit loops becomes the blocks'
     conditions (with a loop's own condition: both must hold); its
     "otherwise" becomes blocks with the opposite condition.
2. A Random groups option has an optional `units`: a condition set's
   name. `selectsUnits` goes. Every option is listed.
   - A design whose Random groups selected units without listing them
     needs the study's units to be upgraded: the server does that step at
     start (the units are there). A design file imported without units and
     without listed groups is refused, with a message that says why.
3. The default for practice units is `before`.

The coder API, results and exports keep their names (`loop_1`, …). Coder
blocks have no id of their own in the results; their questions are coder
questions as before.

## 8. What goes

- The Keep / Move / Block question for the distribution (§4).
- The settings for what a study uses (easier-to-use discussion): the kinds
  of block make it clear.
- "Select units by condition_set" as a setting of Random groups (§6).
- The error for unit questions without units in the editor (§5.5; the
  deploy check stays).

## 9. Order of work

1. The format: blocks, Random groups' links, the upgrade (contracts and
   the server's start step), runtime and assignment.
2. The Questions editor: blocks, adding, moving, folding, the units
   section, Random groups' form.
3. Settings, the new-study dialog, the Coders page line, one way or
   Mixed, links per way.
4. Words, help, the guide, examples, docs, CHANGELOG; tests and e2e.
