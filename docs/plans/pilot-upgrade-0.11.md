# Updating the pilot server to 0.11

How to move the pilot server from its release (0.10.0, or 0.9.0) to 0.11:
what changes for the people using it, how to try it first, and the steps
on the day. The general steps for an update are in `hosting.md`,
"Updating"; this is what 0.11 adds to them.

## In short

- **The database update itself is safe.** The migrations and the steps after
  them were run on databases as 0.9.0 and 0.10.0 left them, with data, and
  nothing in them can fail on data those releases wrote. There is no way
  back without the dump taken before the update.
- **Nothing changes for whoever runs the server.** `.env`, `compose.yml`, the
  proxy and the login provider stay as they are.
- **0.11 has no expert studies and crowd studies.** A study has a setting
  for how coders join (signed in, or by a link), and each coder their own
  way of getting units. The update gives every study and coder the
  setting that matches what they were ("What the update makes of studies
  and coders").
- **Studies joined by a link (0.10's crowd studies) keep running.** Their
  link, sessions and settings carry over.
- **Studies whose coders sign in (0.10's expert studies) need work from
  their researchers** (below): personal coder links stop working, and
  every such coder signs in with the email address the study has for
  them.
- **Open browser tabs** (researchers and coders) should be reloaded after the
  update: an old tab runs the old client.

## What the update makes of studies and coders

The migration `0004_joining` and the data step after it
(`0004_link_conditions`) set these; nobody chooses anything at the update.

| In 0.10 | In 0.11 |
| --- | --- |
| A study with expert coders | **How coders join**: **Sign in by email** (`join: {"signIn": true}`). Without a saved distribution its draft becomes **A set per coder** (`own`), as it was for expert coders |
| A crowd study | **How coders join**: **By a link, without signing in**, with its participant id parameter and its maximum of coders |
| A study that hadn't chosen | Not chosen: it can't be deployed until its researchers choose, on the **Coders** page |
| An expert coder | A coder **Added by you** (`joined_by: invited`), with their name and email address |
| A crowd's coder | A coder who joined by the link: **Participant id** (`participant_id`) if they came with one, else **Public link** (`public`) |
| Which units a coder gets | Each coder gets units as the study's deployed distribution says (a study never deployed: its draft, else all units). From here on it is the coder's own: a later change of the study's distribution is for coders who join after it, and asks what happens to those who are in |
| A deployed study | The deployment keeps how coders joined at the update, and the numbers of its divided distribution, if it had one |
| A finished session | `first_completed` is when it ended as complete |
| An experiment whose condition came from a URL parameter (`draw: url_param`) | A balanced experiment with that parameter (`draw: balanced`, `param`): the link's value is the condition, and a coder whose link has none is drawn one, where 0.10 refused them. Conditions assigned before the update are marked `link` for these experiments, `drawn` for the others (the results' `<experiment>.assigned`) |

No coder, session or answer is deleted or moved. In 0.11 the first deploy
fixes nothing: how coders join and the distribution can be changed while
a study runs, and no deploy deletes coders.

## What changes for a running study

### Coders who sign in (0.10's expert coders)

- **Personal links stop working.** A study that used them gets one new link
  (with a new address) at the update: the study's link, on the **Links**
  page. Researchers send it to their coders.
- **Every one of these coders signs in**, with the same login as researchers use,
  and a confirmed email address that matches the one on the study's
  **Coders** page. That address picks up the coder's work, on any device.
- **A coder without an email address on record can't start on a new device.**
  The researcher adds the address on the **Coders** page; the study can't be
  deployed again until every coder with a set of units has one.
- **A coder who is already coding on a device goes on** there, also from the
  old link, until the browser's cookie is gone.
- **Coders need an account at the login provider.** If some coders can't log
  in there (no institutional account), that study can't go on with sign-in
  on 0.11: those coders could only join by a link instead (**How coders
  join**), as new coders, without their sets and their earlier work. Check
  this before the update.

### Coders who joined by a link (0.10's crowd)

- Sessions go on: the same link, device and settings (participant id
  parameter, maximum number of coders).
- **They don't sign in.** Coders who signed in to continue on
  another device use a continue link now (on the coding screen).
- **Stopping for good gives a deletion link.** A coder who stops gets a
  link to ask for their answers to be deleted, then or later, instead of a
  tick box when quitting. Requests made before the update stay.
- **Transfer links of 0.10 stop working** (they lasted 15 minutes anyway).

### Designs

- Every design is brought to the new format at the server's start, deployed
  ones too: no redeploy is needed.
- **Responsive layouts become fixed ones.** Coders on a phone see the same
  layout as on a laptop.
- **How coders join and how units are divided move from the design to the study**
  (the **Coders** page). A deployed study keeps what its design said.
- **An experiment that took its condition from a URL parameter** becomes a
  balanced one that the parameter sets (the table above).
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
  `/transfer` and `/names` are gone; links have no `params`. How coders
  join and the distribution are set on the study (`PUT /study/:id` with
  `join`, `PUT /study/:id/distribution` with `{ "distribution": … }`), not
  in the design: a design sent with them in it loses them.
- A study has no `coderKind`, `crowd` or `coderSignup`, and a coder no
  `kind`: read `join` and `joinedBy` instead. `POST /quit` takes no body
  and returns a deletion key. The results have new columns (`joined_by`,
  `coder_units`, `coder_blocked`, `first_completed`, `<experiment>.assigned`).
  `CHANGELOG.md` lists every change; `docs/api/` has the details.

## Before the update: look at the pilot's data

Run these on the pilot's database (or on a restored copy). They return
counts and ids only, so their output can be shared without personal data.

```bash
cd /opt/annotinder
docker compose exec db psql -U annotinder -d annotinder
```

```sql
-- The release the database is at: 2 is 0.9.0, 3 is 0.10.0, 5 is 0.11 (the server's: GET /api/health)
SELECT count(*) FROM drizzle.__drizzle_migrations;

-- Studies per kind, and which are deployed
SELECT s.coder_kind, count(*) AS studies, count(d.study_id) AS deployed
FROM studies s LEFT JOIN deployments d ON d.study_id = s.id GROUP BY 1;

-- Expert coders without an email address, per study (they can't sign in)
SELECT study_id, count(*) FROM coders WHERE kind = 'expert' AND email IS NULL GROUP BY 1;

-- Studies with personal coder links (they get a new link)
SELECT study_id, count(*) FROM links WHERE params ? 'coder' AND retired_at IS NULL GROUP BY 1;

-- Experiments that take their condition from a URL parameter (they become balanced ones)
SELECT study_id, id FROM design_versions
WHERE jsonb_path_exists(items, 'strict $.**.variable ? (@.draw == "url_param")');

-- Designs with more than one loop that divides units (see "One risk")
SELECT study_id, id FROM design_versions
WHERE (SELECT count(*) FROM jsonb_path_query(items, 'strict $.**.divide')) > 1;
```

The second and third query are for a database before the update (0.11 has
no `coder_kind` and no `kind`). With the answers, the researchers of each
study with expert coders know what to do:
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
   - each study opens on every page; its **Coders** page says how coders
     join, and the table how each coder joined and gets units;
   - a coder who signs in can (a test account whose address you add to a
     study) and sees their units; a study's link without sign-in starts.
2. **Locally, from a checkout**, without the login provider: restore the
   dump into a local Postgres and run
   `cd packages/server && DATABASE_URL=postgres://…/restored AUTH_DEV_MODE=1 pnpm dev`.
   In development mode `POST /api/auth/dev-login {"email": …}` signs anyone
   in, so you can try being a coder who signs in.

**Should Claude get a copy of the database?** It would let it run the
update on the real data and check every study, but the dump holds personal
data (coders' email addresses and answers, researchers' accounts). Only if
the data agreements allow it. Often enough: the output of the queries
above, and the log of a test run on your own test machine.

## On the day

1. **Release first.** Update to a release (0.11.0), not to the branch's
   image: a branch tag moves with every push.
2. **Tell the researchers** when, and that open tabs need a reload. For
   studies with expert coders: that coders will sign in, and the new link
   they get.
3. **At a quiet hour**, take the dump and keep it (`hosting.md`, "Updating":
   `docker compose restart db-backup`), then change `ANNOTINDER_VERSION`,
   `docker compose pull && docker compose up -d`.
4. **Check** with the smoke test (`scripts/smoke-test.sh`), and open a study
   of each kind.
5. **Studies whose coders sign in:** their researchers open **Links**,
   copy the study's link and send it to their coders.

## Going back

Restore the dump taken just before the update (`hosting.md`, "Restoring")
and set the old version. Answers given since the update are lost, so decide
within hours, not days.

## From 0.9.0

A server still on 0.9.0 can update straight to 0.11: the migrations of 0.10
and 0.11 run one after the other. The steps of 0.10 come first all the same
("Before updating a 0.9.0 server" in `CHANGELOG.md`: the login provider
changes). 0.10.0 itself can't update a 0.9.0 server, so don't stop at 0.10.
