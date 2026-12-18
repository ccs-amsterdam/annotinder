# Client

How the web client (`packages/client`) works and why. Server side:
`architecture.md` and `coder-identity.md`; the APIs: `docs/api/`.

## 1. Packaging

`src/App.tsx` holds the routes (TanStack Router; query values stay strings):

| URL                                | Page                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                | Welcome page (`pages/WelcomePage.tsx`)                                                                                                                                                                                                                                                                                                                                                                                    |
| `/research`                        | The researcher UI: the studies                                                                                                                                                                                                                                                                                                                                                                                            |
| `/research/studies/<id>/<page>`    | A study's page (`overview`, `design`, `units`, `deploy`, `links`, `results`, `settings`, `preview`); `design` takes `?version=<n>`                                                                                                                                                                                                                                                                                        |
| `/research/admin`                  | The server admin page                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/research/sessions`               | Sessions and API keys (`account/SessionsPage.tsx`, §7)                                                                                                                                                                                                                                                                                                                                                                    |
| `/research/connections`            | Connections (`account/ConnectionsPage.tsx`, §7)                                                                                                                                                                                                                                                                                                                                                                           |
| `/research/connect?request=<id>`   | The consent page for an OAuth client (`pages/ConnectPage.tsx`, §7)                                                                                                                                                                                                                                                                                                                                                        |
| `/about`                           | About this server: who runs it, where it is hosted, contact, privacy statement, terms and version, as its operator set them (`pages/AboutPage.tsx`, `GET /api/info`); linked under the start page and the coder home                                                                                                                                                                                                      |
| `/code`                            | The coder home (`pages/CodeHomePage.tsx`, `pages/codeHome/`), in tabs: **Team studies** (a logged-in coder's team studies, also from other devices, with their researchers, **Leave** and **Leave and ask to delete my data**, and the studies they left with _Deleted_ once done; `GET /coder/team`), **Crowd studies** ("Studies you took part in anonymously on this device") and **Team settings** (who may see their name and address, and the researchers they know); it opens on Team studies when there are any. Studies open with `?login=1` (`session/studies.ts`, `continueUrl`). The team studies a coder may start and hasn't opened show "Not started yet" with **Start**, which opens the study's link |
| `/code/<deployment>/join?key=<token>` | A claim link (`pages/ClaimPage.tsx`): after signing in, the join screen (`JoinScreen`) for the coder the link was made for |
| `/code/<deployment>?link=<secret>` | Coding (`pages/CodePage.tsx`; `<deployment>` is the study's public id), plus the link's URL parameters; `?continue=<token>` (a continue link) adds this device to the session first; without either, this device's session. `?login=1`: the coder chose to code with their account; read once, then taken out of the URL, like `continue` (`useLoginChoice`; the API then sends `x-use-login: 1`, `coder-identity.md` §5) |
| `/code/<deployment>/delete?key=<deletion key>` | The deletion page (`pages/CodeDeletionPage.tsx`): the deletion link a coder got when they stopped for good or finished. **Ask to delete my answers** sends `POST /deletion`; no session is needed, so it works on any device (`coder-identity.md` §8) |
| `/recruit/<publicId>#<secret>`     | The recruiter page of a crowd's study (`pages/RecruiterPage.tsx`, `lib/components/recruiter/`, `GET /recruit/:publicId`): read-only, without the app's header or signing in; the secret is the fragment, which the browser never sends to a server, and the page sends it in a header (`lib/api/recruiterView.ts`) |

- A reload stays where it was. The researcher section is one `AdminApp`
  whose place comes from the URL (`AdminLocation`). Leaving the editor with
  unsaved edits asks first (`useLeaveGuard`, also on reload or closing the
  tab).
- **Components, not routes.** `StudyRunner` (coding) and `AdminApp` have no
  router dependency (`AdminApp` gets its place and navigation as props, and
  brings its own `QueryClientProvider` unless given one), so another React
  app (e.g. AmCAT) could embed them.
- **One origin.** Coder and researcher sessions are httpOnly cookies, so the
  client is always served from the server's origin (`docs/hosting.md`); in
  development Vite proxies `/api`. Only scripts with API keys call the server
  from elsewhere.

## 2. StudyManager (coding runtime)

`src/lib/studyManager/StudyManager.ts` is a framework-agnostic state machine,
split into the modules below;
`useStudyManager` binds it to React with `useSyncExternalStore`. It talks only
to the `CoderApi` interface (`api/httpCoderApi.ts`); tests use stubs.

`StudyManager` is the facade: the screen talks to it, and it keeps the
session together. What it works with is in the other files of
`studyManager/`:

| File                              | What it holds                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Position.ts`                     | Where the coder is: the top-level steps, the open loop and unit (`OpenUnit`), how far they got (Next stops there), and the saved position             |
| `UnitHistory.ts`                  | Per unit loop, the units seen in this session (and, after a resume, those finished earlier) with their answers                                        |
| `UnitQueue.ts`                    | Per unit loop, the units fetched ahead (in batches) and not shown yet                                                                                 |
| `Operations.ts`                   | The operations that talk to the server (answering, navigating) run one at a time, in order; a failure puts the coder back and says what Retry repeats |
| `practice.ts`                     | Checks of practice answers against their key, and tries per question                                                                                  |
| `stepRenderer.ts`                 | Pure: renders a step's unit layout, question texts and practice feedback                                                                              |
| `endings.ts`                      | Renders the end item's message and redirect                                                                                                           |
| `navigationSnapshot.ts`           | Pure: the navigation (loops, questions reached) the screen shows                                                                                      |
| `sessionDesign.ts`                | The design the session codes with (the coder codebook) and its lookups                                                                                |
| `instructionOpening.ts`           | Which instructions open by themselves, for one visit                                                                                                  |
| `snapshots.ts`                    | The empty snapshots (`NO_STEP`, `INITIAL_SNAPSHOT`)                                                                                                   |
| `outbox.ts`                       | Background saving, and the finished units kept in the browser                                                                                         |
| `unitDraft.ts`                    | Unfinished units' answers, kept in the browser                                                                                                        |
| `items.ts`, `navigationLabels.ts` | Codebook lookups; labels for the navigation                                                                                                           |
| `errors.ts`                       | Which failures are tried again                                                                                                                        |
| `unanswered.ts`                   | Pure: what the coder left unanswered behind them (`findUnanswered`)                                                                                   |
| `stops.ts`                        | "Stop unit if" items: where a unit's steps end, which stop the server checks (a save point), the answers above it                                 |
| `types.ts`                        | The snapshot the screen reads                                                                                                                         |

**The screen** is `components/StudyRunner.tsx`: only the providers (the
coder's settings, the keyboard) around `CoderSessionGate`. Its parts are in
`components/studyRunner/`, one component per file:

| File                                                                                                                            | What                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CoderSessionGate.tsx`                                                                                                          | Before coding: redeems a continue link, starts a new session on request, or a researcher's session (Join as a coder on a crowd's link)                                                                                                                                                                                                                                                                                                     |
| `CodingScreen.tsx`                                                                                                              | One session: hooks, then a switch on the snapshot's phase: loading, error, unanswered (at the end), finished, or the question                                                                                                                                                                                                                                                                                        |
| `QuestionScreen.tsx`                                                                                                            | The top bar, the connection notice, the lines under it, the new-units banner, and the question: `UnitQuestionLayout` in a unit loop, `CoderQuestionCard` outside one                                                                                                                                                                                                                                                 |
| `UnitQuestionLayout.tsx`                                                                                                        | The unit scrolling above, the question docked below. `UnitAnnotations` (spans and relations) is mounted once per unit, so the unit stays as it is (its frames, how far it is scrolled) from question to question                                                                                                                                                                                                     |
| `AnsweredQuestion.tsx`, `QuestionPanel.tsx`, `SwipeArea.tsx`                                                                    | The question with the coder's earlier answer, practice feedback or a frozen answer's Continue, and the swipe                                                                                                                                                                                                                                                                                                         |
| `CodingTopBar.tsx`, `ContinueMenu.tsx` (`ContinueLinkPanel.tsx`, `DeviceList.tsx`) | The top bar and its menus. "Continue on another device": the continue link (QR code, Copy, Email it to yourself, New continue link) and the session's devices with Remove; not for coders who sign in (they sign in on the other device) nor in previews                                                                                                                                                 |
| `SignedInAsLine.tsx`                                                                                                            | The line a coder who signs in sees (`signIn: "required"`; `coder-identity.md` §5): "Signed in as X (N units)" with **Sign in with another account**, for a shared computer                                                                                                                                                                                                                                                |
| `WelcomeBackLine.tsx`                                                                                                           | The line a coder who came by the link sees on coming back to a session with finished units (not in previews): "Welcome back: you continue where you left off (12 of 40 done)", or "(12 done)" when the total isn't known (divided units without a maximum per coder). From the session's `progress` on the page's first load (`studyManager/welcomeBack.ts`; a reload after a deploy is the same visit), until dismissed          |
| `DeadlineLine.tsx` | A new coder's time to finish (the session's `deadline`, on the first load of a session without finished units): "Please finish by Tue 16 Dec, 14:00", until dismissed |
| `userMenu/` (`UserMenu.tsx`, `SettingsDialog.tsx`, `StopForNowDialog.tsx`, `StopForGoodDialog.tsx`, `coderIdentity.ts`) | The top bar's User menu: who the coder is (the address they signed in with, "Participant 12345" or "Anonymous") and, with a time to finish, what is left ("3 days left", `timeLeft.ts`), **Settings** (light or dark, the keyboard shortcuts), **Stop for now** (how to continue: signing in, or the continue link with Copy) and **Stop for good** (`POST /quit`, after confirming; `coder-identity.md` §8) |
| `ConnectionNotices.tsx`, `NewUnitsBanner.tsx`, `PracticeCorrectFlash.tsx`                                                       | What shows over or under the top bar                                                                                                                                                                                                                                                                                                                                                                                 |
| `unanswered/` (`UnansweredMenu.tsx`, `UnansweredScreen.tsx`)                                                                    | What the coder left unanswered: the top bar's icon with its popover and **Show unanswered**, and the screen at the end that asks before finishing                                                                                                                                                                                                                                                                    |
| `SessionNotices.tsx`, `SessionNotice.tsx`, `CoderElsewhere.tsx`, `ResearcherLink.tsx`, `JoinScreen.tsx`, `ContactPerson.tsx`     | What shows instead of a question: a notice per server error code, else the message with Retry. "You already started on another device" (409 `coder_has_session`, a link's participant id) offers starting a new session, and gives the study's contact person to someone who didn't start it ("Didn't start this yourself? Write to …"). 409 `join_required` shows the join screen (`JoinScreen`, `coder-identity.md` §5): the study, its researchers, "To join, you and the researchers will see each other's name and email address.", **Join** and **Not now**; for a researcher of the study "You're a researcher on this study" with **Join as a coder** and **Preview**. "You're a researcher on this study" (409 `researcher_link`, a crowd's) offers the same: **Join as a coder** (`x-researcher-codes`, once) and **Preview**. "You're signed in as …. This is an anonymous study: your account details stay hidden in it." (409 `anonymous_start`) offers **Start** (`x-anonymous-start`, once). 403 `coder_left`: "You left this study". |
| `ClosedFrame.tsx`, `ClosedNotice.tsx`, `CoderMenus.tsx`  | The study is closed for the coder (snapshot `closed`: blocked, paused, screened out on a later visit, time's up): the message where the unit would be, in the usual frame with the user menu. Blocked: the researchers' message. Paused: **Check again**. Screened out: the end's message and a **Continue** button for its redirect. Time's up (access `timed_out`, or 403 `time_up`): that the time to finish is over and the answers are saved. Below each, the study's contact person (`ContactPerson`), where it shows one |
| `hooks.ts`, `useCurrentQuestion.ts`, `useUnitSlide.ts`, `practiceFeedback.ts`                                                   | The screen's hooks (display, leave warning, document title, slide direction)                                                                                                                                                                                                                                                                                                                                         |

`useStudyManager` starts the manager when the screen mounts and calls
`dispose()` when it unmounts.

- **Steps.** It computes the visible steps from the codebook: top-level
  items, then loop questions, with conditions (of branches, which show
  their children or else their `elseChildren`, and of loops: a loop whose
  condition fails is left out) evaluated in document
  order (§5). Answers of questions a condition now hides count as unanswered, and
  are posted as `skip`.
- **Rendering inputs.** It renders the step's unit layout (none before the
  loop's first layout item, §3) and the current question's
  texts ahead (`currentUnitTemplate`, `currentTexts`), because evaluation is
  async and rendering isn't. `currentUnitVariables` gives the current unit's
  answers so far (relation questions need sibling spans).
- **Experiments** without a condition are invisible steps: save the
  answers so far, then ask the server (`assignCondition`).
- **Units in batches** of 5 (`UNIT_BATCH`), a queue per loop refilled in the
  background when 2 are left.
- **Saving in the background.** Answers go into an outbox, posted one at a
  time in order; a newer post for the same answers replaces one still
  waiting, but not the one being sent (`Outbox`). The outbox is emptied
  before `/end` and `/quit`, and before an experiment's condition is asked.
- **Retrying a save.** A failure that may go away by itself is tried again
  without the coder doing anything: a network error, a 5xx, 408 or 429
  (`isTransient`, `errors.ts`), after 1 s, 2 s, 4 s, … up to 30 s. Any other
  failure stops saving (`outbox.error`) and shows the error screen; nothing
  more is sent until `retry()` clears it. A `design_changed` failure loads
  the session again instead (below).
- **Connection notices** (`ConnectionNotices.tsx`), while a save is being
  tried again (`snapshot.retrying`): the top bar shows a cloud icon with
  "Not saved yet: no connection", or "3 units not saved yet: no connection"
  when finished units wait (`snapshot.unsavedUnits`); under the top bar a
  line says "Waiting for the connection… Your answers are kept, and saved as
  soon as it is back. The study ends only once they are saved." The coder
  can go on answering; only the end of the study and an experiment's
  condition wait. The Stop for good dialog says the same. Leaving the page with
  unsaved answers asks first (`useLeaveWarning`).
- **Unsent units** (`UnsentUnits`, `outbox.ts`). The finished units still in
  the outbox are also kept in localStorage, under
  `annotinder:unsent-units:<session id>`, written whenever the outbox
  changes. A coder on a bad connection whose tab is closed or discarded (a
  phone) doesn't lose them: the next `start()` posts them before it reads
  the session (posting a unit twice stores the same), then loads the session
  again, since it now has other finished units. One the server no longer
  takes (a new design version) comes again with its answers, as far as they
  fit.
- **Drafts per unit** (`UnitDraftStore`, `unitDraft.ts`). The answers to a
  unit the coder started and didn't finish are kept in localStorage as they
  are given, under `annotinder:unit-drafts:<session id>`: one object, with
  an entry per unit (`<loop id>/<unit id>`), the newest 20. So there is a
  draft for the unit on screen and for each unit the coder went back from,
  and a coder who closes the page mid-unit finds the answers back when the
  unit comes again. A unit's draft is cleared when the unit is saved, all of
  them when the session ends. Not for practice units (a restored answer
  would skip its check), nor for a finished unit the coder went back to
  (its change is saved at once). Both stores are per coder session, and keep
  nothing when storage fails (private mode, full).
- **`dispose()`**: the coding screen is gone. The manager stops timing and
  the outbox stops sending and waiting; what was unsent stays in the browser
  for the next visit. `start()` after `dispose()` goes on with the same
  session (React StrictMode mounts twice).
- **Frozen answers.** Coder-level answers a loop depends on are read-only
  once a unit in that loop is saved (`session.frozen`).
- **Response times.** `QuestionTimer` (`studyManager/timing.ts`) times each
  question; timings go with the posts (`coder-identity.md` §10).
- **Endings.** A reached `end` item is the last step: it tells the server and
  shows the ending (§4 "End items"). Reaching the end without one also calls
  `POST /end`.
- **A new design version while coding.** The server answers 409
  `design_changed` to requests under the old version. `StudyManager` then
  reloads the session and returns to the unit the coder had open. The
  answers to every unit that wasn't saved come back with their units as far
  as they still fit (`carryOver`): units started and not finished, and
  finished units still in the outbox, which are saved again. Unsaved
  coder-level answers are asked again.
- **The error screen and `retry()`.** A failed operation (answering,
  navigating, loading) leaves the coder on the step they were on and shows
  the error with **Retry**. `retry()` shows that step again, then repeats
  what failed: the whole operation, or only the part of it that was still to
  do (`retryFrom`). What it did before is not done again: an answer already
  kept isn't given twice, a unit already queued isn't queued twice, and
  after a failed `/end` Retry ends the session without taking the steps
  again. It also clears a failed save, so saving goes on. Writes are
  upserts, so a repeat that reaches the server twice stores the same.
- **"Go back to the unit".** When the server refuses a finished unit's
  answers (a 400: sending the same again would be refused again), the error
  screen also offers **Go back to the unit** (`snapshot.refusedUnit`,
  `backToRefusedUnit()`). It drops that post from the outbox, opens the unit
  at its first question without an answer that fits, and saves it when the
  coder finishes it again; the posts after it are sent.
- **Live updates** (`architecture.md` §8.5). While a session is open (once
  loaded, until the coder quits; not in previews), `useLiveUpdates`
  (`studyRunner/useLiveUpdates.ts`) follows the session's stream
  (`CoderApi.openEvents`, `GET /events`), read and reconnected as the
  researchers' (`lib/api/eventStream.ts`: the `retry:` hint, doubled per
  failure up to a minute; it stops for good on 401 or 404, and tries again
  after another refusal, such as 503 `streams_full`). Each event goes to
  `liveUpdate()`: on the closed screen any event checks again
  (`checkAgain`, as its button does); elsewhere `access` (blocked,
  unblocked, paused, resumed, time limits changed) and `deployed` load the session again
  (`reloadAfterPublish`, as a `design_changed` does), so the coder sees what
  their next request would show them; `units` refreshes the units
  (`refreshUnits`), or on the end screen goes on with new ones
  (`checkForNewUnits`). After a reconnect it asks once, as for `units`
  (after an error: a reload). While no stream is open the end screen asks
  every 3 minutes (`useNewUnitsCheck`).
