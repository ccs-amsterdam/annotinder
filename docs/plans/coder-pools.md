# Plan: coder pools

Status: open, not designed in detail. It builds on team coders being
linked to accounts (`../coder-identity.md`), and on self sign-up and claim
links.

A coder pool is a group of coders that researchers keep and reuse for
their studies: a lab's student assistants, a panel of trained coders, or
experts in a field. Coders join a pool themselves. Nobody is added to a
pool because they coded in a study before.

## 1. Why coders opt in

Coders gave their address to the researchers for one study. Reusing it
for another study is a new purpose. So:

- a coder joins a pool themselves, by a pool's registration link, and
  sees who runs the pool and what it is for;
- a coder can leave a pool at any time; leaving doesn't touch the studies
  they already code in;
- a coder's membership can have an end date (§3);
- there is no list of "every coder I ever had". Researchers see their
  study's coders, as now, and the pools they manage.

## 2. Pools and who manages them

- A pool has a name, a description that coders see, and managers:
  researchers who can invite coders, see the members and remove them.
- A researcher can make their own pools. A pool can have several managers,
  who can add other researchers as managers.
- Studies use a pool: a manager adds the pool's coders, all or a selection,
  to a team study. They become study coders as now, linked to their
  account, and the study's own settings (distribution, security) apply.
- A member of a pool is not a coder of any study until they are added.

## 3. Joining and leaving

- **The registration link**: anyone who signs in through it becomes a
  member, with an optional email domain and an optional maximum, as with
  a team's self sign-up.
- **An end date**: the pool sets a default length of membership (e.g. one
  year, or until a date), and a coder may choose a shorter one. Before it
  ends, a coder is asked whether to stay. Expired members disappear from
  the pool, not from studies they were added to.
- **Invitations**: a manager can invite by address. The coder still
  confirms by signing in and accepting.
- **The coder's own page** lists their pools, with Leave, and the end
  date.

## 4. What coders can add later

Optional, once pools exist:

- information a coder shares with a pool's managers: languages,
  expertise, availability, earlier training;
- a public profile, the coder's choice, for pools that recruit openly.

All of it personal data: shown only to who may see coders' details, never
to MCP.

## 5. In AnnoTinder or a separate product

Pools are about people, across studies and possibly across servers. That
could make them a product of their own. Options:

- **A. In AnnoTinder.** Pools are tables on the same server, next to
  users and studies. The simplest to build, and pools work at once with
  team studies. But pools stay tied to one server.
- **B. A package in the monorepo, used by AnnoTinder.** For example
  `packages/pools`: its own schema (in the same database to start with),
  its own routes, and a small interface that AnnoTinder calls ("the
  members of pool X", "add these members to study Y"). It's one deploy
  now, and it can be split off later without a rewrite.
- **C. A separate service from the start.** Pools on their own server,
  linked to AnnoTinder by OIDC and an API. They can be shared across
  AnnoTinder servers and with other tools. It costs the most now: its own
  deploy, logins and privacy statement.

B looks like the right start: it costs little more than A and keeps C
open. Things to decide first:

- whether a pool's members are identified by AnnoTinder's account or by
  the login provider's id (issuer and subject), which a separate service
  could share;
- who the data controller is for a pool's data (the pool's managers, as
  for a study);
- whether pools can recruit for other tools than AnnoTinder.

## 6. Open questions

- Can a pool also feed a crowd study, or only teams?
- Can a manager see which studies a member codes in, or only the studies
  that manager can see?
- Removing a member: do they also leave the studies the pool added them to?
  The proposal is no.
