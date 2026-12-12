# Plan: easier to use

Status: agreed, not built. Builds on
[joining-and-distribution.md](joining-and-distribution.md).

The theme: AnnoTinder shows the simple case first and the flexible case
when it is needed, uses the same way of working everywhere, and uses
plain words.

## 1. "Closed for you": one way to close a study for a coder

### 1.1 Why

Today a blocked coder gets a full-page notice ("You can't continue in this
study") without the User menu. They lose the continue link, Stop for good
and the deletion link, and the text can't be changed. Other ways a study
closes for a coder (the reopen time passed, a screen-out, a paused study)
each look different.

A coder never loses their rights: they can always see who they are, change
their settings, stop, and ask for their data to be deleted.

### 1.2 The model

A coder's **access** is one of:

| Access | When | Undo |
| --- | --- | --- |
| **Open** | they can code | |
| **Finished** | they completed, and the reopen time passed (or reopening is off) | |
| **Screened out** | they reached an end item with outcome screen-out (a gold check's end, or a branch) | |
| **Blocked** | the researchers blocked them | Unblock |
| **Paused** | the study is paused (for everyone) | Resume the study |

Blocked stays a mark of its own (`coders.blocked_at`), separate from how the
session ended, as now. A coder who finished can also be blocked; the
Coders table shows Blocked.

### 1.3 What the coder sees

The coding screen stays, with the User menu: identity, Settings, Stop for
now (with the continue link), Stop for good (with the deletion link). The
message shows where the unit or question would be. Transferring with the
continue link stays possible, even where it is not useful: one rule for
every closed state.

The message:

- **Blocked**: the text the researcher wrote when blocking (§1.4). Default:
  "You can't continue in this study. Your answers are saved."
- **Screened out**: the moment it happens, the end screen as now (its
  message, and its redirect). On a later visit: the same closed screen,
  with that message and the redirect link as a button (not an automatic
  redirect). For an end item: its message and redirect. For a gold check:
  the gold check's own (§1.6).
- **Finished**: as now ("You finished this study"), and the reopen line
  while reopening is possible.
- **Paused**: as now.

### 1.4 Blocking

- From the Coders table: the coder's context menu, or a selection (§4),
  **Block**. A dialog shows the text area with the default message; the
  researcher edits it or not, and confirms. It applies at once.
  `POST /study/:id/coders/update {coders, blocked: true, blockMessage?}`.
- From the Keep / Move / Block question when a setting changes: the same
  text area under Block. Applied at the deploy, with the other answers.
- **Unblock**: from the context menu or a selection. The message is
  cleared.
- Stored per coder: `coders.block_message` (null: the default text).
- A blocked coder can still: `GET /session` (to see the message),
  `POST /quit` (Stop for good, with a deletion key), the continue link and
  devices, and `POST /deletion`. Everything else answers 403
  `coder_blocked`, with the message.

### 1.5 Stop for good: a checkbox

The deletion page and dialog get a checkbox, "I want my answers deleted".
The button works once it is ticked. No typing.

### 1.6 A gold check's end, in the gold settings

Today a gold check that runs out of health ends the session at an end item
the researcher names ("At 0, end at"). That end item must be in the design,
inside a branch, so the researcher makes a branch no one reaches only to
hold it.

Instead, the gold settings get the end's own fields: **Message** and
**Then send coders to** (as an end item's), with outcome screen-out. No end
item is needed. The design format's `health.end` (an end item's name)
becomes `health.message`, `health.redirectUrl` and `health.redirectSetting`;
the format upgrade copies them from the named end item, and leaves that
end item where it is.

## 2. Live updates for coders

### 2.1 Why

A block, new units, a deploy or a pause reach a coder at their next click,
or, on the end screen, at the next 3-minute check. Later features (span tags
coders make for each other, comments from other coders) need updates
within seconds.

### 2.2 How

The same mechanism researchers' pages use (`GET /study/:studyId/events`,
Server-Sent Events): a stream per coding session,
`GET /code/:deployment/events`.

- Events: `access` (blocked, unblocked, paused, resumed), `units` (new units
  for this coder), `deployed` (a new version). The client asks again for
  what changed; the event carries no answers or units.
- The client reconnects after a dropped connection (phones in the
  background) and then asks again once. The 3-minute check stays as the
  fallback while there is no stream.
- The server sees when a stream closes (after the keep-alive, within a
  minute). The Coders table can show **Coding now** from it.
- An event is sent the moment it happens. Cost: one mostly idle connection per active coder, with a keep-alive
  every 25 seconds. The launch target is 500 coders at once
  (`../hosting.md`, Capacity): 500 streams are 20 small writes a second. The
  benchmark (`pnpm bench`) gets a preset with a stream per coder, to measure
  memory and latency before the release, also at 5,000.
- A server setting caps the number of coder streams (default well above
  the measured need); above it, coders fall back to the check. A proxy in
  front must allow that many connections (nginx: `worker_connections`;
  Caddy has no such limit). `../hosting.md` says so.
- With more than one server process the events go through Postgres
  LISTEN/NOTIFY, as planned for the researchers' stream
  (`shared/studyEvents.ts`).

Used always, not only when a feature needs it.

## 3. The Coders page: simple first

- **No coders in**: how coders join and how they get units are normal
  options.
- **Coders in**: one line, for example "8 coders are in; 5 can still
  continue". Changing a setting then asks Keep / Move / Block, as now.
- **How new coders get units** is shown clearly once. The per-coder column
  "Units" appears only when coders differ.
- **Per-coder actions** (block or unblock, change how they get units,
  delete) are in the coder's context menu, and work on a selection (§4).

## 4. Context menus, selection and moving: one standard

Everywhere a list has actions:

- **One item**: a "⋯" button on each row. Right-click opens the same menu;
  so does a long press on touch screens.
- **Selection**: a checkbox per row. Shift-click selects a range, Ctrl- or
  Cmd-click toggles one. On a phone a long press starts selecting, then a
  tap adds or removes. While items are selected, a bar above the list shows
  the actions for all of them and the number selected.
- **Moving**: a drag handle where order matters, and **Move up** and **Move
  down** in the menu (keyboard and phone).
- The menu is reachable by keyboard: the row's "⋯" button, and the context
  menu key or Shift+F10 on a focused row.

Where: the Coders table, the design tree, the answer options of a
question, the units list, the links.

One set of components (a row menu, a selection hook, the selection bar) so
every list works the same.

## 5. Words in the design editor

The design format keeps its names; the editor uses these:

| In the format | In the editor |
| --- | --- |
| unit loop | **Unit questions** (the add menu: "Questions about units") |
| a question outside a unit loop | **Survey question** |
| a question inside a unit loop | **Annotation question** |
| branch | **Only for some coders** |
| experiment | **Random groups** |
| end item | **End here** |
| layout | **How the unit looks** |
| overlap units | **Units everyone codes** |

Gold units keep their name for now; to be reviewed in the UI.

The help pages and the guide use the same words. More of the editor is
discussed separately.

## 6. Second factor and a PIN

### 6.1 The second factor only where others are affected

- **Server admin actions** need a login with a second factor, as now, and
  their sensitive actions a recent login with one (step-up).
- **Everything else** needs no second factor, also the sensitive actions
  in a study (exporting, resetting answers, deleting a study, API keys,
  who is a study's admin). Those still need a recent login (step-up), or
  the PIN (§6.2).
- The orange shield by the account menu stays, as advice.

This differs from the lab's Authentication standard; the owner maintains
that standard and updates it.

### 6.2 A PIN for "is it really you"

- The first time a researcher meets the step-up, a dialog explains it: to
  be sure it is really you, AnnoTinder asks you to sign in again. A PIN
  makes it quicker: enter the PIN instead of signing in again. Forgot it?
  Sign in again and set a new one.
- The PIN works for every step-up, also a server admin's.
- A researcher who chooses **Not now** isn't asked again: stored with
  their account, so it holds on every device. Setting a PIN later is in the
  user menu.
- At least 6 digits. Stored only as a slow hash (scrypt, Node's own).
- 5 wrong tries: the PIN stops working until the next sign-in, which can
  set a new one.
- The researcher's user menu: **Set a PIN**, or **Change PIN** and
  **Remove PIN**.
- The security log records setting, removing, using and failing the PIN.
- Never for API keys or MCP keys (they have no step-up).

## 7. Order of work

1. Closed for you: the access model, the blocked coder's rights, the
   message on the coding screen, the block dialog, the deletion checkbox.
2. Live updates for coders, and Coding now in the Coders table.
3. The standard context menu, selection and moving; first on the Coders
   page, with the simple-first Coders page.
4. The same on the design tree, answer options, units and links.
5. The words in the design editor, help and guide.
6. The second factor and the PIN.

## 8. Open

- Whether a researcher can let a screened-out coder back in (not now).
- Own texts for Finished and Paused in the study's settings (not now).