- `start()` is idempotent (React StrictMode).

**Navigation.** Back, forward, and jumps to a phase, unit or question. Unit
history is kept per loop and rebuilt on resume from the finished unit ids
(`architecture.md` §8.1). Rules (tested in `studyManager/navigation.test.ts`
against `fakeCoderServer.ts`):

- Back from a unit's first question goes to the previous unit's last
  question; from the loop's first unit, to the step before the loop. Back
  never lands on an `end` item; a loop without units is passed.
- Moving forward into a loop opens the unit the coder started and didn't
  finish, else the next unit from the server. A unit is never handed out
  twice.
- Jumping to a loop returns to the unit the coder was on. Going back after an
  `end` inside a loop (`reopen`) opens that unit at its last question.
- **Unanswered** (`snapshot.unanswered`, `unanswered.ts`): what lies
  behind the furthest step the coder got to and isn't answered: coder-level
  questions without an answer that fits, and units of loops they left that
  they haven't finished (`openUnits` from the session, less the units
  finished since; for divided units only the units they started). The step
  they got to last isn't counted: its open units are what comes next. Units
  arrive behind the coder when the researcher gives them units while they
  code: a saved unit's response says so (`unitsChanged`), and the session's
  counts are loaded again without moving the coder (the new-units banner
  shows). A reload goes to the first open unit by itself (resuming).
- **Show unanswered** (`showUnanswered()`): goes to the first unanswered
  step, and from there on skips what is answered (as resuming does), so
  each answer leads to the next gap and, with none left, back to where the
  coder was. Navigating by hand ends it (`stopShowingUnanswered()` too).
- **Reaching the end** (not a screen-out) with something unanswered shows
  phase `unanswered`: Show unanswered, **Finish anyway**
  (`finishAnyway()`), or Back. In a design with stop items the session's
  counts are loaded first: a stopped unit that came back counts.
- **Stop items** (`stops.ts`): not steps; `computeLoopSteps` lists them
  with the step each comes before. A stop whose rules count only the
  coder's own answer is checked whenever the steps are worked out; one
  that counts other coders' answers is checked when the coder passes it:
  the answers above it are posted with `stop` (a save point,
  `checkStop`), and with `stop: true` back the unit's steps end there
  (`OpenUnit.stopped`, kept in the history). The questions after the stop
  are then saved as skipped. Without a connection the coder goes on. Test
  units (`ignoresStops`) never stop.
- Operations run **one at a time**, in order; an answer to a question no
  longer on screen is dropped. The screen also drops the second click of a
  double click in the answer area (`components/inputGuards.ts`) and the
  repeats of a held-down key (`keyboard/keyDown.ts`, §4 "Keyboard").

## 3. Unit layout and texts

A unit's layout is **one markdown template** (`UnitLayoutSchema`:
`template`, `snippets?`, `style?`), held by a layout item in the loop (below).
Question and instruction texts are
templates with the same syntax. Rendering uses `react-markdown` +
`remark-gfm` (`components/TemplateMarkdown.tsx`). Raw HTML is not supported,
so templates are XSS-safe by construction.

### Layout items

A layout is an item in the loop's children, not a field of the loop:
`{ "type": "layout", "label"?, "template", "snippets"?, "style"? }`. It shows
the unit for the questions after it, following the flow, until the next
layout item (contracts `layoutItems.ts`):

- **Before any layout item** (or with none) questions show no unit. On
  purpose: a short question at the start of every unit (its text may still
  use `$unit.x`), or units that are only a series of questions.
- **In a branch** a layout item applies only when the branch's items are
  shown; else items get what applied before the branch. After the branch
  either may apply (`followLayouts` gives the candidates, `null` for none).
  E.g. a layout experiment: a default layout, then a branch "if condition = B"
  with layout B, then the shared questions.
- **Snippets** are per layout; question texts, instructions and end messages
  in the loop may use those of all the loop's layouts (`loopSnippets`).
