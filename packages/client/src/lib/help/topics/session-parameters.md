---
title: URL parameters
section: Coders
order: 2
summary: Values a crowd's link carries in its URL - a distribution channel, a wave, a panel's ids - available in the design as $var values.
---

A **URL parameter** is a value added to a crowd's link: `?wave=2`,
`?school=north`, or ids a panel fills in. The design uses it like an
answer: `$var.<name>.value` (and with a list of values `.label`) in
conditions, texts and return links. Its name can't be a question's or
Random groups' name. A team's study has no URL parameters: its coders
sign in. Values are stored
when the session starts (coders can come back without them) and are in
`sessions.csv` as `session.<name>`.

## Adding a parameter

Click the tree's **Start** row → **URL parameters** → **+ URL parameter**:

| Setting           | What it is                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| **Name**          | the name in the design: `$var.<name>`                                                              |
| **In the URL as** | the key in the link, e.g. `STUDY_ID` (default: the name)                                           |
| **Values**        | **Any value** (up to 256 characters), **From a list**, or **Matching a pattern** (e.g. `[0-9]{6}`) |
| **Default**       | used when the link has none; without one it is required                                            |
| **Description**   | a note for you and colleagues                                                                      |
| **Use**           | **A design variable ($var)**, or **A coder detail** (see [below](#coder-details))                  |

Four keys can't be used **In the URL as** (or as the name, when that is
the key): `link`, `continue` and `login`, which are part of every study
link, and `source`, which every link accepts already (see
[Built-in values](#built-in-values)). The editor says so, e.g. _"'login'
is part of every study link (link, continue, login): use another key"_.
The same goes for the URL parameter of a
[participant id](links.md#coder-ids).

## Required parameters

Without a default, a link without the parameter (or with a value that
doesn't fit) doesn't start. Copied links end in placeholders
(`?wave=<wave>`): fill them in, or let a panel do so.

## Coder details

A URL parameter can be **a coder detail** instead of a design
variable: something about the coder that a panel passes on, such as an age
group or a panel's own id. It is kept with the coder (the values of their
first link), shown in **Edit…** on **Coders**, and in `coders.csv` as
`detail.<name>`. The design can't use it: `$var.<name>` is an error in
the editor.

**Personal data** (on by default) decides who sees it: with it, only who
may see coders' personal data (an API key needs the `coders:details`
scope), and a download only when you include **Personal details from the
link**; without it, whoever sees the coders.

## A link per value

For a list of values, **Link with values…** next to a crowd's link on
**Coders** lists a link per value, e.g. one per school. It is the
study's link with the value filled in.

## Built-in values

`$session` has only these:

| Value                     | What it is                                                          |
| ------------------------- | ------------------------------------------------------------------- |
| `$session.source`         | the `?source=` of any link: where a coder came from; never required |
| `$session.coder`          | the coder's id: random (see [The study's link](links.md#coder-ids))            |
| `$session.coder_name`     | the name of a coder who signs in                                    |
| `$session.participant_id` | the participant id the link carries                                 |
| `$session.email`          | the address a coder signed in with                                  |
| `$session.pseudo_id`      | the coder's pseudo-ID                                               |

## Public title

The **title shown to coders**, at the top of the item tree, is the study's
name for coders (their list of studies, the menu, the browser tab). The
study's own name stays private. Without one: "Untitled study".

## Random groups

A value typed into a link isn't random: draw conditions with
[Random groups](experimental-conditions.md). A URL parameter with a list of
values can set the condition of Random groups instead of the draw (**A URL
parameter can set the condition**), e.g. when a panel assigns the groups.
A coder whose link has no value is drawn. A URL parameter can also steer
the design directly, e.g. a `language` in the condition of **If/else branch**.
