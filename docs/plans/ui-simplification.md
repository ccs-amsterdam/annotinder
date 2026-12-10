# Plan: a simpler Deploy, Settings and Coders page

Status: notes from the researcher, not built. Open questions at the end.

## 1. Adding coders

- An expert coder's **email address is required**; the **name is
  optional**.

## 2. Deploy page

- **First deploy**, a short text at the top: "This study is not deployed
  yet, so coders cannot see it. After deploying, you can still make
  changes. These will first be stored as a draft version, and won't be
  visible until you deploy again."
- On the first deploy only, **"Important settings to consider before
  deploying"** (instead of "Before coders start"), kept simple:
  - Not "Coders who get new units are told": a harmless detail, left out.
  - "When coders finish": a short explanation, then a yes/no question:
    **When coders finish a study, should they lose access?**
    - **No**: "Recommended because this study uses expert coders. They can
      review their previous answers, and you can add more units for them to
      code."
    - **Yes, after …**: "Recommended because this study uses crowd coders.
      This protects their privacy if someone else has access to their
      device."
    - "Recommended" goes with the option that fits the study's kind of
      coders.
- On the first deploy, no "what changed" form and no deploy message: those
  are for changes.
- **Checking first**: the deploy check runs (when the page opens, or with
  a button). With errors, the page shows them and little else: no "what
  changed", no Deploy button.
- **Readable errors**: not the request's JSON response, but clear
  sentences, with a link to where the issue is fixed where possible.
- **Undeployed changes**: a small marker on the Deploy menu button while a
  draft isn't deployed.

## 3. Settings page

- The API keys and MCP keys get their own tab.

## 4. Coders page

- Less text: explanations go in info buttons (a small popover on hover or
  click). A more compact order, less intimidating.
- **Which units coders get** on the main page as one line ("Unit
  distribution: All units"; "Unit distribution: Divided from a shared
  queue: each unit to 2–6 coders", or "until 2–6 coders agree on …"),
  with a **Select unit distribution** button that opens a dialog with the
  options and their settings. Saving closes it.
- "Divided while coding" is renamed **Divided from a shared queue**.
- Conditions get their own help page (the note about conditions now links
  to "Giving each coder their own units", which is another thing).
- **The Sessions table** goes to a separate tab.
- What else the page shows depends on the distribution:
  - **All units, or divided from a shared queue**: two things only.
    - **Add coders**.
    - **Allow coders to register themselves** (off by default); when on,
      "Only addresses at" and "At most N coders".
  - **Their own units**:
    - Coder sets come first: without them, making them is the only
      option. Without units, it is disabled, saying there are no units yet,
      with a link to the Units page.
    - Making them is a small wizard:
      1. Without test units: whether to draw test units (overlap,
         practice, gold). With test units: skipped.
      2. Without coders: whether to add them now; they can also be given
         sets later, or invited with a registration link.
      3. Finally: (to be discussed, see the questions).
    - **Coders per unit** is only the number: "Everyone codes everything"
      goes (it makes no sense with own units).
    - Not shown in this mode: "Offer another coder set" and "Give back a
      set".

## Open questions

1. **Optional names.** Where a name shows now (the Coders table,
   pick-your-name links, sets named after a coder), a coder without one
   would show their email address. A pick-your-name link shows names to
   anyone with the link: show addresses there, or not allow those links
   for coders without a name? And should a coder who registers themselves
   still get their login's name, when it has one?
2. **The wizard's last step** ("Finally show the screen that …"): what
   does it show? The current "Make coder sets" form (coders, units per
   coder)?
3. **More sets and giving sets back with own units.** These two only work
   with own units (a set is handed out when a coder comes). "Not shown for
   this mode" would remove them entirely. Remove them, or show them
   somewhere less prominent (an "Advanced" part of the dialog)? And is
   **Allow coders to register themselves** shown with own units too (they
   then get the next set nobody has)?
4. **Checking before deploying**: run it when the page opens (simplest, my
   preference) or with a button?
5. **Conditions page**: a help page about conditions (experiments), or a
   place in the app to set them?
