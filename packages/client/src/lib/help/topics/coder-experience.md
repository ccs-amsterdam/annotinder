---
title: What coders see
section: Getting started
order: 4
summary: Joining, the Code page, the coding screen, moving back and forward, saving and resuming, continuing on another device, keyboard shortcuts, phones, light or dark mode, and stopping.
---

Coders open the study's link. How they get in depends on who the coders
are (see [The study's link](links.md#a-team-or-a-crowd)):

- **A crowd**: they start right away, without an account.
- **A team**: they [sign in](links.md#login) first. The first time, a
  join screen shows the study, its researchers (name and address, and
  the [contact person](coders-and-progress.md#the-contact-person)) and
  what joining shares: _"To join, you and the researchers will see each
  other's name and email address."_ **Join** joins; **Not now** stores
  nothing. Then the screen shows _"Signed in as … (N units)"_, with
  **Sign in with another account** for a shared computer.

To see it yourself, use **Preview** (see
[Preview, save and deploy](previewing-and-publishing.md#previewing)).

Someone who is logged in and opens the link of a crowd's study
takes part anonymously, like everyone else. A notice says so first: _"This
is an anonymous study: your account details stay hidden in it."_, with
**Start**. The session is not linked to their account. (A coder who signs in to the study continues as that
coder.)

Opening the link of your own study, while logged in as one of its
researchers, first says _"You're a researcher on this study"_: choose
**Join as a coder** or **Preview**. In a team's study, joining makes you
one of its coders. In a crowd's study, answers count as a real coder's,
and the session is marked as a researcher's:
_researcher_ in a coder's **Sessions…** on **Coders** and a `researcher` column in the
download's `sessions.csv`, so you can leave it out of the results
(nothing is left out by itself).

## The Code page

A coder's home (**Code**, `/code`) has three tabs (it opens on the
first, when there are team studies):

- **Team studies**: the team studies of the account they signed in
  with, on any device, with their researchers. **Leave** stops coding in
  one; the answers stay. **Leave and ask to delete my data** also asks the
  researchers to delete them, and shows _Deleted_ once they did. A coder
  who left can't open the study again; the researchers see _Left_.
- **Crowd studies**: _"Studies you took part in anonymously on this
  device"_, to continue them.
- **Team settings**: _"Researchers I've worked with can see my name and
  address"_: **while we share a team study** (the default) or
  **always**. Below, the researchers they know, with the number of team
  studies together (a click lists them).

## The coding screen

**An annotation question** (in a unit block) splits the screen:

- the **unit** at the top, shown as the **How the unit looks** item
  before the question says (see
  [How the unit looks](layout-templates.md#in-the-tree)), scrolling on its
  own. With **Focus on**, it scrolls to and highlights that part;
- the **question** docked at the bottom, up to half the screen. Coders
  can drag its edge; **Auto** (or a double click) fits it again. A
  **?** button opens the question's [instructions](questions.md#instructions).

An annotation question with no **How the unit looks** item before it
shows only the question.

On a large screen this is a card in the middle; on phones it fills the
screen, with the question within thumb reach.

**A survey question** (in a coder block) is a card in the middle of the screen.

A question with one answer moves on when the coder clicks an option;
several answers, sliders, numbers and scales have **Continue**. See
[Choosing a question type](question-types.md) and
[How answers are laid out](answer-layouts.md).

## The top bar

| Element                | Does                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| Menu (three lines)     | the questions and unit blocks reached; click one to go there      |
| `3`                    | the 3rd question                                                  |
| Stack icon and `4 · 2` | unit 4, its 2nd question (`4` with one question); the units' menu |
| **<** and **>**        | back and forward                                                  |
| Monitor-and-phone icon | **Continue on another device** (a crowd's coders)                 |
| Person icon            | **User menu** (below)                                             |

### The user menu

The **User menu** has, from top to bottom:

- **who the coder is**: the email address they signed in with,
  _"Participant 12345"_ (the participant id of their link), or
  _"Anonymous"_; with a [time to finish](#time-to-finish), what is left
  (_"3 days left"_);
- **Settings**: light or dark, and the keyboard shortcuts (see
  [Light or dark](#light-or-dark) and
  [Keyboard shortcuts](#keyboard-shortcuts));
- **Stop for now** and **Stop for good** (see [Stopping](#stopping)).

The units' menu shows **Unit 12 of 40**, with buttons for the first,
previous, next and furthest unit, and a number pad to go to a unit.
Coders can go to any unit up to the furthest they reached; the menu also
lists the unit's questions they got to. When the number of units is known,
a line along the bottom of the bar shows how far the coder is.

Give unit blocks a clear label and start each question with a short first line:
that is what the menu shows.

## Going back and forward

Coders can go back to any earlier question or unit and change their
answers, and forward up to where they have been. A change in an earlier
unit is saved when they go through that unit's last question. If a
[condition](conditions.md) now hides a question, it is stored as skipped.

A survey answer that unit blocks depend on (e.g. a role shown with
every unit) can't be changed once the coder coded a unit there.

The browser's **Back** and **Forward** buttons (and a swipe on a phone) do the
same as **<** and **>**. On the first question, Back leaves the page.

## Saving and resuming

- A **survey question**'s answer is saved as soon as it is given.
- A **unit**'s answers are saved together, after its last question.

Saving runs in the background, and without a connection answers wait in
the page until it is back.

Coders can close the page any time. Opening the link again **in the same
browser** continues where they left off. A crowd's coder who
comes back to units they already finished reads _"Welcome back: you
continue where you left off (12 of 40 done)"_ at the top (or _"(12
done)"_ when units are divided automatically, where the total
depends on the other coders). A unit left halfway is asked again from the
start. (With [Units that still need coders](shared-queues.md), loaded
units are held for a coder for 15 minutes.)

Another browser, a private window or cleared data means a new session,
unless the coder takes it along (below). When AnnoTinder knows who the coder is
(a participant id), it says **You already
started on another device** and offers to continue there or to **Start a new session**
(empty). A coder can do that a few times only: with 5 sessions
of one coder in a study, the next try says **You can't start another
session** (see [Coder ids](links.md#coder-ids)).

## Continuing on another device

- **Code** (`/code`) lists the crowd studies started in this browser (by
  their public title, under **On this device**), to continue without the
  link. **Log in** there adds a team's studies (under **Your team
  studies**): those on other devices, and those they have units in and
  haven't opened yet (_"Not started yet"_, with
  **Start**).
- **Continue on another device** (top bar; for a crowd's coders) shows the session's **continue link**: a QR code, the link
  with **Copy**, and **Email it to yourself** (the coder's own mail app
  sends it). The link works more than once, on any device, for as long as
  the session can be opened. Anyone with it can continue the coder's work,
  so they shouldn't share it.
- The same menu says **This study is open on 2 devices** (when it is on more than
  one), with **Remove** for each other device: a removed device can't
  continue any more. **New continue link** makes a new one; the old link
  stops working. Together, enough for a link that got out.
- Coders who sign in open the link on the other device and sign in. Or
  they open **Code** (`/code`) and log in: the study is listed there as
  "on another device", and **Continue** opens it with their account.
- A login ends after 30 minutes without use, and 24 hours after logging in.
  Coding doesn't need it: the device continues its session.

## Keyboard shortcuts

| Keys                    | Do                          |
| ----------------------- | --------------------------- |
| **←** **→** **↑** **↓** | move between answer buttons |
| **Space** / **Enter**   | choose the focused button   |

### Commands

Hold **Ctrl** (**⌘** on a Mac) or press **/**, then:

| Key                   | Do                                                        |
| --------------------- | --------------------------------------------------------- |
| **Enter**             | continue, once answered (also while typing in a text box) |
| **←** or numpad **4** | previous question (focuses its answer)                    |
| **→** or numpad **6** | next question                                             |
| **Space**             | open the question's instructions                          |
| **0**                 | the first special answer (such as don't know)             |
| **-** or **.**        | the second special answer                                 |

Commands always work, whatever the shortcut style or **Answer with keys**.
While **Ctrl** is held, or after **/**, the buttons show the command keys
as badges (**↵**, **←**, **→**, **␣**, **0**, **-**) instead of the answer
keys. In a text box only **Ctrl** works (there **/** is typed), and of the
commands only Enter and the special answers. On a Mac, **⌘** with some
keys belongs to the browser: **/** is easiest there, and **Option + ←** /
**→** works too.

With the **Numbers** style the special answers also have plain keys:
**0** for the first and **-** for the second (**.** in the numpad layout,
next to 0). Both **-** and **.** work in every layout. A key does nothing
on a question without that special answer.

### The leader key: /

**/** is the leader key: press it, let go, then press the command's key.

- **Which key.** The key that types **/** on the coder's keyboard, however
  it is typed (on a German keyboard **Shift + 7**), and the **/** of the
  numpad. On keyboards where the key next to the right Shift types
  something else (a **-** on a German one), that key works too.
- **A hint** at the bottom of the screen lists the commands while
  AnnoTinder waits for one.
- **Three seconds.** The command must follow within 3 seconds; after that
  the next key is an ordinary key again. **/** again or **Esc** cancels at
  once, and so does any key that is no command.
- **With one hand on the numpad**: **/ 4** and **/ 6** are back and
  forward (as the arrows on those keys), **/ Enter** continues, **/ 0** and
  **/ .** are the special answers.
- **While typing text** **/** is just a character: in a text box use
  **Ctrl**. In a number box the leader works, since a number has no **/**.

Every answer shows briefly at the bottom of the screen what was chosen
(with the key, when a key chose it), and the chosen button pulses, so a
wrong answer is seen at once. The next question follows a quarter of a
second later. Coders whose system asks for less motion get no animation
and no wait.

Holding a key down chooses once: a held number or arrow doesn't answer the
next questions too.

Swipe questions use the arrows to swipe (the shortcut style's keys work
too). In span questions the arrows move over the words (**↑** **↓**: a
line); **Space** starts a selection, the arrows extend it, and **Space**
again ends it. The labels then have focus: the arrows move between them,
**Space** or the label's key chooses one, **Esc** cancels. **Enter** on a
labelled word opens its spans, **Backspace** removes the last span, and
**Ctrl + Enter** is **Done**.

Choosing answers with keys (numbers, letters) is off until a coder turns on **Answer with keys** in
the user menu's **Settings**, so stray keys answer nothing; the moving
keys and the commands above always work. A study can keep answers to
clicking for its questions about the coder or about units (the Study
entry's **Display**: **Answering with keys**), where keys could affect the
answers.

**Settings** (in the user menu) lists these shortcuts under **Keyboard
shortcuts**, and coders choose their **Shortcut style** there (remembered
in their browser):

| Shortcut style     | Choose an option with                                                                   |
| ------------------ | --------------------------------------------------------------------------------------- |
| **Numbers**        | **1** to **9**, in order (the default)                                                  |
| **Type to filter** | typing the answer until it's the only match, then **Enter**; **Esc** clears             |
| **Fast type**      | typing, chosen as soon as one answer matches (**he**, **hi**, **b** for hello, hi, bye) |

Where a style can't work, numbers are used (fast type: a label that is the
start of another). The [numpad layout](answer-layouts.md#the-numpad-layout)
puts its options where the numpad has their numbers (**7 8 9** at the top).
Badges on the buttons show the keys; **Show shortcut badges** hides them.
On touch devices they are hidden from the start.

## Phones

AnnoTinder is made for small phones: the question stays at the bottom,
buttons are large, and swipe questions can be swiped. Check long units and
many options with the **Mobile** preview before you deploy. See
[The same form on every device](design-fixed-layouts.md).

## Light or dark

Coders choose in the user menu, under **Settings** → **Appearance**; until then their
device's setting is used. If your units only look right in one (images,
coloured material), set **Display** → **Light or dark** to always light or
dark. See [Light or dark](colours-and-styles.md#light-or-dark).

## Stopping

The **User menu** at the top right has two ways to stop:

- **Stop for now** says how to continue later; nothing is lost. A coder
  who signs in reads _"Sign in on any device to continue."_ A crowd's
  coder reads that the same link continues on this device, in
  this browser, and gets their continue link with **Copy**, for another
  device.
- **Stop for good** ends the session, after confirming. The answers so
  far are kept; answers to the item that is open and not finished are not
  saved. The coder then sees _"You stopped this study"_ and a dialog with
  their **deletion link**: they tick _I want my answers deleted_ and
  with **Ask now** ask you to delete their answers, or they copy the link
  and keep it for later (see
  [Deleting a coder's data](coders-and-progress.md#deleting-a-coders-data)).

## The end

After the last item coders see **Study Complete!**, with **Ask to delete
my answers**, which opens their deletion link. [End here](end-items.md) can end earlier, with your
message and an optional redirect to a panel.

### Finished sessions are closed

Opening the link after the end shows only the end screen: answers can't be
seen or changed, so data doesn't change afterwards. For a while after
finishing (three hours, unless you set another time), **Go back to my answers**
lets a coder fix a mistake. To keep sessions open, choose **Keep their
session open** under **When coders finish** in the study's **Settings**
(**Coder sessions** › **Time limits**). The first deploy asks, and recommends by who
the coders are: keeping the session open for a team, three hours for a
crowd.

### Time to finish

In **Settings** › **Coder sessions**, **Time limits**, **Time to finish** gives coders a limit:
a time after they start (for example 2 hours or 3 days), a date to finish
before, or both (the earlier counts). Without either there is no limit.

- A new coder sees when it ends at the start: _"Please finish by Tue 16
  Dec, 14:00"_. The user menu shows what is left.
- After it, a coder who hasn't completed the study sees **Time's up**.
  Their answers are saved; they can still stop for good and ask for their
  answers to be deleted.
- A coder who completed the study before it stays finished. Going back to
  their answers ends at the time to finish at the latest.
- Giving more time lets coders whose time was up go on; a coder with the
  coding screen open sees it at once.

### Closed for a coder

Sometimes a coder can't go on: they were screened out, you blocked them,
the study is paused, or their time to finish is over. They then see a
message where the unit would be, in the usual screen with the user menu:

- **Screened out**, on a later visit: the end's message again, and a
  **Continue** button when the end sends coders on.
- **Blocked**: the message you wrote when you blocked them (see
  [Coders and progress](coders-and-progress.md)). They can still stop for
  good and ask for their answers to be deleted.
- **Paused**: _"This study is paused"_, with **Check again**, which goes
  on once you resume the study.
- **Time's up**: _"The time to finish this study is over"_, and that their
  answers are saved (see [Time to finish](#time-to-finish)).

### When you add units later

Coders whose units you add or move pick them up on their next visit, once
you deploy the units. They are told once ("2 new units were added for you.";
you set the message when you deploy), and a finished session opens again for
them, unless it has closed. A coder who has the coding screen open, also
the end screen, gets them at once.
