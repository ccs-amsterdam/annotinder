---
title: What coders see
section: Getting started
order: 4
summary: The coding screen, moving back and forward, saving and resuming, continuing on another device, keyboard shortcuts, phones, and light or dark mode.
---

Coders open a link and start right away, without an account. Expert
coders [sign in](links.md#login) first: the screen then shows _"Signed in
as … (N units)"_, with **Sign in with another account** for a shared
computer. To see it yourself,
use **Preview** (see
[Preview, save and deploy](previewing-and-publishing.md#previewing)).

## The coding screen

**A question in a unit loop** splits the screen:

- the **unit** at the top, shown with the layout before the question (see
  [Layout items](layout-templates.md#layout-items)), scrolling on its
  own. With **Focus on**, it scrolls to and highlights that part;
- the **question** docked at the bottom, up to half the screen. Coders
  can drag its edge; **Auto** (or a double click) fits it again. A
  **?** button opens the question's [instructions](questions.md#instructions).

A loop question with no layout before it shows only the question.

On a large screen this is a card in the middle; on phones it fills the
screen, with the question within thumb reach.

**A question outside a loop** is a card in the middle of the screen.

A question with one answer moves on when the coder clicks an option;
several answers, sliders, numbers and scales have **Continue**. See
[Choosing a question type](question-types.md) and
[How answers are laid out](answer-layouts.md).

## The top bar

| Element                | Does                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| Menu (three lines)     | the questions and loops reached; click one to go there            |
| `3`                    | the 3rd question                                                  |
| Stack icon and `4 · 2` | unit 4, its 2nd question (`4` with one question); the loop's menu |
| **<** and **>**        | back and forward                                                  |
| Monitor-and-phone icon | **Continue on another device** (not for expert coders)            |
| Keyboard               | **Keyboard shortcuts**: the shortcuts, shortcut style, badges     |
| Gear                   | **Settings**: light or dark                                       |

The loop's menu shows **Unit 12 of 40**, with buttons for the first,
previous, next and furthest unit, and a number pad to go to a unit.
Coders can go to any unit up to the furthest they reached; the menu also
lists the unit's questions they got to. When the number of units is known,
a line along the bottom of the bar shows how far the coder is.

Give loops a clear label and start each question with a short first line:
that is what the menu shows.

## Going back and forward

Coders can go back to any earlier question or unit and change their
answers, and forward up to where they have been. A change in an earlier
unit is saved when they go through that unit's last question. If a
[condition](conditions.md) now hides a question, it is stored as skipped.

An answer outside the loops that a loop depends on (e.g. a role shown with
every unit) can't be changed once the coder coded a unit in that loop.

The browser's **Back** and **Forward** buttons (and a swipe on a phone) do the
same as **<** and **>**. On the first question, Back leaves the page.

## Saving and resuming

- An answer **outside a loop** is saved as soon as it is given.
- A **unit**'s answers are saved together, after its last question.

Saving runs in the background, and without a connection answers wait in
the page until it is back.

Coders can close the page any time. Opening the link again **in the same
browser** continues where they left off. A unit left halfway is asked
again from the start. (In a [shared queue](shared-queues.md), loaded units
are held for a coder for 15 minutes.)

Another browser, a private window or cleared data means a new session,
unless the coder moves it (below). When AnnoTinder knows who the coder is
(a participant id), it says **You already
started on another device** and offers to continue there, to **Log in**
(for a coder who logged in on that device; only where they
[may sign in](links.md#login)) or to **Start a new session**
(empty). A coder can do that a few times only: with 5 sessions
of one coder in a study, the next try says **You can't start another
session** (see [Coder ids](links.md#coder-ids)).

## Continuing on another device

- **Code** (`/code`) lists the studies started in this browser (by
  their public title), to continue without the link. **Log in** there adds
  the studies kept with the coder's account on other devices. An expert
  coder also sees the studies they have units in and haven't opened yet
  (_"Not started yet"_, with **Start**).
- **Continue on another device** (top bar; not for expert coders, who sign
  in instead) shows a QR code and a link that
  moves the session; it works once, for 15 minutes. Coders shouldn't share
  it. A device that joined this way, in a browser that isn't logged in,
  shows one line where signing in is possible: _"Sign in here too to use
  your saved settings"_ (their theme and keys), with **Log in**.
- Coders with an account: expert coders open the link on the other device
  and sign in. Where signing in was a crowd coder's own choice (**Log in**
  under **Continue on another device**: _"Sign in to continue from any
  device. The researchers don't see your email address."_; only where your
  plan on the server allows), they make the same choice on the other
  device: open the
  study's link there and choose **Log in**, under **Continue on another
  device** or on the notice **You already started on another device**. Or
  they open **Code** (`/code`) and log in: the study is listed there as "on
  another device", and **Continue** opens it with their account. Opening
  the study's link without that choice doesn't use the account. The
  session a device started before its coder logged in is removed if
  nothing was answered in it, so it doesn't count as a coder of the link.
- A login ends after 30 minutes without use, and 24 hours after logging in.
  Coding doesn't need it: the device continues its session.

## Keyboard shortcuts

| Keys                    | Do                          |
| ----------------------- | --------------------------- |
| **←** **→** **↑** **↓** | move between answer buttons |
| **Space** / **Enter**   | choose the focused button   |

### Commands

Hold **Ctrl** (**⌘** on a Mac) or press **/**, then:

| Key                       | Do                                                        |
| ------------------------- | --------------------------------------------------------- |
| **Enter**                 | continue, once answered (also while typing in a text box) |
| **←** or numpad **4**     | previous question (focuses its answer)                    |
| **→** or numpad **6**     | next question                                             |
| **Space**                 | open the question's instructions                          |
| **0**                     | the first special answer (such as don't know)             |
| **-** or **.**            | the second special answer                                 |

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

Choosing answers with keys (numbers, letters) is off until a coder turns on **Answer with keys** under
the keyboard icon in the top bar, so stray keys answer nothing; the moving
keys and the commands above always work. A study can keep answers to
clicking for its questions about the coder or about units (the Study
entry's **Display**: **Answering with keys**), where keys could affect the
answers.

The keyboard icon lists these shortcuts, and coders choose their
**Shortcut style** there (remembered in their browser):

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

Coders choose under **Settings** → **Appearance**; until then their
device's setting is used. If your units only look right in one (images,
coloured material), set **Display** → **Light or dark** to always light or
dark. See [Light or dark](colours-and-styles.md#light-or-dark).

## Stopping

The door icon at the top right:

- **Stop for now** explains how to continue later. Nothing is lost.
- **Quit this study** ends the session; answers are kept.
- **Quit and ask to delete my answers** ends it and asks you to delete
  them (see [Deleting a coder's data](coders-and-progress.md#deleting-a-coders-data)).

## The end

After the last item coders see **Study Complete!**, with **Ask to delete
my answers**. An [end item](end-items.md) can end earlier, with your
message and an optional redirect to a panel.

### Finished sessions are closed

Opening the link after the end shows only the end screen: answers can't be
seen or changed, so data doesn't change afterwards. For a while after
finishing (a day, unless you set another time), **Go back to my answers**
lets a coder fix a mistake. To keep sessions open, choose **Keep their
session open** under **When coders finish** in the study's **Settings**. The
first deploy asks: expert coders keep their session open by default, a
crowd's coders get a day.

### When you add units later

Coders whose units you add or move pick them up on their next visit, once
you deploy the units. They are told once ("2 new units were added for you.";
you set the message when you deploy), and a finished session opens again for
them, unless it has closed.
