---
title: Working together
section: Getting started
order: 5
summary: Give colleagues and student assistants access to a study, with a role that fits what they do.
---

## Who has access

On the study's **Settings** page, the **Access** tab's **Who has access** lists the study's
people and roles (only admins of the study see it).

- **Add** someone by email address and role (people you know are
  suggested while you type). If they never logged in, they
  are _invited_ and see the study once they log in with that address
  (within 3 months).
- Change a role with the select by their name; remove someone with the bin
  icon.
- A role can be _turned off_ for safety (an expired invitation, or someone
  back after a year without a second factor). **Restore** it only if
  you're sure the address is still theirs.
- Changing the team is a sensitive action: with the study's extra
  security, you confirm it's you (see
  [Accounts and limits](accounts.md#confirm-its-you)). A study always keeps one admin.

## Roles

| Role      | Can                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------- |
| **Read**  | see the study and progress, download results                                                              |
| **Write** | also edit and save the design draft, preview, upload units, make sets, manage links                       |
| **Admin** | also deploy, pause, reset answers, delete coders' data, rename, export or delete the study, manage access |

Give the smallest role that works. Coders are not on this list: they come
in through a [link](links.md).

## Connections

People who do a team study together get connected: a coder who joins and
the study's researchers, and the researchers among themselves. **Connections**,
in the account menu, lists them: their name and address while you may
see them, else only a user id; how many studies you share; and whether
they are a researcher. A coder chooses whether researchers they worked
with see their details only **while we share a team study** (the
default) or **always**. Add your own tags to find people again (only you
see them), and filter by a tag. When you add coders or give someone a
role, connections you may see are suggested. A crowd's coders are never
connected.

## Editing together

Everyone with **Write** edits the same draft. The study's header shows
who else is active in the study and on which page; a page updates by itself
when someone changes something. If two people save at once, the second
chooses whose changes to keep (see
[Working with co-editors](design-editor.md#working-with-co-editors)).
Agree who edits when, and leave deploying to one person.

Scripts use an API key that acts as you, with your roles. See
[Scripts and the researcher API](researcher-api.md).

## The study's history

**Study history…** at the end of the **Overview** opens who changed what, and
how (in the web page, with an API key, or by an AI assistant), newest
first: designs saved, units uploaded, coders added or deleted, deploys,
pauses, who has access, and more. It names people and counts things, never
the contents (no unit texts, no coders' names). Everyone with a role in the
study sees it, and it goes along when the study is exported (without who
did it: those are this server's users).

## API and MCP keys

Admins see the keys that reach the study under **Settings** → **API and
MCP keys**, and choose what API keys (scripts) may do there at most
(whatever a key itself allows). Allowing more asks you to sign in
again.

AI assistants (MCP keys) follow the study's **AI policy** instead, on the
same page. One level: **No AI** (assistants don't see the study), **AI can
design and manage** (the default for a new study: designs, units, sets,
coders by id and pseudo-ID, and how coding goes), or **AI can also deploy
and pause**. With any AI, two settings on their own: **AI can read
answers** and **AI can read unit data**. Coders' personal data is never
for AI. Deploying and each kind of data need an admin to confirm a
statement (deploying changes what coders see; open answers can quote the
units), and, with the study's extra security, that you confirm it's you. The page shows who
allowed each and when; unticking takes it back at once. What an assistant
reads goes to its AI provider.

Each key shows how much it was used on each of the last 7
days, so you see which scripts and assistants are at work; where a key was
used from only its owner sees.
