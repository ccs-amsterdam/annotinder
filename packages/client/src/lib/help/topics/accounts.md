---
title: Accounts and limits
section: Getting started
order: 6
summary: Users, researchers and admins; how to become a researcher; the limits on what you can store.
---

Your role on the server (below) is separate from your role in a study
(see [Working together](working-together.md)).

| Role           | Can                                                                          |
| -------------- | ---------------------------------------------------------------------------- |
| **User**       | code, and work on studies where a researcher gave them a role                |
| **Researcher** | also create studies; they count against your limits                          |
| **Admin**      | also manage users, limits and registration ([Server admin](server-admin.md)) |

Coders need no account, unless the invitation asks them to
[sign in](links.md#login).

## Becoming a researcher

Depending on the server, you are a researcher as soon as you log in (a
public server, or your university's email domain), or when:

- an admin **invites** your email address (log in within 3 months); or
- you **ask** on the studies page and an admin approves.

## Limits

Your plan can limit the studies you own, units per study and in total,
coders per study and answers per study. The studies page shows your use.
When a limit is reached, adding more is refused (coders who started go
on); nothing is removed. Ask the server's admins for more. Every server
also limits the size of one unit and one answer.

## Two-factor authentication

Set up a second factor (authenticator app, passkey) at your login
provider: managing the server needs it, and it protects your account. Without
one, an orange shield by your account menu links to the setup page; log in
twice afterwards.

## Confirm it's you

To be sure it is really you, some actions ask you to sign in again, unless
you signed in in the last 15 minutes, or did one of them in the last 15
minutes (up to an hour after signing in): API keys and deleting your
account. API keys can't do these. A passkey at your login provider makes
signing in again quick.

In a study, the sensitive actions are exporting or deleting it, deleting
answers or coders' data, changing who is on its team, and letting keys or
AI assistants do more. What they ask is the study's choice: **Extra
security for sensitive actions** when you make it, and **Settings** ›
**Access** › **Security** later (for the study's admins):

- **Sign in again before a sensitive action**: as above;
- **Sensitive actions need a login with a second factor**: sign in with
  your second factor (see above).

A new study asks for neither: for studies without sensitive data, and for
students without a second factor. Turning a part off asks for it once more.

Your login ends after 30 minutes without activity, and 24 hours after
logging in (the server's operator can change these). Unsaved design changes
are kept in your browser: log in again and continue with them.

## Sessions and API keys

Click your account (top right) → **Sessions and API keys** to see the
browsers you are logged in on: which browser, from which address, when you
logged in and were last active. **End** one you don't recognize or no
longer use, or **End all other sessions**; this browser logs out with **Log
out**. Your login provider's account settings list your sessions too (on
Keycloak: **Device activity**); ending one there ends it here within
minutes. The same page lists your [API keys](researcher-api.md#api-keys),
each with how much it was used on each of the last 7 days and the address
it was last used from: a key that is busy while you aren't deserves a look.

## Recent account activity

At the bottom of **Sessions and API keys**, **Recent account activity**
lists what happened to your account in the last 90 days: your logins (with
the browser, whether you used a second factor, and the address), keys
made, changed and revoked, and sensitive actions such as exporting or
deleting a study, resetting answers, or changing who has access. If you see
something you didn't do, end your other sessions, revoke your keys, change
your password at your login provider, and tell the server's admins. The
server keeps this log for a year (its admins may choose another period).

## Deleting your account

Click your account (top right) → **Delete account**. It can't be undone.
The dialog first tells you what happens to your studies:

- **Studies in which only you have a role** are deleted with your account,
  with all their units, answers and results. The dialog lists them.
  [Download the results](results.md) or
  [export the study](results.md#backing-up-or-moving-a-study) first if you
  want to keep them.
- **Your roles in other people's studies** go; those studies stay.

Your logins, API keys and security log go too. To confirm, you type your
email address.

Your account **can't be deleted yet** while:

- you **own a study in which others have a role**: delete the study,
  remove the other users (see [Working together](working-together.md)), or
  ask a server admin to give it another owner;
- you are the **only ADMIN of someone else's study**: give another user
  the ADMIN role first;
- you are the **server's only admin**: make another user admin first.

The dialog says which studies are in the way. So a study others work in
never disappears with someone's account.

## Your account is your login

Your account follows your login, not your email address. When a server
moves to another login provider, log in once with the old one and
**link** the new login when asked.