- **Validation** (`layoutsByItem`): a span question's `fields` and a
  question's `focus` must be shown by every layout that may apply; a span
  question with none before it is an error ("nothing shows the unit
  before it"). A layout item outside a loop is an error.
- **Runtime**: `computeLoopSteps` (`codebook/tree.ts`) records the layout per
  step; `StudyManager.publishLoopStep` renders that layout, or none.
- **Editor**: a new loop starts with one layout item ("How the unit looks"). The
  preview of a question uses the last layout before it (`previewLayout`), of
  a loop its first; so do "Right answers…" and the Results' unit view.

```json
{
  "type": "unit_loop",
  "id": "loop_1",
  "label": "News items",
  "children": [
    { "type": "layout", "template": "# $unit.headline\n\n$unit.text" },
    {
      "type": "question",
      "name": "read",
      "variable": { "type": "confirm", "question": "Read the article" }
    }
  ]
}
```

### Reading a template

A template is read in two steps: first the **text is put together**
(snippets pasted in, blocks chosen), then the **values are filled in**.

**Values**: `$unit.<field>`, `$var.<q>.label` (see "References and
conditions", §5) or `{{ js }}`. A suffix says how to show the value; it goes
after the slot, never inside `{{ }}`:

| Suffix             | Shows                                                          |
| ------------------ | -------------------------------------------------------------- |
| `::text` (default) | literal text, never parsed as markdown (`**x**` stays `**x**`) |
| `::markdown`       | rendered markdown (no blocks or values inside)                 |
| `::image`          | an image from the URL                                          |
| `::audio`          | an `<audio controls>` player for an `https:` (or `data:audio/`) URL |
| `::video`          | a `<video controls playsinline>` player for an `https:` (or `data:video/`) URL |
| `::html`           | HTML in a sandboxed iframe (below)                             |

`$unit.text` equals `{{$unit.text}}`. `\$` is a literal `$`; references in
code spans stay literal. Values become text predictably: strings as is,
numbers via `String`, arrays joined with `", "`, `null` as nothing, objects
as JSON.

**`::html`** (`components/SandboxedHtml.tsx`): for prepared material (a
table, a formatted article), also from unit data. The frame has
`sandbox="allow-scripts"` without `allow-same-origin` (an opaque origin: no
access to the app, storage or cookies; no forms, popups or navigation) and a
CSP that allows no requests (images and fonts only as `data:`) and no script
but ours, which reports the content height. A default style copied from the
app (colours, font size, light or dark) makes plain HTML fit in; the HTML's
own CSS overrides it.

**Typed blocks**: `::: text|markdown|html|image|audio|video [name]` … `:::` show their
content (values inserted as they are) as one thing of that kind. A suffix is
the short form of a typed block. Typed blocks don't nest.

**Names** (`templateNames`): a unit field's value is `unit.<field>`, an
answer `var.<question>`, a typed block its own name. These are the layout's
**ids**, marked as `data-field="<id>"`.

**Focus**: a question's `focus` ("Focus on") lists ids it is about (a span
question defaults to its fields). They are marked, the first scrolls into
view and flashes; with `focusDim` the other top-level parts fade.

**Selectable text**: a span question's `fields` are unit fields the layout
shows as plain `$unit.x` (or in a named `::: text` block). Only unit fields,
so span offsets always point into a stored string. Every such field is
rendered as `SelectableText` during the whole unit, so the layout doesn't
shift; only the span question on screen can select. Each span stores its
field.

**Blocks** (contracts `templateBlocks.ts`): lines starting with `:::`, like
Pandoc's fenced divs.

```
::: if $var.group.is('experiment')      :::: from topics
[[experiment_banner]]                  ::: style font-size: 90%
::: else if [[other_condition]]         You rated it $var.sentiment.label
...                                     :::
::: else                                ::::
[[control_banner]]
:::
```

- `if` / `else if` / `else`: the first branch whose condition holds (the
  same scripts as branches' conditions).
- `from <question>`: shows from that question of the loop on; consecutive
  `from` fences form a chain of which the last reached stage shows. Loops
  only.
- `style <css>`: the content in a `<div>` with inline CSS (per property;
  `position: fixed/sticky` refused).
- `text|markdown|html|image|audio|video [name]`: typed blocks (above).
- A bare `:::` closes the innermost block and needs as many colons as its
  opening fence, so outer blocks use more colons.

**Snippets** (a layout item's `snippets`, contracts `snippets.ts`): named
pieces of a layout's template, written `[[name]]` and pasted in as text
before anything else, anywhere: a line, a fence (`::: if [[condition]]`),
inside `{{ }}`. Snippets can use snippets (not themselves). They work in their
layout, and every layout's snippets in the loop's question texts,
instructions and end messages. Names must be literal.

`$unit` and snippets exist only inside a unit loop.

**How it renders** (`codebook/renderTemplate.ts`, `templateValues.ts`): a
pre-pass (`parseTemplate`) replaces each value with a private-use
placeholder (on its own line: its own block). `StudyManager` evaluates values
and conditions (cached, §6). A remark plugin turns placeholders into
`<template-value>` elements: a text node, nested markdown, an `<img>` or
`SelectableText`. (Not `remark-directive`: it misreads text like `10:30`.)

**Highlights** (`highlight: [{ query, color?, fields? }]` on a layout,
`design/highlight.ts`): words to mark. Query syntax, on purpose no more:
spaces are OR, `AND` (capitals) binds tighter, `"phrase"`, `"near words"~n`
(within n words, any order), `*` a wildcard in a word; case and accents
don't count; words are runs of letters and digits. An AND holds when each
side matches somewhere in the searched texts together: the unit fields the
layout shows as text and its named text blocks, or only `fields`.
`codebook/highlights.ts` (`layoutMarks`) turns them into marks per template
value; `TemplateMarkdown` and `SelectableText` draw them (spans keep their
own colours).

## 4. Questions and answers

### Options: a value and a label

Every option is `{ value, label?, color? }` (`design/options.ts`), as SPSS or
Stata value labels:

- **The value** is stored, compared and exported, unique per question.
  Changing one in a deployed design changes what earlier answers mean; the
  deploy dialog warns.
- **The label** is what coders see (default: the value); it can change freely.
- **The measurement level decides the value type.** Nominal: trimmed,
  non-empty strings (the editor derives them from the label until edited).
  Ordinal and scales: numbers rising in option order (default 1..n).
  Switching between them converts (`convertOptionsLevel`).

**Special answers** (`specials`, on nominal, ordinal, numeric and scale
questions): `[{ kind, label?, value? }]`, each kind (`dont_know`,
`not_applicable`) at most once. They aren't options: shown in a row under
the answers (a scale: per item), chosen by their place: the first with `0`,
the second with `-` (see "Keyboard"). The answer is `{ special: kind }`, with `value` only if the special
answer has a code (nominal: text; otherwise a number, not an option's value
or, for numbers, inside min..max); without one the value is missing. With
`multiple` it is the only answer. Results count it as a category of its own
for nominal questions and leave it out of ordinal and interval agreement;
the download writes the code (or nothing) with a `.special` column.

**Options from data** (`optionsFrom: { from, at? }` on a nominal question,
`design/optionsFrom.ts`): `$unit.<list field>` (its items: words, or
`{ label, value?, color? }`; values from the labels when not given, made
unique) or `$var.<span question>` (an earlier one in the loop: one option
per span, its text as label, its id as value, its label's colour), in one
fixed row at `at` among the question's own options (default after them).
`resolveVariable` makes the options for a unit: the coding screen
(`StudyRunner`), resumed answers (`currentAnswers`) and the server's checks
(`submitUnit`) use it. A `list` unit field (unitFields.ts) is a JSON list
or words with `;` in a CSV.

### Types

| Type       | What                                                             | Stored (`VariableValue`)                   |
| ---------- | ---------------------------------------------------------------- | ------------------------------------------ |
| `nominal`  | pick from categories; `multiple` for several                     | `values: [{ value }]`                      |
| `ordinal`  | pick from ordered options                                        | `values: [{ value }]`                      |
| `numeric`  | a number; `min`, `max`, `step` (default 1), break-point `labels` | `values: [{ value }]`                      |
| `scale`    | `items` rated on the same ordinal `options` (a Likert battery)   | `values: [{ item, value }]`                |
| `swipe`    | swipe a card: 2 or 3 options (left, right, up)                   | `values: [{ value }]`                      |
| `confirm`  | a button                                                         | nothing besides `done`                     |
| `span`     | select text in the unit (loops only)                             | `spans: [{ id, field, value, slices }]`    |
| `relation` | link two spans (loops only)                                      | `relations: [{ id, fromId, toId, value }]` |

Answers hold values, never labels. `validateAnswer` checks them against the
current design (option values, one per scale item, at most one unless
`multiple`, numbers within range and on the `step` grid).

### Layout: fixed and compact

`layout: "auto"` (default) is fixed per question, not per device, so every
coder sees the same form. `resolveLayout` (`design/answerLayout.ts`) picks it
for the smallest phones (~360 px) within half the screen height; the editor
shows what it picks and warns when a chosen layout doesn't fit.

- Nominal and ordinal: `row`, `grid` (`columns`), `flex` (nominal), `compact`
  (ordinal: buttons show values, the selected one its label), `dropdown`.
  Auto nominal: a row for 2-3 short labels, a dropdown from 10 options,
  else 2 columns, 1 column, a dropdown. Auto ordinal: a row for 2-3, else 1 column, else compact.
- Numeric: `buttons` (up to 11 in a row, more in even rows; auto up to 6
  values), `slider` (← → Home End, Shift + Enter), `input` (open ranges).
- Scale: `compact` (a row per item, default) or `grid`. Continue scrolls to
  the first unanswered item.

The shortcut style's keys (by default 1-9, §4 "Keyboard") pick an option;
one answer is given on the first click, several are confirmed with Continue.

**Swiping** (`swipe`, `components/SwipeCard.tsx`): in a loop the unit is
the card (framed only with `card: true`). The coder drags anywhere on the
coding area; past 30% of the width (120 px up), or flung, the card flies off
and that option is the answer. Direction buttons, arrow keys and the
shortcut style's keys work too. Vertical drags still scroll long units (`touch-action: pan-y`).

### Span and relation answers

- Span and relation questions are ordinary steps. `StudyRunner` mounts a
  `SpanAnnotationProvider` per unit; only the active span question's fields
  can select (§3, "Selectable text").
- Spans are stored as character offsets plus the selected text and the
  field. Word mode snaps to words; character mode takes the exact selection.
- Spans may overlap. Clicking a span opens its labels; Backspace or Delete
  removes the last span.
- The keyboard (`SelectableText`, in the field clicked last, else the
  first; the cursor is the span context's, and the arrows go on into the
  next or previous field at the text's ends): the
  arrows move a word cursor (up/down by line, from where the words are on
  screen); Space starts a selection, the arrows extend it, Space ends it
  and focuses the first label button (`data-span-label`). Labels take the
  shortcut style's keys (`useKeyTargets` at editor priority; the menu at
  the selection shows the same keys, `useTargetKeys`). Enter on a labelled
  word opens its spans; Shift + Enter is Done.
- Relations link two spans of earlier span questions of the loop, with one
  of the relation's options, as its `rules` allow (contracts
  `relations.ts`; the server checks them on submit). During a relation
  question `StudyRunner` adds a `RelationAnnotationProvider`; the selectable
  text shows the rules' spans as buttons (`RelationText`): click a start,
  then a destination; with several possible types the answer field asks.
  `RelationArrows` draws the relations as arcs (faint until pointed at,
  then solid with their label; a click opens the relation) in an SVG
  inside the unit's content, positioned against it: it scrolls with the text, and is measured
  again only when the relations change or the content resizes.

### End items

An `end` item ends the session when reached, in a branch or in a coder block
with a condition:
`outcome` `screenout` or `complete`, an optional `message` (a template) and
`redirectUrl` (e.g. a panel's return link; `$var` values URL-encoded).
`StudyManager` calls `POST /end` (in a loop after saving the unit) and shows
the ending (`SessionEnd.tsx`, redirecting after a few seconds). Afterwards
the session refuses units and answers (409 `session_ended`) and a reload
shows the ending (`coder-identity.md` §9). The end screen has **Ask to
delete my answers**, which shows the session's deletion link
(`DeletionLinkDialog.tsx`, `coder-identity.md` §8).

### Questions and instructions

- **Question text** (`variable.question`) is a markdown template. A short
  one-paragraph question (at most 150 characters, `components/questionHeading.ts`)
  shows as a heading.
- **Instructions**: `instruction` (a template: how to apply the question to
  units) and `instructionOpen` (`first` | `practice`) belong to questions in
  a unit loop; questions outside a loop refuse them (put details in the question
  text). A ? button by the question, or the ? key, opens the instruction in
  a dialog (`components/QuestionInstruction.tsx`), with a dot until opened
  once. With `instructionOpen` it opens by itself on the first unit with the
  question, or on practice units (`InstructionOpening.opens`).

### Comments

A question item's `comments: true` lets coders comment on their answer
(`VariableValue.comment`, at most `MAX_COMMENT_LENGTH`); span and relation
questions comment on each span or relation (`SpanAnswer.comment`,
`RelationAnswer.comment`) instead: in the span editor (`SpanEditLabel`)
and the relation list. A comment is saved with the answer; one changed on
an answer already given is saved when the box is left
(`StudyManager.comment`: coder-level answers at once, a unit's in its draft,
a finished unit posted again), without moving on. Exports: a
`<question>.comment` column; span and relation comments in `.json`.

### Display

The Study entry's `display` (`{ theme?: "coder" | "light" | "dark",
answerKeys? }`) reaches coders in the codebook. Layouts are the same for
every coder: `auto` follows the options only (contracts `resolveLayout`).

- `theme: light | dark` overrides the coder's choice (the switch is hidden).
- `answerKeys: { coderQuestions?, unitQuestions? }`: `false` keeps those
  questions to clicking.
- Each coder's display (keys, theme) is recorded when it starts and changes
  (`POST /display`, up to 100 entries in `coder_sessions.display`), in the
  results as a `display` column and `display_changes.csv`.

### Answer feedback

Every answer shows what was chosen (`components/answerFeedback.ts`): the
badge at the bottom of the screen (`KeyChoiceFlash`; with the key when a
key chose it, from `useKeyTargets`), the chosen button pulses once
(`.answer-chosen`), and phones vibrate briefly. Text, spans and relations
show no badge. The question gives its answer `FEEDBACK_MS` (250 ms) later
(`Question.tsx`), takes no second answer meanwhile, and gives none once
it is gone. Swipes don't wait (the card flying off is their feedback).
With `prefers-reduced-motion` there is no animation, vibration or wait.

### Keyboard

One key listener (`keyboard/KeyboardProvider.tsx`, its logic in
`keyboard/keyDown.ts`) and a `KeyController` (`keyboard/controller.ts`)
whose scopes get key presses in turn, by priority: menus (10) over span
editors (5) over answer fields (0) over the base layer (-10); among equals
the latest registered. A scope that uses a key ends it. Text fields, the
leader and held keys are handled once, before the scopes.

- **Held keys.** A key held down chooses once: its repeats are dropped when
  the first press was used by the keyboard, so a held `1` doesn't answer the
  next questions too. When the first press was not used, the repeats are the
  browser's: holding ↓, Space or PageDown scrolls. Presses the browser's
  input method is composing (an IME's Enter) are left alone.
- **Exclusive menus.** While a menu, popover or dialog of the coding screen
  is open (`useMenuKeys`), an exclusive scope at menu priority keeps every
  key it doesn't use from the scopes below: no key answers the question
  behind an open menu. A menu's own keys (the loop panel's number pad) are
  scopes above it.
- **↑ and ↓.** The arrows move focus between the answer targets
  (`data-key-target`) by where they are on screen (`keyboard/focus.ts`).
  With focus outside the targets, ↑ and ↓ first scroll the unit
  (`data-key-scroll`) while it has more to show that way; at its end they
  move to the answers (the chosen one, else the first). An element that
  keeps the arrows for itself is marked `data-keys-own` (selecting text for
  a span).

- Answer fields declare their choices (`useKeyTargets`: groups of targets; a
  scale has a group per item) and get each target's key for its badge.
- A `KeyMapping` (`keyboard/mappings.ts`) decides which key picks which
  target: numbers (default: 1 to 9, or a layout's own keys, the numpad
  layout's `7 8 9 4 5 6 1 2 3`), fast type (each label's shortest unique
  start, id `letters`) or type to filter. Where a mapping can't map a group,
  numbers do. An unknown stored style (one that is gone) is numbers.
  The coder's choice is stored in the browser. The User menu's **Settings**
  in the coding screen's top bar (`studyRunner/userMenu/KeyboardSettings.tsx`)
  lists the shortcuts and holds the shortcut style and "Show shortcut badges".
- The base layer: arrows move focus by screen position, Space/Enter click
  the focused button.
- **Commands** (`keyboard/commands.ts`): Ctrl (or ⌘) + Enter continues an
  answered question, Ctrl + Left/Right go to the previous/next question
  (Alt + arrows too, for Macs where Ctrl + arrows are the system's), Ctrl +
  Space opens the instruction, Ctrl + 0 and Ctrl + `-` (or `.`) choose the
  first and second special answer. In a text field only Ctrl commands are
  dispatched. The screen names ⌘ on a Mac (`keyboard/platform.ts`).
- **Special answers** (`useSpecialKeys`) go by their place: `0` the first,
  `-` the second (shown as `.` in the numpad layout, where it is next to 0;
  both `-` and `.` work everywhere). The plain keys work only with the
  numbers style; the commands always.
- **Command mode** (`keyboard/commandMode.ts`): while Ctrl or ⌘ is held
  (after 300 ms, so Ctrl + C doesn't flash) or after the leader, badges show
  the command keys (↵ ← → ␣ 0 -) instead of the answer keys
  (`ShortcutBadge` with `command`).
- **Browser history** (`studyRunner/browserHistory.ts`, only in the real
  coding screen, never a preview). Each new place (`positionOf`) the coder
  gets to pushes one entry with the same URL, keeping the router's state and
  adding `{ codingStep: n }`; a `Trail` (keys per entry, the one shown) says
  whether an entry is new. The browser's Back/Forward (`popstate`) call the
  screen's own back/forward once per step. The screen's own buttons and keys
  call `history.back()`/`forward()` where an entry is there, so both stay in
  step and no entry is added (a new place after going back replaces the
  entries ahead). On the first question Back leaves the page. After a reload
  only the entries pushed since count.
- **`useFocusAfterBack`** (`keyboard/hooks.ts`). Going back with the
  keyboard asks the controller to focus the answer (`requestFocus`), so the
  coder can change it at once. The question itself takes the request when it
  comes on screen (`Question.tsx` calls the hook, whatever its answer
  field), once it is painted, and focuses the chosen target, else the first.
  A field without targets (a text box) focuses nothing, and the request
  never waits for a later question.
- **The leader key** (`keyboard/leader.ts`): `/`, then one key for a
  command, so every command also works with one hand on the numpad.

  | After `/`  | Command                    | Dispatched as |
  | ---------- | -------------------------- | ------------- |
  | Enter      | continue                   | Ctrl + Enter  |
  | `4` or ←   | the previous question      | Ctrl + ←      |
  | `6` or →   | the next question          | Ctrl + →      |
  | Space      | the question's instruction | Ctrl + Space  |
  | `0`        | the first special answer   | Ctrl + 0      |
  | `-` or `.` | the second special answer  | Ctrl + -      |
  - The leader is the typed character `/`, however the keyboard types it
    (Shift + 7 on a German one), or the physical keys `Slash` and
    `NumpadDivide` whatever they type; never with Ctrl, Alt or ⌘.
  - Digits are read from the physical key (`Digit4`, `Numpad4`), else from
    the character.
  - It waits 3 seconds for its command (`LEADER_TIMEOUT`); after that the
    next key is an ordinary key again. `/` again, Esc, or any key that is no
    command ends it at once; modifier keys (Shift, AltGr, NumLock) don't.
  - Not while typing text, where `/` is a character. In a number's box it
    works: a number has no `/`.
  - While it waits, a hint lists the commands (`KeyChoiceFlash`).

  Commands always work, whatever the answer keys setting.

### Study entry

The design's `session` item (always first, never shown to coders) holds the
URL parameters (§7), the normal end, the public title and the display. Who
codes is the study's, not the design's (`architecture.md` §6.1). The server
reads them when a session starts; the client sees only the values: a URL
parameter's as a design variable, `$var.<name>.value`.

In the editor the public title is edited above the tree
(`SessionHeader.tsx`); the tree's Start row opens the rest
(`SessionItemForm.tsx`): a tab per part, **Display** and, for a crowd (or
a team's design that still has them, an error), **URL parameters** (the
open tab in `session/sessionTab.ts`, shared with the panes). Its JSON is
the open part only (`SessionPartJson.tsx`) and its preview shows what it
means for coders (`SessionPreview.tsx`: the links, what a link must
carry, the screen). In a crowd, each URL parameter has **Use**: a design
variable (`$var.<name>`) or a coder detail, with **Personal data** (on by
default; `coderDetail`, `coder-identity.md` §2). The Start row doesn't say
who the coders are: that is the study's (Settings).

**End**, the tree's last row, edits the normal end
(`session.end`).

## 5. Scripting sandbox: QuickJS

Script conditions and `{{ }}` values are JavaScript expressions run in
**QuickJS** (`quickjs-emscripten-core`, single sync variant). In scope: only
`$unit`, `$var` and `$session`. Each evaluation has a 100 ms deadline and a 1
MB memory limit. A script that is a single reference skips QuickJS. A failing
script counts as false (conditions) or empty (templates).

Why not CEL: thin bindings outside Go, none for R. JavaScript is widely
known, R runs it via `V8`, and plain JS keeps designs reproducible. Simple
conditions don't need an engine at all.

All conditions run in the client; the server never needs those answers to
hand out units.

### References and conditions

One reference syntax everywhere: scripts, templates, texts, conditions,
redirect links (`design/references.ts`).

| Reference                                                                                        | Meaning                                                                                                                                                                                                                                                                                                | Questions                                           |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `$unit.<field>`                                                                                  | a unit field (inside a loop)                                                                                                                                                                                                                                                                           |                                                     |
| `$var.<q>.value`, `.label`                                                                       | the answer; `null` when unanswered                                                                                                                                                                                                                                                                     | single nominal, ordinal, numeric, swipe, experiment |
| `$var.<q>.values`, `.labels`                                                                     | the answers; `[]` when unanswered                                                                                                                                                                                                                                                                      | nominal `multiple`, span, relation                  |
| `$var.<q>.texts`                                                                                 | the selected texts                                                                                                                                                                                                                                                                                     | span                                                |
| `$var.<q>.values`                                                                                | one entry per item, in the items' order: the item's value, or `null` for an item without one (not answered yet, or a special answer without a numeric code). Never shorter than the items, so `values[0]` is always the first item; drop the nulls before averaging (`values.filter(v => v !== null)`) | scale                                               |
| `$var.<q>.items.<item>.value`, `.label`                                                          | one item                                                                                                                                                                                                                                                                                               | scale                                               |
| `$var.<q>.special`, `.items.<item>.special`                                                      | the special answer given (`dont_know`, `not_applicable`), else `null`; helpers also match it (`.is("dont_know")`)                                                                                                                                                                                      | questions with `specials`                           |
| `$var.<q>.answered`                                                                              | answered and not skipped                                                                                                                                                                                                                                                                               | any                                                 |
| `$session.coder`, `.coder_name`, `.participant_id`, `.email`, `.pseudo_id`, `.source`, `.<name>` | the coder's random id, their name, participant id, signed-in address and pseudo-ID, `?source=`, the declared URL parameters (strings; empty when absent)                                                                                                                                               |                                                     |

`.value` on a multiple-answer question (or `.values` on a single one) is a
validation error. Every question is in `$var`, so scripts never throw on an
unanswered one. Names must be literal (`$var[x]` is an error), so validation
can check every reference.

**Helper methods** are called on a question (or scale item); validation
checks the method and its arguments. All are false (`count()`: 0) while
unanswered.

| Question                            | Methods                                           |
| ----------------------------------- | ------------------------------------------------- |
| single (nominal, swipe, experiment) | `is(v)`, `isAny(v1, v2, ...)`                     |
| ordinal, scale items                | also `gt`, `gte`, `lt`, `lte`                     |
| nominal `multiple`                  | `has(v)`, `hasAny(...)`, `hasAll(...)`, `count()` |
| numeric                             | `eq`, `gt`, `gte`, `lt`, `lte`, `between(a, b)`   |
| span, relation                      | `has(v)`, `count()`                               |

They compare values, never labels; `is(2)` matches the value `"2"`
(`sameValue`). `applyHelper` is the TypeScript implementation,
`HELPER_PRELUDE` the same inside QuickJS (a test checks they agree).
A crowd's coder's group in a group set, `$coder.groups.<set>`, is one
answer too (`value`, `label`, `is`, `isAny`); the client gets the groups
with the coder's units (`GET /loop/:loop/next`, `groups`) and adds them
to the session's values.

A **condition** (`design/condition.ts`) is a script; truthy = holds:

```yaml
condition:
  script: $var.topics.has("sports") && ($var.edu.gte(3) || !$var.consent.answered)
```

- **Simple**: only helper calls, `.answered`, `true`, `false`, `&&`, `||`,
  `!`, parentheses and `count()` comparisons. Parsed and evaluated in
  TypeScript (`parseSimpleCondition`, `evaluateSimpleCondition`).
- **Advanced**: anything else, run in QuickJS.

A branch's condition (required) hides its children when false, showing
its `elseChildren` instead, if any. A unit loop's condition decides whether the coder gets the loop at
all; it can only use coder-level answers before the loop, not `$unit`.

**Validation** (`validateDesignItems`) walks the design in order and checks
every reference: the question exists and comes earlier (not inside the
condition's own children, not in another loop); the property or method fits
its type; `$unit` and snippets only inside a loop (unknown snippets are
errors, unknown `$unit` fields warnings once the study has units); redirect
URLs only use earlier coder-level `$var` and declared `$session` names; span
fields are shown as plain text. In simple conditions helper arguments must be
option values (numeric: within range). Script syntax is checked in the editor.

## 6. Recomputation and caching

No hand-maintained trigger graph: one recompute pass with per-slot
memoization.

- `codebook/dependencies.ts`: `extractDependencies` reads which references a
  script uses and their current values (exact, since names are literal).
- `codebook/expressionCache.ts`: `ExpressionCache.evaluate(key, script,
scope)` re-runs QuickJS only when the script or one of those values
  changed.
- `StudyManager` owns one cache per session; changing units needs no
  invalidation.

## 7. Admin UI

`components/admin/AdminApp.tsx` is a shell with the study's pages: Overview, Units, Questions
(the design editor; its id and URL are `Design` and `/design`), Coders, Deploy (the deploy, and the
deploy history on its History tab), Results, Settings. It uses a `ResearcherApi`
(`api/httpResearcherApi.ts`).

**Where things are.** A component per file; a page's parts are in a folder
named after it, next to the page's own file. Logic without React is in
`lib/admin/` (downloads, uploads, queries) and `lib/design/` (the draft,
versions, the backup), each with its tests.

| Folder under `components/admin/`                                              | Holds                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `study/`                                                                      | A study's shell: `StudyAdminView.tsx` (loads the study; "doesn't exist, or no access" for a 404), `StudyHeader.tsx` (with **Deploy changes**), `DraftToast.tsx`, `PresenceIndicator.tsx`, `StudyPage.tsx`, `useSaveBeforeLeaving.ts`                                                                                                                                     |
| `studyList/`                                                                  | The studies list's cards (with the study's kind, and a row menu: **Copy…**, **Delete…**), the create menu and dialog (`CreateStudyDialog.tsx`, `KindChoice.tsx`), `CopyStudyDialog.tsx`, `DeleteStudyDialog.tsx`                                                                                                                                                                                                                                                |
| `account/`                                                                    | `ResearcherGate.tsx`, `AccountMenu.tsx`, `ResearcherAccess.tsx`, `DeleteAccountDialog.tsx`                                                                                                                                                                                                                                   |
| `server/`                                                                     | The server admin page, a tab per file (`UsersTab.tsx`, `PlansTab.tsx`, `RequestsTab.tsx`, `StudiesTab.tsx`)                                                                                                                                                                                                                  |
| `designEditor/`                                                               | The editor's parts: `useDesignDraft.ts` (the draft, saving, the backup), `EditorToolbar.tsx`, `LiveUpdateBanner.tsx`, `TreePanel.tsx`, `ItemPanel.tsx`, `ItemPreview.tsx`, `ItemJsonEditor.tsx`, `SessionHeader.tsx`, `NewLoopDialog.tsx` (after adding a unit loop: its layout, or a link to Units when the study has none) |
| `designTree/`, `itemForm/`, `variableType/`, `unitLoop/`, `session/`          | The tree's rows, and the forms of an item, a question type, a unit loop and the Study entry                                                                                                                                                                                                                                  |
| `jsonEditor/`                                                                 | Monaco: the JSON and template editors and their setup                                                                                                                                                                                                                                                                        |
| `units/`, `units/upload/`                                                     | The Units page; the CSV upload (`UploadUnits.tsx`, `CsvUnitsForm.tsx`, `ColumnsTable.tsx`, `UploadChoices.tsx`, `useCsvMapping.ts`)                                                                                                                                                                                          |
| `deploy/`, `links/`, `coders/`, `results/`, `overview/`, `preview/`, `guide/` | The parts of those pages                                                                                                                                                                                                                                                                                                     |

**Live updates** (`architecture.md` §8.5). `useStudyEvents` (`admin/studyEvents.ts`),
used once by `StudyAdminView`, follows the study's event stream
(`GET /study/:studyId/events`) and asks again, with `invalidateQueries`, for
what each event says changed: `invalidateStudyTopics` in `admin/queries.ts`
maps a topic to the query keys that show it, next to `keys`. The Results
page's views are only marked stale (costly; its Refresh stays). After a
reconnect it asks again for all of the study (events may have been missed).
It reads the stream with `fetch` (`ResearcherApi.openStudyEvents`), not
`EventSource`, so the request carries the client's headers: `x-annotinder`
for the session cookie, and development mode's `x-dev-role`. It connects
again after the server's `retry:` hint, doubling per failure up to a minute,
and stops when the server refuses (no access, logged out). No page polls:
the 10 s and 30 s refreshes of the sessions, coders, links and overview are
gone. The design editor keeps its draft in its own state
(`useDesignDraft`): a version saved elsewhere replaces what it shows only
while it has no unsaved edits (`withNewer` in `design/draft.ts`); with edits,
saving finds the conflict as before (409 `design_conflict`). Either way the
draft's `newer` says so, and `designEditor/LiveUpdateBanner.tsx` shows it at
the top of the editor at once: with edits "Anna saved a newer version at
10:42. Your unsaved changes are kept; when you save you choose whose to
keep." (until saved; undoing the edits takes the newer version), without
"Updated with Anna's changes from 10:42" (dismissible). The name is the
version's `updatedBy`, else "Someone". A version just like the draft (the
editor's own save arriving first) is no news. Forms (Settings) start from
what was loaded and keep what is typed.

**Presence** (`architecture.md` §8.5; `admin/presence.ts`).
`usePresenceHeartbeat`, in `StudyAdminView`, sends the open page (the
`TabId`, contracts `STUDY_PAGE_IDS`) and the browser tab's id (random, per
page load) with `reportPresence`: when the page
opens or changes, and on the user's input (`useOnActivity` in
`hooks/useReportActivity.ts`, the activity report's events) at most every
45 s; reading without input for 90 s ends it. Leaving the study's pages, or
`pagehide`, sends `leavePresence` (a `keepalive` fetch). `useStudyEvents`
keeps the stream's `presence` events per study for `useStudyPresence`.
`study/PresenceIndicator.tsx`, in the header next to the guide, shows the
others (the server leaves yourself out) as "Anna · Questions" chips, up to
three and "+n", with a tooltip "Anna Smith is active · Questions, since
10:42"; the editor's banner adds "Anna is also on the Questions page" (a
page's name: `admin/tabs.ts` `pageLabel`). Wording:
`admin/liveText.ts`.

**Questions in the app's own dialog.** The client never uses the
browser's `confirm()`, `alert()` or `prompt()`. `ConfirmProvider`
(`components/ui/confirm-dialog.tsx`, around the routes in `App.tsx`) shows
one `ConfirmDialog` at a time; a component asks with `useConfirm()`
(`lib/hooks/useConfirm.ts`): `if (!(await confirm({ title, text,
confirmLabel, destructive })) ) return;`. Closing the dialog cancels;
`cancelLabel: null` makes it a message with one button.

**Lists** (`components/lists/`). Every list with actions works the same:

- **One item**: a "⋯" button on its row (`RowMenu.tsx`, on Radix's
  dropdown menu, `components/ui/dropdown-menu.tsx`). Right-click on the row
  opens the same menu, and so do the context menu key and Shift+F10 on
  the focused row (rows take focus). On a touch screen a long press opens
  it, in a list without selection (`useRowMenu.ts`, `useLongPress.ts`:
  half a second, a moving finger scrolls instead). The menu is for that one
  item, opened by a right-click or long press where that was (`point`:
  the menu hangs from an anchor of no size, over the button or at the
  point). Its entries may have a group (a heading, groups apart by a
  line), be `inline` (a group's actions as icon buttons on one line, e.g.
  Move ↑ ↓) and open a submenu (`listAction.ts` `ListSubmenu`). In a text box of the
  row, a right-click, Shift+F10 and a long press are the box's own (copy,
  paste, selecting text).
- **Selection** (`useSelection.ts`), one of two kinds:
  - checkboxes (the default; coders, units, options): a checkbox per row
    (`SelectBox.tsx`) and one above the list for all or none (of the page
    shown, in a paged list; the selection keeps the items of other pages).
    Shift-click on a checkbox selects the range from the last one clicked.
    A click on the row is the row's own: no Ctrl or Shift selecting there.
  - no checkboxes (`byClick`, the design tree): Shift-click on a row
    selects the range, Ctrl- or Cmd-click adds or removes one; on the
    row's own button (an item's name that opens it) too
    (`selectByClick`). The list marks the selected rows itself.

  In both, on a touch screen a long press starts selecting (`useRowMenu`'s
  `onLongPress`), then a tap adds or removes. Escape clears. While items are
  selected, `SelectionBar.tsx` above the list says how many and has the
  actions for all of them (and what an action needs besides a button, such
  as the set to put units in), and an × to clear. It is one line, and
  keeps its room while nothing is selected, so the list never shifts. The
  selection stays after an action; items that leave the list leave it.
- **Moving**, where order matters (`moving.ts`, `DragHandle.tsx`): a drag
  handle (the browser's own drag and drop, with the list's own data type,
  as the layout designer does; `useDragMove` takes the places an item may
  go; on a touch screen the handle is left out), and **Move up** and **Move
  down** in the row's menu (`moveActions`) for the keyboard and phones.
  A row's mark stays while the pointer crosses its own parts; with
  `listProps` on the element around the rows (the design tree) it also
  stays in the gaps between rows, a drop there goes to the marked row,
  and it clears when the pointer leaves the list (counted enters and
  leaves: browsers don't always say where a drag went).

The lists: the Coders table (`coders/CodersTable.tsx`), the design tree
(`DesignTreeView.tsx`), the options of a question (`OptionsEditor.tsx`),
and the units (`units/UnitsList.tsx`). The study's one link has a row
menu of its own (`RowMenu`, at the top of Coders).

An action (`listAction.ts`, `ListAction`) is a label, an optional icon,
whether it is off, and whether it deletes (red); the same action list fills
the menu and the bar. A label ends in "…" when a dialog asks first.

`ConfirmDeletionDialog.tsx` is the one dialog for deletions that can't be
undone (a study, an account): it says what goes and asks to type its name or
email address, which the request carries as `confirm` (`admin/confirmDeletion.ts`).

- **Login**: `account/ResearcherGate.tsx` shows a login screen unless logged
  in (with the previous provider while the server changes providers, and a
  banner asking to link the new login). `account/AccountMenu.tsx`: email (an
  orange shield when the login had no second factor), **Account settings**
  (the provider's account page), **Sessions and API keys**, **Connections**, theme,
  **Delete account**, log out (then on to the login provider to end its
  session too, when the server answers with where: `afterLogout.ts`). On a
  development server, development headers
  replace the login.
- **Connections** (`account/ConnectionsPage.tsx`, `ConnectionRow.tsx`,
  `/research/connections`; `GET /me/connections`): the users the
  researcher did team studies with (`coder-identity.md` §5): name and
  address where visible, else "User <id>", the studies shared now,
  _researcher_, and the researcher's own tags (add with Enter, remove with
  ×; `PUT /me/connections/:userId/tags`), with a search box and the tags as
  filter chips.
- **Sessions and API keys** (`account/SessionsPage.tsx`,
  `/research/sessions`, a page of the researcher UI): the browsers the
  user is logged in on (`account/LoginSessions.tsx`: the browser, the
  address it logged in from, when it started and was last active, a second
  factor, **This browser**), each with **End** but this one, **End all other
  sessions**, and a link to the provider's account settings; then their API
  keys (`account/ApiKeysSection.tsx`: creating and revoking are sensitive
  actions, below; each key's activity of the last 7 days as a bar per
  day and in words, "Used on 5 of the last 7 days · 1,240 requests, 12
  writes", `account/KeyUsage.tsx`, and the address it was last used from);
  then **Recent account activity** (`account/AccountActivity.tsx`, `GET
/me/activity`): the security log of the last 90 days in plain words
  ("Logged in · Firefox on Linux · with second factor · 145.1.2.3", "API key
  'laptop R' made", "Study 'X' exported"; `admin/logText.ts`; an event the
  client doesn't know by its name), 20 at a time with **Show more**.
- **The login session** ends without activity (`security.md` §1, "The
  session"). While logged in, `ResearcherGate` reports the user's typing,
  clicks and scrolling to the server at most every 5 minutes
  (`hooks/useReportActivity.ts`, `POST /auth/activity`). When a request
  with the session cookie is refused (401), `HttpResearcherApi` tells its
  listeners (`onLoginEnded`), and `ResearcherGate` shows a banner with
  **Log in again** above the page, which stays as it is: unsaved design
  edits stay in the editor and in their backup, which the researcher UI
  offers after the login (below, "Backup, per study").
- **Deleting an account** (`account/DeleteAccountDialog.tsx`,
  `docs/accounts.md` §5): asks the server what would go
  (`GET /me/deletion`), then either lists what keeps the account (a shared
  study the user owns, a study whose only ADMIN they are, being the server's
  only admin, each with what to do first) or lists the studies deleted with
  it and asks to type the email address. Admins delete a registered user the
  same way from the Users tab.
- **Sensitive actions**: on 403 `step_up_required` the API client
  (`HttpResearcherApi`) tells `ResearcherGate`, which opens
  `account/StepUpDialog.tsx`: **Sign in again** sends the browser to log
  in again (`/auth/login?stepUp=1`) and back to the same page; then the
  researcher does the action again. An internal error (500) shows with its request id
  ("Internal error (request id …)"), to report to the server's operator.
- **Accounts**: only researchers create studies; `account/ResearcherAccess.tsx`
  handles requests to become one. Admins get the server admin page
  (`server/ServerAdmin.tsx`, a tab per file in `server/`: warnings, users,
  plans, registration, studies, log; `docs/accounts.md`). The users,
  studies and log are read a page at a time with a search box
  (`useAdminList` in `server/shared.ts`: an infinite query per search,
  `q` and `after`, keeping the items found before while a new search
  loads; **Show more** reads the next page). **Add user** gives an email
  address a role at its first login; no email is sent.
- **The consent page** (`pages/ConnectPage.tsx`, `/research/connect?request=<id>`,
  `docs/api/mcp.md`): an OAuth client (an AI assistant for an MCP key, the
  R or Python package or another application for an API key) asks to work
  in the researcher's studies. The page loads the request
  (`getOAuthRequest`). For every client it first shows the request's
  `confirmation` (`pages/ConnectConfirmation.tsx`:
  the server's message and checkbox; **Continue** once ticked; the tick is
  kept in sessionStorage for that request, so it survives the step-up, and
  **Allow** sends `confirmed`). Then it asks to confirm it's them when
  sensitive actions don't work now (a step-up login that comes back to
  this page). `pages/ConnectClient.tsx` shows who the client is: its
  name (and for a known client its logo), who vouches for it ("Published
  by" a metadata document's host, or "unverified (registered by itself)"),
  and where the browser goes back to. The
  researcher ticks the scopes (at most those asked for; `coders:details`
  only for an API key that asked for it, unticked, with a warning), the
  studies (all, or some) and the lifetime (30 or 90 days), and **Allow**s
  or **Deny**s; either way the browser goes back to the client.
- **From a file** (`ImportStudyDialog.tsx`): a study export (its manifest is
  read in the browser, then `POST /study/import`, with or without coders) or a
  design file (sent as a recipe, `docs/examples.md`). Export is in the study's
  Settings (`docs/hosting.md` "Moving a study"). A researcher's first study
  (empty, from an example or a file) asks whether to take the guide.
- **Guide** (`guide/`): a dialog over the study's pages, like the help: a
  menu of sections and their steps beside the open step, at a fixed height.
  It is a slideshow that builds a sample study, a news headlines study, step
  by step, in sections: a simple study where coders sign in, the same study
  with a public link, useful features and advanced layouts. Each step is a title, a few lines of text and, below them, a
  real page of the sample study in that step's state, with the part it is
  about outlined. Next and Back go through all steps in order. The
  header's **Guide** opens the step last open in this session if it is
  about the same page, else the first step about the page (none: the
  first step). After a first study, `GuidePrompt.tsx` asks (yes or no, it
  can't be dismissed otherwise).

  **Its content is Markdown**, a file per section in `guide/content/`
  (`intro.md`, `crowd.md`, `features.md`, `layouts.md`), read
  by `parseGuide.ts` into the sections and steps (`guideSteps.ts`). To
  change the guide, edit these files; `guide.test.ts` checks them (below).
  A file looks like this:

  ```markdown
  ---
  title: A simple study where coders sign in
  order: 1
  ---

  ## Ask about each unit {#topic}

  <!-- page: Design, state: topic, select: topic, mark: item-preview -->

  Add a question inside the loop: coders answer it for every unit.
  ```

  - The front matter: the section's `title` in the menu and its `order`
    among the sections. Text before the first heading is ignored.
  - `## Title {#id}` starts a step. The id is unique in the whole guide; the
    app opens some steps by it (`openGuide("Coders", "who-codes")`), so keep
    the ids of existing steps. Steps show in the file's order.
  - The first line under the heading may be an HTML comment with what the
    step shows; without it the step is text only.
    - `page`: `Overview`, `Units`, `Design`, `Coders`, `Deploy`,
      `Results` (the answers per question), `Download`, or a page coders
      see: `Coding` (the coding screen, run in memory, so it can be used),
      `Continue` (its "Continue on another device" panel) or `Finished`
      (the end of the study).
    - `state`: the sample study after a step of the tutorial
      (`sampleStudy.ts`, `SAMPLE_STATES`, each state built on an earlier
      one): `start` (a team), `units`, `loop`, `topic`, `sets`,
      `coder-column`, `deployed`, `coded`; for a crowd `crowd-age`,
      `crowd`, `crowd-groups`, `crowd-queue`, `crowd-deployed`,
      `crowd-coded`; then the features' and layouts'
      states (`screening`, `comments`, `highlights`, `spans`, ...).
    - `mark`: the `data-guide` name of the element outlined (`tree`,
      `item-form`, `item-preview`, `upload-units`, `who-codes`,
      `distribution`, `divide-numbers`, `assign-units`, `unit-groups`,
      `create-set`, `coders-table`, `deploy`, `links`, `recruiter`,
      `download`, ...).
    - `select` (with `page: Design`): the item selected, by name or by its
      fixed key (`loop`, `layout`, `screening`).
  - The rest is the step's text, in Markdown as the help topics have it
    (rendered by the help's `HelpMarkdown.tsx`), with links to help topics
    by their file name. Keep a step to a few short lines: the picture does
    the work.

  `guide.test.ts` fails with what is wrong and where when a file doesn't
  parse, an id is used twice, a `select` names no item of the sample study
  in that state, or a link names no help topic. It also lists the sections
  and step ids in order: update that list when adding, removing or moving a
  step. `GuideSample.dom.test.tsx` draws every step's picture and checks its
  marked element is there.

  **The pictures** (`GuideSample.tsx`) are the real pages, drawn from an
  in-memory API for the step's state (`sampleClient.ts`: it answers from
  the state, and refuses writes), each state with its own query cache. They
  are inert (nothing can be clicked or focused), drawn at a laptop's width
  and scaled to fit, never larger. The coding screen (`SampleCoding.tsx`)
  is the real `CodingScreen` on `studyManager/fakeCoderServer.ts`, with the
  units of one coder; nothing is stored. A new page for the pictures is a
  name in `parseGuide.ts` (`GUIDE_PAGES`), its width in `GuideSample.tsx`
  and what it draws there.

- **Who the coders are and how they get units**: the study's, not the
  design's. Making a study (`studyList/CreateStudyDialog.tsx`) asks its
  name, whether its coders are **A team** or **A crowd**
  (`studyList/KindChoice.tsx`, saying it can't change later) and **Extra
  security for sensitive actions**. Copying a study
  (`studyList/CopyStudyDialog.tsx`, from a study's row menu in the studies
  list) asks what to copy (**The design (its latest version)**, **The
  units**), then the same dialog without the security box
  (`POST /study/:id/copy`). Importing a design file asks the kind too,
  unless the file says it (`ImportStudyDialog.tsx`). Pages that show it
  (Coders, the overview, Settings, the design tree's Start row) read the
  study's `kind` (`admin/studyKind.ts`).
- **Words**: the editor, the help and the guide name the items
  differently from the design format (`designTree/itemTypes.ts`,
  `ITEM_TYPES` and `itemTypeText`; the glossary has the table): a unit
  loop is a **Unit block** ("Ask questions about each unit"), a coder block
  a **Coder block** ("Ask survey questions and assign coders to groups"), a
  question outside one a **Survey question** and inside one an
  **Annotation question**, a branch **If/else branch**, an
  experiment **Random groups**, an end item **End here**, a layout item
  **How the unit looks**, a stop item **Stop unit if**, overlap units
  **Units everyone codes**. Messages
  shown to researchers (contracts validation and deploy issues) use the
  editor's names.
- **Tree** (`DesignTreeView.tsx`, `designTree/`): the top level holds
  coder blocks and unit loops; a coder block holds questions, experiments,
  `branch`es and end items (an end item only in a branch: the tree offers
  it nowhere else, and validation says "“End here” goes inside “Only for
  some coders”: directly in a block it ends every coder's session"), and
  validation refuses a loop
  inside a block or a branch. Moving keeps blocks at the top level and
  everything else in a block (`canMoveItemTo`): an item moves within its
  block or into another block of the same kind, a block moves whole, a
  branch with its items. A branch has a `condition` (required: a new one's script is
  empty, which validation flags until set), an optional `label`,
  `children` and optional `elseChildren`. Each block is a card
  (`designTree/TreeList.tsx`, `BlockCard`) that folds; its row shows a
  summary (`designTree/blockSummary.ts`: "2 survey questions · Random
  groups (2)", "Normal and practice units · 1 question · 6 units", "No
  units yet"). A study opens with its blocks folded; selecting an item
  opens its block; which blocks are open is kept in sessionStorage per
  study (`designTree/useBlockFolds.ts`,
  `annotinder:design-open-blocks:<studyId>`, a loop by its id, a coder
  block by its place). A branch lines up with the items around
  it, its items one step in (the last one's twig ends its line); its else
  items follow under an "ELSE" row on the branch's line (one step out
  from them), as far in as its own items. A branch's row shows a bold "IF"
  keyword (`ItemLabel.tsx` `Keyword`; the else row "ELSE" the same),
  its label and/or its condition, else "If/else branch"; questions aren't
  numbered. The else part shows once the branch has one, also empty (a
  saved `elseChildren: []`): its form's **Else** switch begins it, and
  ends it while it is empty (`ConditionFields.tsx`). Adding is in each
  row's menu (`designTree/rowMenuEntries.ts`), the types allowed right
  there (`insertableTypesAt`: in a coder block question, experiment,
  branch; in a branch also end; in a loop question, layout, branch, and
  directly in it stop and experiment; at the top level the blocks), the
  insertion line shown while one is highlighted: **Add inside** an item
  that holds items (a block, a branch before its else part, the
  "ELSE" row, the Start row's blocks); next to it **Add below**, each
  type with an ↑ button at its line's end that adds it above instead
  (`ListAction.alt`; "Insert above" at the heading's end); on a block
  **New block below** (↑ the same) instead, apart (a line between). A
  unit block's items fork off its line at a repeat knot, right into the
  first item (`LoopItems`; rails `loop` and `start`). With no blocks yet, `EmptyDesign` below the
  tree explains the two kinds and how to add one from the Start row's
  menu (deliberately no button that adds it: doing it shows how). A layout item's row shows "How the unit looks", or its label,
  in the loop's colour. The Start row opens the Study entry (§4); its last
  row, **End**.
- **Design editor**: edits the whole design in memory, validated with
  `validateDesignItems`, saved as a whole.
  - **Visual**: the tree, and the selected item as a form, as JSON
    (`ItemJsonEditor.tsx`) or as a preview (`ItemPreview.tsx`: a loop with the
    study's units, a picker for the question on screen, answer pickers for
    `::: if`). On screens at least 1500 px wide the preview is a third column.
    Branches, loops and layout items have no name; loops show their label or
    "Unit block", layout items their label or "How the unit looks".
    The tree is a list as **Lists** (§7) describes, without checkboxes
    (`useSelection`'s `byClick`): Ctrl/Cmd-click, Shift-click and Space
    on a focused row select; a selected row is marked (tinted, a bar on
    its left; the items inside it lighter); a plain click on an item, a
    click on the tree's empty space and Escape clear. An item's menu:
    **Move** first (up and down on one line, past the item before or after
    it at its own level, `levelMoves`), then **Add inside**, **Add
    below** / above (on a block **New block** below / above), and
    **Delete…**; the
    selected items (a selected container brings its children,
    `topmostSelected`) have **Delete…** in the bar above the tree. Moving
    further is by drag and drop: an item dragged by its handle (on the
    far left of its row, in a column every row of an editable tree holds,
    `Rails`, so the lines line up) onto
    another takes that one's place (`dropPosition`), shown by the
    insertion line; onto a block, an "ELSE" row or the lower half of
    a branch's row it goes inside at the end, as the menu's **Add inside**
    adds (`dropInto`, the row marked; a branch's upper half: above
    it; so the last item of a branch at the end of its block can go out
    to the block's end). A block's handle is another icon in
    the primary colour (blocks move only among blocks). Where it may go:
    `canMoveItemTo` (within its block or into a block of the same kind;
    blocks whole). Deleting asks "…and
    everything inside?" only when a deleted item holds items.
  - **JSON**: the whole design (`DesignJsonEditor.tsx`), in Monaco (loaded
    with the editor) with completion and checks from the design's JSON Schema
    (`designJsonSchema`). JSON, not YAML: no indentation to get right.
  - Both JSON views apply an edit once it parses to items the tree can show;
    until then "Not applied" says why.

  Saving and safety:
  - **Save** works with issues (work in progress); previewing and deploying
    need a valid design. The toolbar counts errors and warnings.
  - **Conflicts** (`design/draft.ts` `saveRequest`, `conflictOf`). Two ways
    someone else can be ahead of a save, with one dialog for both ("Someone
    else saved a draft": who, and when):
    - they saved the same draft: the save carries the `revision` the edits
      are based on, and the server answers 409 `design_conflict`;
    - they made a new draft while the open version was being edited (a
      colleague, or an upload in another tab that added a field; `design/versions.ts`
      `draftMadeMeanwhile`). The edits stay on the version they were made on
      (it is pinned), and the client asks before sending anything.

    The dialog offers **Save mine over theirs** (the save is sent without a
    revision, or onto the newer draft: their changes are replaced) or
    **Discard mine, load theirs** (after a confirm: loads the saved draft,
    clears the backup). Closing it keeps the edits unsaved.

  - **Undo/redo**: the last 100 steps (edits less than a second apart are one
    step).
  - Items with unsaved changes have a dot; **Revert** reverts one item or all.
  - A draft is deleted only from the versions dialog.
  - **Backup, per study** (`design/localBackup.ts`). Unsaved edits are copied
    to localStorage a second after each change, under
    `annotinder:design-backup:<studyId>`: the edited items, the items as
    last saved, the version and the revision they are based on, and the
    time. One backup per study, so edits in two studies (two tabs) don't
    overwrite each other.
    - It is cleared when the edits are saved, undone or discarded, and
      when the draft is deleted. An open editor clears only a backup that is
      its own (one it wrote, or the one it started from, `backupKeeper`): an
      earlier session's backup that is still on offer stays.
    - After the browser was closed, or a new login (the session had ended,
      or a step-up), the researcher UI offers the latest
      backup in a banner (`BackupBanner.tsx`: the study, and when):
      **Continue editing** opens that study's design with the edits,
      **Discard** throws them away after a confirm.
    - Continued on the version they were made on, the edits are as they were
      left (same changed marks, same revision for the conflict check). If
      another version is current by then (a draft was made or deployed
      since), they become edits of that one (`startDraft`).
    - Too large for localStorage, or storage unavailable (private mode):
      there is no backup, and an outdated one is removed.

- **Unit blocks** (`UnitLoopForm.tsx`): besides its label and condition
  (`itemForm/ConditionFields.tsx` `BlockConditionField`, as for a coder
  block), the block's form holds "Units" (`unitLoop/UnitsEditor.tsx`):
  before the study has units, "No units yet" with the way to the Units
  page; then what a coder gets in one line (the study's distribution from
  the draft in Settings, narrowed by the groups that get units before the
  block, all of them; `design/assignment.ts` `shareSummary`), the kinds of
  units the study has (`unitLoop/UnitKinds.tsx`, `design/unitKinds.ts`:
  normal, units everyone codes, practice, check; each ticked unless the
  block leaves it out, the test kinds with their placement, practice and
  check with their checks, `unitLoop/TestChecks.tsx`: per question the
  column with its right answers, for practice a message template, "Write
  check answers…") and the **Part** (a value of
  `part_set`; off without a part set, with "Split into parts…",
  `units/divide/SplitIntoPartsButton.tsx`). How coders
  get units is the study's (Settings), not the block's. Folded below
  (`FoldedSection` in `unitLoop/Section.tsx`): "Order" (`architecture.md`
  §6.2).
- **Experiments** (`variableType/RandomConditionFields.tsx`): assigned at
  random or balanced; optionally a URL parameter (one with values, from the
  Study entry) sets the condition instead, and a coder whose link doesn't
  carry it is drawn; the groups (`variableType/ConditionsEditor.tsx`: a value
  each, with a random draw also a weight, default 1, always listed); a
  line says what a link does. Random groups never select units: a crowd's
  group sets do (Coders page).
- **Layout items** (`unitLoop/LayoutForm.tsx`, opened by selecting the
  item): a simple form (title, byline, body; the units' fields with `id`
  and `test_set`, none while the study has no units) or **Advanced**: the
  template in Monaco
  (`jsonEditor/MonacoTemplate.tsx`) with highlighting and completions after
  `$`, `[[`, `::` and `:::`, and the snippets. A code lens above each
  `::: if` shows the condition in words and opens the rules editor. An Insert
  menu (`TemplateInsertMenu.tsx`) writes fields, snippets, "Show if…", "Show
  from…", styles and an HTML block. The layout's `style` is only in the JSON
  views.
- **Help** (`lib/help/`): one markdown file per topic in `help/topics/`
  (front matter `title`, `section`, `order`, `summary`), shown in one
  `HelpDialog`; `openHelp("topic#heading")` opens it. Help icons are one
  component, `HelpButton`: the icon opens a short popover (its own text, or
  the topic's title and summary), which ends with **More in help** when it
  has a topic; `HelpLink` is a link in a sentence that opens a topic. Code blocks in the
  language `example` are live, editable template examples. A test checks
  front matter, links, the topics the UI opens, and every example. The
  Markdown itself is rendered by `HelpMarkdown.tsx` (the guide's steps use
  it too); `topicText.ts` reads front matter and links without loading the
  topics.
- **Versions and deploying** (`design/versions.ts`): _live_ is the deployed
  version (frozen), _draft_ the latest if not frozen, _history_ the rest
  (read only, restorable as the draft). Editing the live version saves a new
  draft. The editor only saves; **Deploy** (`DeployPage.tsx`,
  `DeployPanel.tsx`; `PUT /deployment`) deploys the saved draft, the draft
  units and sets and the draft of how coders get units. Only the questions
  have version numbers ("Questions v3", never a bare "Version 3"); deploys
  are numbered on their own (#5). A later deploy says first which parts
  changed (and, with more than one, that each can be unchecked), then
  lists only those, each with a checkbox (`deploy/DesignToDeploy.tsx`,
  `UnitsToDeploy.tsx` with `DistributionToDeploy`; `distribution: false`
  keeps the deployed one); the first deploy lists none, everything goes.
  For the questions it lists changes against the live version (`design/diff.ts`), takes a version note, and shows
  the server's errors and warnings (reopened units, removed option values,
  changed types). With a set per coder it also says, before deploying, which
  coders lack an email address (`coders/CoderSetChecks.tsx`), and how many
  units have no coder (`coders/UnassignedNotice.tsx`), with the way to the
  Coders page. The first deploy asks when coders'
  sessions close (`deploy/FirstDeploySettings.tsx`), and recommends by
  who the coders are: keeping the session open for a team, three hours
  for a crowd. Once deployed, the page's second tab, History, has the
  deploys as a table (`DeployHistory.tsx`): number, when, what changed
  (a tag per part: Questions v2, Units: 3 added, How coders get units;
  #1 is "First deploy"), the questions' note, who and on which release. Coders switch to the new version on their next
  request (§2). Once live, under "The study is live", how coders join
  (`deploy/HowCodersJoin.tsx`), by who they are: a crowd's "Share this
  link", with the participant id and required URL parameters it must
  carry (or "no id needed"); a team's Code page or the link, or with
  sign-up anyone with the link (at the domain); with **More on the Coders
  page**. After later deploys, only the link with **Copy link**.
  While a deployed study has pending changes (`admin/deployState.ts`), the
  menu's Deploy button is a filled **Deploy changes**, with a red dot
  when the deploy check blocks them (no tooltip: the Deploy page lists
  them and what blocks them). No banner: the first time in a browser session that a change
  waits, a toast says "Saved as draft. Deploy to apply."
  (`study/DraftToast.tsx`).
- **Question forms** (`VariableTypeForm.tsx` picks the form per type in
  `variableType/`; `ItemForm.tsx`, with end items, stop items
  (`StopItemFields.tsx`: first its scope, for whom and in which unit
  blocks, then rules over the loop's questions above it, then its reason;
  offered directly in a unit block only)
  and loop-question fields in `itemForm/`): the options editor
  (`OptionsEditor.tsx`: label, value, colour, order; ordinal values renumber
  unless "Custom values"; a list as **Lists**, §7, describes: an option's
  menu has Move up, Move down and Remove, the bar removes the selected
  options; options have no ids, so the selection is by place and clears
  when options move or go; the options from data row has its own menu:
  Move up, Move down, Remove), special answers (a "+ Add special option" menu next to "+ Add option", rows under the options: `specialAnswers/`; `variableType/SpecialAnswersFields.tsx` where there are no options), `multiple`, a layout select whose `auto` entry
  names its choice, numeric range, step and labels. Switching nominal ↔
  ordinal keeps the options. A branch's or block's condition
  ("Only show these items if…", always there for a branch; for a block
  optional, "Only for some coders: give coders this block if…") uses
  `ConditionEditor.tsx`:
  **Rules | Script** over the same script. Rules are a flat list joined by
  all "and" or all "or" (`design/conditionRules.ts`); a row that no longer
  fits its question stays and says why. Other scripts open in script mode with
  a cheat sheet and a syntax check.
- **Units** (`units/`): CSV upload (`units/upload/UploadUnits.tsx`, own parser
  `admin/csv.ts`, the mapping in `admin/uploadUnits.ts`): pick the id column
  (`idColumnOf` picks `id`, `externalid` or `external_id`; **Make random ids**
  adds an `id` column of random ids), which columns to upload as which field,
  and their types (inferred and checked, `inferFieldType`). A column of
  JSON objects is a set column (type `set`, `admin/csv.ts`): its cells
  (contracts `parseSetCell`) go in the units' `sets`, never in their data,
  and it must be a set column the study can have (`setColumnChoices`).
  The parser reads commas, or semicolons when the first line has semicolons
  and no comma, and says what the researcher should know about how the file
  was read (`hints`: read as semicolons, a quote never closed, rows with
  more or fewer cells than the first line). When the server refuses the
  upload, its message is shown as it is.
  After an upload with a column named like a set column (`coder_set`,
  `part_set`, `test_set` or an existing group set), the page offers to make
  the sets from it (`setLikeFields`, `units/SetColumnsOffer.tsx`).
  **Create special set…** → **From a column** (`units/SetsFromColumn.tsx`,
  `admin/setsFromColumn.ts`) makes a set column from a field: the server
  reads each value as sets (`setEntriesOf` in contracts `sets.ts`),
  replaces the set column and takes the field out of the units' data (not
  while the design uses it); a coder set's values are coder ids or email
  addresses of coders who sign in. Values that name nobody come back as
  `unknown_coders`, and the form offers to add them
  (`units/AddUnknownCoders.tsx`: by address, checked as Add coders checks
  them, `parseCoderEmails`). The Units page
  shows a coder set's coders by name, and a unit's place in an ordered
  set as "practice (position 2)" (`roleCells`, `SetsBar`).
  A line says how many coders who sign in the study has, with the way to the
  Coders page (`units/CodersSummary.tsx`), and a notice how many units have
  no coder.
  The set columns with their labels (Coder set, Part set, Test set, and a
  crowd's group sets by name; above 12 sets a column's sets are a
  dropdown); a paged table of units, the role columns tinted and headed by
  their label; pick a value to see its units in order; "Create special
  set…", a menu: **Distribute units over coders** (a team), **Make
  groups** (a crowd) and **Split into parts**, one dialog
  (`units/divide/DivideUnitsDialog.tsx`, `admin/divideUnits.ts`: which
  units — all, the selection, the filter, or those without a value in
  the column — the coders, groups or parts, **Order by** and **Stratify
  by** columns; `POST /study/:id/sets/:group/divide`, the server divides
  with contracts `divideUnits.ts`); a
  test set (`TestSetDialog.tsx`, **Assign test units**: counts per
  type, the units with the most coders first, `admin/testUnits.ts`
  `pickTestUnits`; practice units ordered; also from the test units line
  of a team's Coders page). The notice of units without a coder has
  **Open Coders**. Next to the set chips, **Filter**
  (`units/UnitsFilter.tsx`): conditions on columns (is, contains, from …
  to), all of which a unit meets, sent as `filter` with the page
  (contracts `unitFilter.ts`, server `shared/unitFilter.ts`). The page
  keeps the table's selection (`units/useUnitSelection.ts`) for the
  dialog. The table is a list as **Lists** (§7) describes
  (`units/UnitsList.tsx`, `units/UnitActions.ts`): a unit's menu has
  **Show**, **Right answers…** (a practice or check unit:
  `UnitAnswersDialog.tsx`, the answer-key dialog of the first unit block
  that checks that kind), **Kind…** (`UnitKindDialog.tsx`: normal or a test set),
  **Remove from** the set shown, **Reset answers…** and **Delete…**
  (**Remove…** for a coded or deployed unit, **Delete or remove…** for a
  selection of both: one question with how many of each, `deleteQuestion`);
  the selected units have all but the first two, and **Put in set**
  (`units/PutInSet.tsx`), in the bar. Deleting several sends a request per
  unit. **Removed** next to **All units** lists the removed units
  (`?removed=true`), each with **Show** and **Restore**, and **Restore**
  for the selected ones. A coded unit is replaced only by uploading it
  again, after a warning.
- **Overview** (`overview/`), kept simple: live/paused/not deployed with
  the live and draft versions; the study in one card of facts (who the coders are, "a team, signing in" or
  "a crowd, by the link", and how many started;
  units; finished units and answers; last activity; the link), each
  opening its page; the answers per day; and a **Study history…** button
  that opens the study's history in a dialog (`overview/StudyHistory.tsx`, `GET /study/:id/history`,
  `architecture.md` §8.6): who changed what, and how, in plain words
  ("Uploaded 200 units · Jane Doe with API key 'laptop R'", "Deployed
  version 3 · Jane Doe via Claude"; `admin/logText.ts`), the latest 20 with
  **Show more**, refreshed by the live updates' `history` topic. Example studies' answers are
  spread over the past two weeks (server `exampleTime`), so this looks like
  a running study. Pausing and resuming (`LiveControls.tsx`) is on the
  Deploy page, the deploys' history too. The study's settings show each key
  that reaches the study with its activity of the last 7 days (counts only:
  where a key was used from is its owner's).
- **Settings** (`settings/StudySettingsPage.tsx`), in tabs (`settings/settingsTab.ts`;
  other pages open it on a tab with `setSettingsTab`, the Coders page's
  contact person link on Access). Each part saves on its own
  (`settings/StudyForms.tsx`: `PUT /study/:id` with the name and that part).
  - **Study**: the name and **Archived**; then the other settings in a
    line each, with **Change** to their tab (`settings/SettingsSummary.tsx`:
    who the coders are, "Coders: a team." or "Coders: a crowd.", fixed
    when the study is made, to change it copy the study; how many people
    have access and the contact person; what sensitive actions need; the
    time to finish, what happens when coders finish and the panel return
    links set); at the end **Export study** and **Delete Study**
    (`settings/StudyExportDelete.tsx`). Deleting
    (`studyList/DeleteStudyDialog.tsx`, also from the studies list) says
    what goes (design versions, units, coders and their answers, sessions,
    results downloads) and asks to type the study's name.
  - **Access**: **Who has access** (`overview/TeamSettings.tsx`, at least
    one ADMIN; the address box suggests connections, as Add coders does;
    the logged-in researcher marked "(you)", and when their access comes
    from elsewhere, the development login or a role for their email
    domain, a line on top says so); **Contact person**
    (`settings/ContactSection.tsx`: a select of the study's people,
    admins only; shown to coders on a team's join screen, when their link
    was used on another device and when the study is closed to them; for
    a crowd **Show the contact person to coders**); **Security** (what
    sensitive actions need, `StudySecurityFields.tsx`).
  - **Coder sessions**: the **Time limits** card
    (`session/TimeLimitsCard.tsx`: the time to finish, after starting
    and/or before a date, and when coders finish, the reopen time;
    `session/DurationInput.tsx` for both times) and panel return links.
  - **API and MCP keys** (`overview/KeySettings.tsx`, ADMIN only: the
    scopes API keys may use in the study at most; the AI policy as radio
    buttons for the level, **No AI**, **AI can design and manage**, **AI
    can also deploy and pause**, and checkboxes for **AI can read
    answers** and **AI can read unit data**, with who allowed each and
    when; deploying and each kind of data first show their statement to
    confirm, and widening asks for a step-up; then the keys that reach the
    study with their activity).

  How coders join, the most coders and a crowd's participant id are in
  the Coders page's setup.
- **Coders** (`coders/CodersPage.tsx`; `coder-identity.md` §2): one
  page. Open deletion requests put a notice at the top ("2 coders ask to
  delete their answers", linking to **Coders' data** below). First the
  link coders join by (`coders/StudyLink.tsx`, `links/`): the study's one
  link (deploying makes it; there is no "create"), copied with its
  required URL parameters as placeholders (`codeLinkWithParams`, contracts
  `linkParams`), its status, and its menu (`links/useLinkActions.ts`):
  **New link…** (a new secret, after asking: the old one stops working),
  **Revoke…**, **Reopen**, and **Earlier links (N)**, the retired ones in
  a dialog (they show "This link is no longer active"). A crowd's also has
  **Link with values…** (`links/LinksPerValue.tsx`: for a URL parameter
  with listed values, the link per value, built in the browser) and
  **Recruiter page** (`links/RecruiterDialog.tsx`: **Make a recruiter
  page**, then its address with **Copy address**, **Open**, **New
  address** (after asking) and **Turn off**). The recruiter page
  (`/recruit/<publicId>#<secret>`, `pages/RecruiterPage.tsx`) is for
  whoever recruits participants: the public title and whether the study is
  open, the link with its required URL parameters as placeholders, each
  URL parameter with what it takes, where each ending sends participants,
  and the sessions started, completed, screened out, stopped and not
  ended, in all and per day for the last 14 days, with **Refresh**. A
  wrong or old address shows "Nothing here". Before the first deploy, a
  line: "Your study gets its link when you deploy it", with the way to
  **Deploy**. Once coders are in, one line: "8
  coders are in; 5 can still continue" (`coders/codersInText.ts`: a coder
  can continue while their access is open).

  Then the setup (`coders/CodersSetup.tsx`): what is chosen once and
  rarely changed, in a dialog (`coders/SetupDialog.tsx`, a team's
  `TeamSetupDialog.tsx`, a crowd's `CrowdSetupDialog.tsx`). Before the
  first setup (`setUp` false: `studies.distribution` is null) a line and
  **Set up**; every question starts unanswered, and **Save** is off until
  each is answered. After it, a summary (`coders/setupText.ts`) and
  **Change setup**, with the answers chosen; "Saved; deploy to apply it."
  while the deployed way differs. A team's dialog: **Who can join?**
  (**The coders I add**, or **Anyone with the link**, optionally with an
  address at one domain: self sign-up), **At most … coders who sign in**
  (`maxCoders`), and **How are units assigned to coders?**: **I assign
  them**, with **Max coders per unit** (`own.codersPerUnit`: no unit gets
  more coders when distributing or adding units), or **Automatically
  divide units**, with its numbers (`coders/DivideEditor.tsx`: units per
  coder and coders per unit at least and at most, **Units in a batch**;
  Save stays off until they parse, `DistributionSchema`). Switching a
  set-up team's way says what it does (units a coder hasn't coded go
  back). **Change setup** is off while assigned units are unsaved. A
  crowd's dialog:

  1. **Assign coders to unit groups?** Yes while the units have group
     sets; No is off then ("Delete the groups first").
  2. **How are units divided?** **Everyone codes all units** or
     **Automatically divide units**, with its numbers (with unit groups:
     "in their group", "within their group").
  3. **How do coders take part?** **Individual links with a participant
     id** (`coders/ParticipantParamFields.tsx`: the URL parameter,
     `participant_id` by default, and an optional pattern; its help says
     what happens on another device, with a lost device, and that someone
     who didn't start it writes to the contact person) or **A single
     link** (anyone can take part).

  and **At most … coders** (`maxCoders`). Saving puts the draft Coders
  setup: the study's fields (`PUT /study/:id`: `selfSignUp`,
  `participantParam`, `maxCoders`) and the distribution (`PUT
  /study/:id/distribution`). Deploying applies all of it (the deployment's
  `setup` and `distribution`; the deploy box's **Coders setup**, which can
  be left out). Until then the setup says "Saved as a draft: coders get it
  when you deploy." (`CodersSetup.tsx` compares the draft with the
  deployed setup); the links and the Deploy page's how coders join
  (`links/useStudyLinks.ts`, `deploy/HowCodersJoin.tsx`) use the deployed
  one. A team then has who
  the coders are in one line, with a link to Settings ("Coders: a team:
  coders sign in · Contact person in Settings", `kindBrief`).

  A crowd with unit groups has **Unit groups** (`coders/GroupSetsPanel.tsx`):
  per group set its groups, each with its units and coders, as chips (a
  dropdown above 12 groups); clicking one shows only its coders in the
  coders table ("The coders in group a of tone (3) · Show all coders").
  **Assign groups…** / **Reassign groups…** (`coders/AssignGroupsDialog.tsx`):
  make them from a column of the units (on the Units page), or divide the
  units with the Units page's **Make groups** form (`DivideUnitsForm`),
  test units aside (for every group): a group set (new, by a field name,
  or one there is), the groups by names or a number (`g1`, `g2`, …), the
  groups per unit, order and stratify columns. With several group sets,
  whether each group set or the combinations are balanced
  (`groupBalance`). A group set's **Delete** (after asking) deletes it
  from the draft (deploying applies it); refused while the draft or the
  deployed design reads `$coder.groups.<set>`.

  Where the deployed study divides units, the card **Units that still
  need coders** (`coders/DivideCard.tsx`): per queue how many units have
  their least coders and how many the most, by finished codings (`GET
  /study/:id/deployment/status`, `distributionText.ts`
  `queueProgressText`, stopped units apart).
  Then **The
  coders**: every coder of the study, in a table
  (`coders/CodersTable.tsx`, its columns and order in
  `admin/codersTable.ts`) that sorts on every column, least far first
  (the share of their units done): coder (`[id] name`, `coders/CoderName.tsx`: the first of name,
  email address and participant id the researcher may see, else the
  pseudo-ID; **Blocked** when they are), their email address (when a coder
  signs in), **Joined** (_Added by you_, _Signed up_, _Participant id_ or
  _Public link_; _Invited_ for an added coder who hasn't joined yet, _Left_
  for one who left), the pseudo-ID, **Coded**
  ("done / assigned" with a set, else the units done), **Set (draft)**
  only while the draft gives some coder other units, **Last session**
  (the latest answer or session start, `lastSession`; "Coding now" while
  the coder has the coding screen open). The coders come from one cached
  query with their details (`useCodersQuery`, `listCoders` with `details`;
  `useCoderNames` and `admin/coderNames.ts` join them to the ids wherever
  coders are shown, and `CoderNamesContext` hands them to the Results views
  and the editor). The table is a list as **Lists** (above) describes. A
  coder's menu (`coders/CoderActions.ts`): **Edit…**, changing
  the coder (`EditCoderDialog.tsx`: the email address and optional name of
  a coder who signs in, any coder's pseudo-ID, which `PseudoIdFrom.tsx` can make from
  the name or address with the first and last characters and the domain:
  `k***s@uni.nl`, saying it then holds a hint of who the coder is; a
  changed pseudo-ID gets a warning that it works as a real, unique id; a
  crowd's coder's participant id and details from the link are shown),
  **Sessions…** (`coders/CoderSessions.tsx`, off before a first session),
  moving the units
  they haven't coded to the other coders of the draft (**Give units to
  other coders…**, `useHandOver.ts`, `admin/moveUnits.ts`: a unit in
  several coders' sets leaves only this coder's, and the dialog says who
  else has them, "Also in: bob (3 units)"), **Block…** or **Unblock**
  (`POST /study/:id/coders/update`, `blocked`), and **Delete…** (`coder-identity.md` §8).
  These also work on the selected coders, from the bar (one request for
  all; Block for those not blocked, Unblock for those blocked).
  **Add coders** in the table's header, for a team only (`AddCodersDialog.tsx`,
  `AddCodersForm.tsx`, parsed by `admin/parseCoders.ts`): one text box, a coder per line: an email address, optionally with a name
  (a comma, semicolon or tab between them), an optional header line.
  While typing a line, connections whose address the researcher may see
  are suggested, marked _known_ (`ConnectionSuggestions.tsx`, `admin/knownMatches.ts`); a click
  puts one on the line. What
  was read shows as a table, with what is wrong per line, before saving.
  The team's coders table is `coders/TeamCodersSection.tsx`; a crowd keeps
  `CodersSection.tsx`.
  With **I assign them** as the draft's way, the panel **Assigned units**
  (`coders/AssignPanel.tsx`): a table of the units by their number of
  coders (from 0 up to the setup's max coders per unit), with the columns
  unassigned, assigned and done; and the test units per kind (they are
  not assigned here). The coders table adds **Uncoded** per coder: the
  number with a ± icon, either opening a popover (`coders/UncodedCell.tsx`)
  that sets it, from 0 to the most the max coders per unit allows, with
  **Remove all** and **Max (n)** beside it and why one is off (no uncoded
  units; every unit the coder lacks has the max coders), and
  the bar **Distribute units over the selected coders (all)**: the Units
  page's dialog for those coders (divide evenly or fewest uncoded first,
  "up to N coders per unit (setup)"), saved at once and off while the page
  has unsaved changes; and **Import assignments…**
  (`coders/ImportAssignmentsDialog.tsx`, `admin/importAssignments.ts`: a
  CSV with `id`, `email`, optionally `order`; `POST
  /study/:id/coders/assignments`; unknown addresses offered as new coders
  with `AddUnknownCoders`). The **Uncoded** changes are a draft in the page (`coders/useAssignDraft.ts`; plain
  functions in `admin/teamUnits.ts` over contracts `Assignment`), shown
  coloured with +n/−n under the number and in the table; **Save** sends
  them in one request (`POST /study/:id/coders/assign`), **Revert**
  drops them, and leaving the page (also the Coders tab of the study)
  asks to save, revert or stay (`study/useSaveBeforeLeaving.ts`).
  Without units, the panel says to upload units on the Units page.
  With **Automatically divide units**, the table adds **Max units** per
  coder (the default from the divide numbers, or a custom one in bold),
  and **Set a custom max…** on the selected coders
  (`coders/MaxUnitsDialog.tsx`, `POST /study/:id/coders/update` with
  `maxUnits`; **Use the default** clears it).
  A notice says how many units no coder has, deployed and in the draft
  (`UnassignedNotice.tsx`, also on Units and Deploy, there with **Open
  Coders**): "Assign them to coders (Uncoded in the coders table), then deploy
  the units."
  **Sessions…** opens a dialog with the coder's sessions (`listSessions`
  with `coder`, newest first, a page at a time): per session the link, started, last active, answers,
  finished units per loop, and how it ended; reset or delete data per
  session. **Coders' data** at the bottom (`coders/CodersData.tsx`,
  deletion in `coders/`): deletion requests (**Delete all requests** for
  all at once), **Reset answers…** for all coders, and **Delete a coder's
  data…**, finding coders by name, email address, participant id,
  pseudo-ID or id. Deleting a coder with a participant id asks what the deletion log keeps
  of their participant ids (the ids or their hash), listing them to copy;
  the log (**Deleted coders**) is searched by pasted participant ids
  (`coder-identity.md` §8).
- **Results** (`results/`, opens on Questions; the open view in
  `results/resultsView.ts`): **Questions**, **Agreement** (per question
  alpha and the share agreeing; per coder their mean kappa, or a matrix of
  kappa per pair), **Units** (by
  disagreement; one unit through the loop's first layout with every coder's
  answers) and **Coders** (per session: time per unit, practice
  tries, mean kappa) show the
  answers so far from the server's summaries (`getResultsAnswers`,
  `getResultsAgreement`, `listResultUnits`, `getResultUnit`,
  `listResultCoders`), loaded once and on Refresh. **Download**
  (`results/DownloadView.tsx`; `admin/exportData.ts` with the tables,
  `exportAnswers.ts` for answer cells, `exportReadme.ts`): one zip, as plain
  CSV files (default) or one `results.xlsx` (`admin/xlsx.ts`, a sheet per
  table, text as inline strings so never a formula), built in the browser,
  with `fflate`, from the server's raw export
  (`exportResults`, read by `admin/rawExport.ts`); **Raw export** saves that
  export as is:
  - `annotations.csv`: a row per unit and coder session (unit version, design
    version), a column per question (scales a column per item);
  - `sessions.csv`: per coder session the coder-level answers, how it ended, units finished;
  - `coders.csv`: the study's coders, also ones who haven't started (coder id,
    kind, pseudo-ID, and the details chosen: name, email address,
    participant id or its hash, `participant_id_hash`);
  - `units.csv`: the unit versions answered (`architecture.md` §8.4), with
    the deployed set columns as set cells (`{"pre": 1}`), so the file
    uploads again with the same sets; `annotations.csv`'s `unit_assigned`
    is false for the rows in the export's `unassigned.jsonl`;
  - `variables.csv`: labels per design version, question and option;
  - `devices.csv`, `timings.csv`, `deleted_coders.csv` (`coder-identity.md`
    §4, §10, §8), `display_changes.csv`, `README.txt`, optionally
    `reset_answers.csv`.

  Cells hold values; "Add label columns" (default on) adds `.label` columns
  (the label the coder saw). Several answers are joined with "; ", spans as
  "value: text", relations as "value: from → to". Answers that don't fit a
  cell also get a `.json` column. CSV is UTF-8, written as it is.

  Every file names coders by id. **Coders' details** (`results/CoderDetailsChoice.tsx`,
  `admin/coderDetails.ts`): for each detail the study's coders have, the
  download asks, with no default: name (include / leave out), email address
  (include / leave out), participant id (include / hash / leave out); the
  Download button works once each is chosen, and the browser remembers the
  choice per study (`localStorage`). The hash (`participant_id_hash`, in
  `coders.csv` and `deleted_coders.csv`) is the SHA-256 of the id as stored,
  hex, made in the browser (`crypto.subtle`); the README says how, with R
  and Python.

- **Preview** runs the latest design as deployment `<publicId>.preview`
  (`POST /study/:studyId/deployment/preview`); nothing is stored
  (`architecture.md` §5).

## 8. Tooling notes

- Node ≥ 22. The server uses PGlite in tests and development.
- Vitest configs exclude `**/dist/**` (else built tests run twice).
- Tailwind 4 (CSS-first `@theme`); `tw-animate-css` imported without
  `layer(base)`.
- TypeScript 7 waits for typescript-eslint support.
- Keep dependencies minimal (e.g. no CSV library).

## 9. Known gaps

- No notice of someone else's unsaved edits in the same design: presence
  says who is on the Questions page, and a save of theirs shows at once (§7),
  but two people can still edit at the same time until one saves.
- Spans: no image regions. Relations: no relations between relations; no
  agreement measure for them yet.
- Swipe could become `layout: "swipe"` of `nominal`.
- Not built: numeric batteries, scale helpers (sum, mean), translated labels.
