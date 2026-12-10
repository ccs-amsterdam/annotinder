---
title: Coders
page: Coders
order: 4
---

<!--
A section of the guide. Each "## Title {#id}" heading is a step: a few short
lines or bullets (Markdown; "[text](topic.md)" links to a help topic).
The comment line under a heading says what the step shows and where
"Show me" goes; both parts are optional:
  show: design, focus: overview | tree | item | form, select: an item's name
  show: map | units | add-coders | coders | deploy | links | results
  show me: Page / data-guide name / What the pointer says
Both on one line, with ";" between: show: units; show me: Units / upload-units / Upload a CSV
The format is described in docs/client.md, section 7, "Guide".
-->

## Who codes {#modes}
<!-- show: coders; show me: Coders / who-codes / Who codes: expert coders or a crowd -->
- **Who codes** is chosen at the top of the Coders page. It decides how coders get in and how units are handed out.
- **Expert coders**: trained coders you add on the Coders page. They all open one link and sign in with their email address.
- **A crowd**: many one-time coders who all start from [one link](links.md), which a panel company can hand out.
- You can change the choice until the study's first deploy, which fixes it.

## Adding expert coders {#add-coders}
<!-- show: add-coders; show me: Coders / add-coders / Add coders: an email address each, optionally a name -->
- Expert coders are added here, one per line: the email address they sign in with, and optionally a name. Each gets a random coder id (what your results call them) and a pseudonym.
- A crowd's coders aren't added: they appear here when they start, one per participant id from their link.

## A set per coder {#coder-set}
<!-- show: coders; show me: Coders / set-per-coder / A set per coder: the coders, coders per unit, test units -->
- With the unit distribution **A set per coder**, one form gives each coder their units (the [coder set](sets.md)).
- List the coders' email addresses, choose how many coders get each unit, and the test units.
- Saving makes a draft; deploying applies it. Units a coder coded stay theirs.

## Following the coders {#coders-table}
<!-- show: coders; show me: Coders / coders-table / Coders: units and progress per coder -->
- The table shows each coder's units: assigned, done, and remaining.
- A notice above it says how many units no coder has.
- Deleting a coder deletes their answers for good, and takes them out of the coder set: their units have no coder until you divide them again.
