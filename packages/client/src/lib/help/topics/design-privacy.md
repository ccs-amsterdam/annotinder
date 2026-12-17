---
title: Privacy and where data lives
section: Design notes
order: 7
summary: What AnnoTinder stores about coders, who runs the server, how sessions work without accounts, and what coders' browsers receive.
---

For your data management plan, ethics application and coder information:
AnnoTinder stores what the study needs and little more, coders need no
account, and nothing is shared outside the study.

## What is stored

On the AnnoTinder server you use:

| What                    | Includes                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Units**               | your upload, and each unit as coders saw it                                                                                                                                                                                                                                                                                                 |
| **Design versions**     | every saved and deployed version                                                                                                                                                                                                                                                                                                            |
| **Links**               | label, the values it carries (a coder or set), uses                                                                                                                                                                                                                                                                                         |
| **Coders**              | a random coder id and a pseudo-ID each; the name and email address of a coder who signs in, a link's participant id and the URL parameters marked a coder detail (personal data, unless you mark a detail otherwise); how they joined; per session: link, survey answers, URL parameters the design reads, units given, start, how it ended |
| **Devices and display** | kind of device, browser, operating system; shortcut style, screen width, theme                                                                                                                                                                                                                                                              |
| **Answers**             | per unit and question, with times, design version and unit version                                                                                                                                                                                                                                                                          |
| **Response times**      | per question, measured in the browser; per unit, when the server handed it out. Always recorded: mention it to coders if it matters                                                                                                                                                                                                         |

Not stored: coders' names and email addresses (except those of coders
who [sign in](links.md#login): the ones you enter on **Coders**; a crowd's coders never sign in, and
being logged in on the server for something else stores nothing), IP
addresses, other device details, or URL parameters the design doesn't
declare. The web server or proxy in front may keep access
logs; ask whoever runs it.

A browser has one random device id (a cookie), but per study only a code
derived from it is stored, so the data can't link one device across
studies. Units and answers are not encrypted in the browser.

## Who runs the server

AnnoTinder is software: each server is run by someone, such as your lab,
your university or a public service. Who that is, where the server, its
backups and any proxy in front of it are located, and which privacy
statement applies differ per server. The server's **About this server**
page (`/about`, linked under the start page) says what the people who run
it have stated; ask them for anything it leaves out, and put the answer in
your data management plan. You can also run
the same software on your institution's server, to keep sensitive data
in-house.

## Coder ids and personal data

Every coder has a random **coder id** (`k7m2q9xt`) and a **pseudo-ID**:
those name coders in sessions, links, results and the deletion log, and
say nothing about the person (unless you make a pseudo-ID from a name or
an address). A crowd's pseudo-ID is their participant id where the link
carries one: make sure the panel's ids are pseudonymous, as they then go
wherever pseudo-IDs go, or mark the participant id personal data (on
**Coders**) so new coders get random words. Names, email addresses and
panels' **participant ids** are personal data: you see them on **Coders**, and a download holds them only
if you choose so, a participant id possibly as its hash. Participant ids
are pseudonymous personal data, hashed or not: keep them out of published
data. A participant id is a label, not a password: it never unlocks
earlier answers.

## Sessions live in the coder's browser

The cookie lets the same browser continue its session for up to about a
year; even a copy of the database can't take over sessions.

- **Other devices**: via **Continue on another device**, the continue
  link of a crowd's coder (one per session; the coder can
  remove devices and make a new link).
- **Cleared cookies or private windows** lose the session (answers so far
  stay on the server).
- **Shared computers**: give each coder a participant id in their link,
  or use private windows.

The email addresses of coders who sign in are stored and visible to you:
you enter them yourself, on **Coders**, before they ever sign in. Say so
in your consent text, and tell them.

## What coders' browsers receive

- **The whole codebook**, including questions and values for other
  groups: put nothing secret in it.
- **The unit fields the design uses**, also those only used in
  conditions. Other fields are never sent.
- **Only their own units**, a few at a time.

Conditions run in the browser, so a skilled coder could read
another group's texts. Which units a coder gets is decided on the server.

> If some coders must never see some material, use a separate study.

## What researchers see

Everyone with access to the study sees its units, design, coders and
answers. Previews are not stored.

An AI assistant connected by someone on the team sees only what the
study's AI policy allows, and sends what it reads to its AI provider (see
[Working with an AI assistant](ai-assistant.md#what-goes-to-the-ai-provider)).
It never sees coders' names, email addresses or participant ids.

## Removing data

- **Delete Study** (**Settings**) deletes everything: design versions,
  units, coders and their answers, and results downloads kept on the
  server. You type the study's name to confirm; it can't be undone.
- **Deleting a coder's data** (**Coders**) deletes one coder, found by
  name, email address, participant id, pseudo-ID or coder id; the deletion
  log keeps their participant id or only its hash, as you choose; coders
  can ask for it (see
  [Deleting a coder's data](coders-and-progress.md#deleting-a-coders-data)).

Download first, and delete studies you no longer need.
