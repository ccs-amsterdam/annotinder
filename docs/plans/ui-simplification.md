# Plan: simpler coders, sets and pages

Status: decided, being built in the order of §8. Replaces the named coder
sets and the "more sets" part of coders-and-distribution.md (§4.5, §4.6,
§4.7 there).

## 1. Why

Named coder sets (several per coder, sets without a coder, handing sets
out as coders come, more sets, giving idle sets back, splitting) mixed two
things: making coders and making sets. It was hard to explain and to use.
The model below is simpler: **one set per coder**.

## 2. Coders and their sets

- **A coder is made with an email address** (required). The name is
  optional and needn't be unique. When it is empty, the name the login
  gives (OIDC) fills it the first time the coder signs in.
- **A coder set belongs to one coder**: it is stored by the coder's id. A
  coder has at most one set. Moving units between coders is how sets
  change (Units page, Coders page).
- **The CSV's `coder_set` column holds email addresses**, several
  separated by `;` (a unit coded by several coders). Importing it makes
  the coders that don't exist yet. A download writes the addresses back.
- **Units without a coder** are fine: they can be given to a coder later
  (e.g. whoever finishes first), and new units arrive there.
- **Gone**: named sets, the live set → coder table, sets without a coder,
  several sets per coder, splitting a set, handing sets out as coders come,
  **Code another set**, giving idle sets back, and their MCP tools.

## 3. Who codes, on the Coders page

- **Expert coders or a crowd** is the Coders page's first choice. The
  design has nothing about it: `session.invite` leaves the design format
  (format 3 is unreleased; the upgrade moves a format 2 design's choice to
  the study). A crowd's settings (participant id from the link, at most N
  coders) go with it.
- **Frozen after the first deploy**, as now.
- **Self-registration** ("Allow coders to register themselves", off by
  default; only addresses at a domain; at most N coders) is for expert
  coders with **All units** or **Divided from a shared queue**. A coder who
  registers gets the login's name.

## 4. Unit distribution

- Three modes: **All units**, **Divided from a shared queue** (was "divided
  while coding"), **A set per coder** (was "their own units"). Overlap
  (test units every coder codes) is mentioned in the summary line where
  the study has it.
- On the Coders page: one line ("Unit distribution: Divided from a shared
  queue: each unit to 2–6 coders") and a **Change** button that opens a
  dialog with the modes and their settings.
- **Units by condition**: the dialog has a checkbox **Coders see units
  based on experimental condition**, ticked when an experiment selects
  units (a condition set). Clicking it doesn't tick it: it opens a dialog
  explaining how to make the conditions, with a small helper that makes
  them right away (once made, the box is ticked). Ticked, clicking it says
  where the condition is set.
- **After deploying**, the mode can still be changed, with a warning:
  answers given stay; units nobody coded are divided again under the new
  mode, after the next deploy.

### 4.1 Making the sets (A set per coder)

One form, no wizard:

1. **Coders**: a text area with email addresses, one per line (prefilled
   with the study's coders).
2. **Coders per unit**: a number (1: no overlap between coders).
3. **Test units**: per type (overlap, practice, gold) the current number,
   and next to it a number input that adds or removes units at random,
   keeping the rest. **Keep the current test units** is ticked by default
   and disables the inputs.
4. **Leave N units without a coder**: they can be given later, e.g. to
   the coder who finishes first.

Saving writes the draft; deploying applies it.

## 5. New units for coders

- New units reach coders by **deploying** (the Deploy page can deploy only
  the units). A deploy doesn't stop anyone: the coder's next save reloads
  the session quietly, keeping unsaved answers, and the loop goes on with
  the new units.
- **A periodic check** (every few minutes) on the finish screen and the
  "no units left" screen, so a coder who stays there sees new units.
- Coders picking up units themselves (a batch from the units without a
  coder): not now.

## 6. Pages

### 6.1 Tab order

**Units → Design → Coders**. Design and Coders are disabled until the
study has units, or the researcher chooses **This study has no units**
(a survey).

### 6.2 Coders page

- **Less text**: explanations go in info buttons (a popover).
- Order: who codes, the distribution line, then by mode:
  - **All units / Divided from a shared queue**: **Add coders**, and
    **Allow coders to register themselves** (expert coders).
  - **A set per coder**: the form of §4.1 (without units: disabled, with
    a link to the Units page).
- **Coders per unit** is a number only ("Everyone codes everything" goes).
- **The coders table**: one **Units** column, "done / assigned"; a
  **Units (draft)** column only while the draft differs.
- **Sessions** get their own tab.
- **Conditions** get their own help page.

### 6.3 Deploy page

- **First deploy**: "This study is not deployed yet, so coders cannot see
  it. After deploying, you can still make changes. These will first be
  stored as a draft version, and won't be visible until you deploy again."
- On the first deploy only, **Important settings to consider before
  deploying**: **When coders finish a study, should they lose access?**
  - **No**: "Recommended because this study uses expert coders. They can
    review their previous answers, and you can add more units for them to
    code."
  - **Yes, after …**: "Recommended because this study uses crowd coders.
    This protects their privacy if someone else has access to their
    device."
  - "Recommended" goes with the study's kind of coders. No new-units
    message here.
- On the first deploy, no "what changed" form and no deploy message.
- **The deploy check runs when the page opens.** With errors, the page
  shows them and nothing else.
- **Readable errors**: sentences, with a link to where each is fixed.
- **Undeployed changes**: a small marker on the Deploy menu button.

### 6.4 Settings page

- API keys and MCP keys get their own tab.

## 7. Admin: making a researcher

An admin can make a user and give them the researcher role right away,
before they first sign in.

## 8. Order of work

1. Coders by email, sets tied to coders, the step 6 extras removed,
   self-registration for All / shared queue.
2. Who codes out of the design, onto the Coders page; tab order and the
   "no units" choice; admin role fix.
3. The new Coders page (§4, §6.2).
4. The Deploy and Settings pages (§6.3, §6.4).
5. The periodic check (§5), the conditions help page.
6. Then coders-and-distribution.md §4.1–4.4, §4.9–4.12.
