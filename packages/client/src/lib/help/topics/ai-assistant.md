---
title: Working with an AI assistant
section: Getting started
order: 5.5
summary: Connect Claude or another AI assistant, decide what it may do in each study, and end its access.
---

You can use AnnoTinder from an AI assistant such as Claude, in your own
words: "set up a study from this CSV", "change question 3", "how far are
the coders?". The assistant works in your studies as you, through AnnoTinder's
MCP server, within what you allow when connecting it and what each study
allows.

## Connecting

1. In the assistant, add AnnoTinder as a connector with your AnnoTinder
   address plus `/api/mcp` (`https://annotinder.example.org/api/mcp`). In
   Claude: **Settings** → **Connectors** → add a custom connector. In a
   Claude organization, an owner may have to add it first.
2. The assistant sends you to AnnoTinder to connect it. First confirm that
   you started this yourself: the page says which assistant asks, whether
   its name is verified, and where it returns to. Then sign in, if you
   didn't just now.
3. Choose what it may do (_Read studies_, _Edit studies_, _Deploy_, and
   reading data), in which studies (all, or a choice), and for how long (30
   or 90 days). _Create studies_ is off unless you tick it.
4. Click **Allow**. The assistant now has an **MCP key**, listed under your
   account menu → **Sessions and API keys**, with what it may do, its studies,
   its expiry and when it was last used.

When the key expires, the assistant asks you to sign in again. **Edit** on
the key takes things away from it; for more, connect it again. An MCP key
only works for the assistant, not in scripts (those use
[API keys](researcher-api.md#api-keys)).

## What it may do in a study

On top of the key, each study has an **AI policy**, set by the study's
admins in **Settings** → **API and MCP keys** → _AI assistants_:

| Setting                          | The assistant can                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| **No AI**                        | nothing: it doesn't see the study                                                               |
| **AI can design and manage**     | read the study, design and unit fields, edit the draft, add units and sets, follow progress     |
| **AI can also deploy and pause** | also deploy (after showing you the plan) and pause or resume                                    |
| **AI can read answers**          | also see coders' answers on units, and which units coders disagree on                           |
| **AI can read unit data**        | also see the units' texts and fields                                                            |

A new study starts at _AI can design and manage_, also one the assistant
created. Deploying and each kind of data need an admin to confirm a
statement, with a recent sign-in; the settings show who
allowed it and when. The assistant can never do more than your role in the
study (see [Working together](working-together.md#roles)), and can't change
the AI policy.

Whatever the settings, it never sees coders' names, email addresses or
participant ids (only their coder ids and pseudo-IDs, as on the
[Coders page](coders-and-progress.md); a crowd's pseudo-ID is their
participant id unless you marked it personal data), and never the coders' links. Coders
are added here, not through the assistant.

## Things to ask

| Ask                                                            | It needs                                  |
| -------------------------------------------------------------- | ----------------------------------------- |
| "Set up a study from this CSV: code each headline for its topic" | _Create studies_ on the key               |
| "Add a question on tone after the topic question"              | _AI can design and manage_                |
| "What would change if I deploy now?"                            | _AI can design and manage_                |
| "Deploy it"                                                     | _AI can also deploy and pause_            |
| "How far are the coders, and do they agree?"                    | _AI can design and manage_                |
| "Which units do they disagree on most, and what did each say?"  | _AI can read answers_                     |
| "Show me those headlines"                                       | _AI can read unit data_                   |

Units come from the chat: attach a CSV, and the assistant adds them in
batches. That works for a few thousand short texts; for more, upload the
file on the **Units** page.

If the assistant says a study doesn't allow something, it names the
setting: ask the study's admins.

## Deploying

Everything the assistant changes is a draft until it is deployed (see
[Preview, save and deploy](previewing-and-publishing.md)). Before deploying
it shows you what will happen: how coders get units,
unit changes, links, and every warning. It deploys only after you agree to
that plan. If something changed in the meantime (a colleague saved), it
shows you the new plan and asks again. The study's deploy history records
the deploy as through the assistant.

## Ending access

**Disconnecting or removing the connector in the assistant doesn't end its
access.** Its key stays valid until it expires. To end it, **Revoke** the
key under **Sessions and API keys**. Each time you connect, the assistant
gets a new key, so revoke the ones you no longer use.

A study's admins see the keys that reach their study in **Settings** →
**API and MCP keys**; setting the study to _No AI_ shuts out every
assistant at once.

## What goes to the AI provider

What the assistant reads goes to its AI provider, under that provider's
terms, not this server's: study names, designs, unit field names and
counts, progress and agreement, and the answers and unit data where a
study allows them. What you attach or type in the chat goes there anyway.
Allow _AI can read answers_ and _AI can read unit data_ only where your
data, your ethics approval and your agreements allow it (see
[Privacy and where data lives](design-privacy.md)).
