# Plan: participant pools

Status: open, not designed in detail. A colleague's project may already
do this; check before building.

A pool is a group of participants that researchers keep and reuse across
studies: a panel of people who agreed to be asked again. It is for
**crowd studies**, whose participants are anonymous or pseudonymous in
AnnoTinder: they come by a link, never with an account, and a study knows
them at most by a participant id.

Team studies don't need pools. Their coders sign in, and the people a
researcher did team studies with are their **connections**
(`../coder-identity.md` §5, "Connections"): suggested when adding coders,
listed with private tags on the Connections page, with each coder
deciding when researchers see their name and address.

## 1. Why participants opt in

A participant took part in one study. Asking them for another is a new
purpose. So:

- a participant joins a pool themselves, by its registration page, and
  sees who runs the pool and what it is for;
- they can leave at any time; leaving doesn't touch the studies they
  already took part in;
- a membership can have an end date (a default length, a shorter one by
  choice; asked before it ends whether to stay);
- a pool knows how to reach a member (an address, or a panel's id), and
  a study gets only what it needs: a link per member with a pseudonymous
  participant id, never the address.

## 2. Probably a separate app

Pools are about people, across studies and possibly across servers and
tools, and they hold contact details that AnnoTinder's crowd studies
deliberately don't. That makes them a product of their own:

- its own login, privacy statement and data controller (the pool's
  managers);
- a small interface to AnnoTinder: "make links for these members in
  study X" (participant ids the pool chooses), and back "who finished",
  for the pool's own records or payment;
- usable with other tools than AnnoTinder.

Building it inside AnnoTinder would tie a crowd study to people's
identities, which is what a crowd study avoids.

## 3. Open questions

- Payment: does the pool pay members, or report who finished?
- Can a member see which studies they took part in through the pool?
- Information members share with managers (languages, expertise): which,
  and who may see it.
