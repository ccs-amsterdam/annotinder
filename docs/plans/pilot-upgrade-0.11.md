# Updating the pilot server to 0.11

How to move the pilot server from its release (0.10.0, or 0.9.0) to 0.11:
what changes for the people using it, how to try it first, and the steps
on the day. The general steps for an update are in `hosting.md`,
"Updating"; this is what 0.11 adds to them.

## In short

- **The database update itself is safe.** The migration and the steps after
  it were run on databases as 0.9.0 and 0.10.0 left them, with data, and
  nothing in them can fail on data those releases wrote. There is no way
  back without the dump taken before the update.
- **Nothing changes for whoever runs the server.** `.env`, `compose.yml`, the
  proxy and the login provider stay as they are.
- **Crowd studies keep running.** Their link, sessions and settings carry
  over.
- **Expert studies need work from their researchers** (below): personal
  coder links stop working, and every expert coder signs in with the email
  address the study has for them.
- **Open browser tabs** (researchers and coders) should be reloaded after the
  update: an old tab runs the old client.

## What changes for a running study

### Expert coders

- **Personal links stop working.** A study that used them gets one new link
  (with a new address) at the update: the study's link, on the **Links**
  page. Researchers send it to their coders.
- **Every expert coder signs in**, with the same login as researchers use,
  and a confirmed email address that matches the one on the study's
  **Coders** page. That address picks up the coder's work, on any device.
- **A coder without an email address on record can't start on a new device.**
  The researcher adds the address on the **Coders** page; the study can't be
  deployed again until every expert coder has one.
- **A coder who is already coding on a device goes on** there, also from the
  old link, until the browser's cookie is gone.
- **Coders need an account at the login provider.** If some coders can't log
  in there (no institutional account), that study can't go on as an expert
  study on 0.11. Check this before the update.

### Crowd coders

- Sessions go on: the same link, device and settings (participant id
  parameter, maximum number of coders).
- **Signing in is gone for a crowd.** Coders who signed in to continue on
  another device use a continue link now (on the coding screen).
- **Transfer links of 0.10 stop working** (they lasted 15 minutes anyway).

### Designs

- Every design is brought to the new format at the server's start, deployed
  ones too: no redeploy is needed.
- **Responsive layouts become fixed ones.** Coders on a phone see the same
  layout as on a laptop.
- **Who codes and how units are divided move from the design to the study**
  (the **Coders** page). A deployed study keeps what its design said.
- **One risk:** in 0.10 each unit loop could divide its units its own way;
  0.11 has one distribution per study. A design with more than one loop
  that divided units keeps the first loop's settings for all loops. The
  query below finds such designs.
- **Shared queues become random**: "cover all units first" becomes
  **Random** (every unit a first coder, in a random order instead of the
  set order); "finish units first" becomes **Random, in batches** of 1.
  New studies choose one of the two.

### Scripts and AI assistants

- `POST /study/:id/coders` needs `email` (`name` is optional); the coder API's
  `/transfer` and `/names` are gone; links have no `params`. Who codes and
  the distribution are set on the study (`PUT /study/:id`,
  `PUT /study/:id/distribution`), not in the design: a design sent with them
  in it loses them. `docs/api/` has the details.

## Before the update: look at the pilot's data

Run these on the pilot's database (or on a restored copy). They return
counts and ids only, so their output can be shared without personal data.

```bash
cd /opt/annotinder
docker compose exec db psql -U annotinder -d annotinder
```

```sql
-- The release the database is at: 2 is 0.9.0, 3 is 0.10.0 (the server's: GET /api/health)
SELECT count(*) FROM drizzle.__drizzle_migrations;

-- Studies per kind, and which are deployed
SELECT s.coder_kind, count(*) AS studies, count(d.study_id) AS deployed
FROM studies s LEFT JOIN deployments d ON d.study_id = s.id GROUP BY 1;

-- Expert coders without an email address, per study (they can't sign in)
SELECT study_id, count(*) FROM coders WHERE kind = 'expert' AND email IS NULL GROUP BY 1;

-- Studies with personal coder links (they get a new link)
SELECT study_id, count(*) FROM links WHERE params ? 'coder' AND retired_at IS NULL GROUP BY 1;

-- Designs with more than one loop that divides units (see "One risk")
SELECT study_id, id FROM design_versions
WHERE (SELECT count(*) FROM jsonb_path_query(items, 'strict $.**.divide')) > 1;
```

With the answers, the researchers of each expert study know what to do:
add email addresses, check their coders can log in, and plan to send the
new link.

## Trying it first

The safest test is the real data on a copy of the server. Two ways:

1. **On a test machine, with the published image of this branch.** CI
   publishes an image for every branch push
   (`ghcr.io/ccs-amsterdam/annotinder:<branch>`, `hosting.md` "Versions").
   Follow "The restore test" in `hosting.md` ("On another machine"): a
   separate folder with its own `.env`, another `ANNOTINDER_PUBLIC_URL`,
   and its own client (or redirect URI) at the login provider. Never the
   production `.env` unchanged. Restore the newest dump, set
   `ANNOTINDER_VERSION` to the branch's tag, start, and check:
   - the log says the migrations and data steps ran, and the server
     answers `/api/ready`;
   - each study opens on every page; its **Coders** page says who codes;
   - an expert coder can sign in (a test account whose address you add to a
     study) and sees their units; a crowd link starts.
2. **Locally, from a checkout**, without the login provider: restore the
   dump into a local Postgres and run
   `cd packages/server && DATABASE_URL=postgres://…/restored AUTH_DEV_MODE=1 pnpm dev`.
   In development mode `POST /api/auth/dev-login {"email": …}` signs anyone
   in, so you can try being an expert coder.

**Should Claude get a copy of the database?** It would let it run the
update on the real data and check every study, but the dump holds personal
data (coders' email addresses and answers, researchers' accounts). Only if
the data agreements allow it. Often enough: the output of the queries
above, and the log of a test run on your own test machine.

## On the day

1. **Release first.** Update to a release (0.11.0), not to the branch's
   image: a branch tag moves with every push.
2. **Tell the researchers** when, and that open tabs need a reload. For
   expert studies: that coders will sign in, and the new link they get.
3. **At a quiet hour**, take the dump and keep it (`hosting.md`, "Updating":
   `docker compose restart db-backup`), then change `ANNOTINDER_VERSION`,
   `docker compose pull && docker compose up -d`.
4. **Check** with the smoke test (`scripts/smoke-test.sh`), and open a study
   of each kind.
5. **Expert studies:** their researchers open **Links**, copy the study's
   link and send it to their coders.

## Going back

Restore the dump taken just before the update (`hosting.md`, "Restoring")
and set the old version. Answers given since the update are lost, so decide
within hours, not days.

## From 0.9.0

A server still on 0.9.0 can update straight to 0.11: the migrations of 0.10
and 0.11 run one after the other. The steps of 0.10 come first all the same
("Before updating a 0.9.0 server" in `CHANGELOG.md`: the login provider
changes). 0.10.0 itself can't update a 0.9.0 server, so don't stop at 0.10.
