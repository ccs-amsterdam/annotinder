# Updating the pilot server to 0.11

How to move the pilot server from its release (0.10, or 0.9.0) to 0.11:
what changes for the people using it, how to try it first, and the steps
on the day. The general steps for an update are in `hosting.md`,
"Updating"; this is what 0.11 adds to them.

## In short

- **The database update itself is safe.** The migrations and the data
  steps after them were run on databases as 0.9.0 and 0.10 left them, with
  data, and no coder, session or answer is lost. There is no way back
  without the dump taken before the update.
- **Nothing changes for whoever runs the server.** `.env`, `compose.yml`, the
  proxy and the login provider stay as they are.
- **Every study becomes a team or a crowd**, fixed from then on. 0.10's
  expert studies are teams, its crowd studies crowds.
- **Crowd studies keep running**: their link, sessions and settings carry
  over.
- **Team studies need work from their researchers** (below): every coder
  signs in, with the email address the study has for them. A coder
  without an address signs in through their old personal link, which
  becomes their claim link for 90 days.
- **Open browser tabs** (researchers and coders) should be reloaded after the
  update: an old tab runs the old client.

## What the update makes of studies and coders

Nobody chooses anything at the update.

| In 0.10 | In 0.11 |
| --- | --- |
| A study with expert coders (as deployed, in its latest design, or with expert coders added), or whose latest or deployed design invites coders | **A team** |
| Any other study (a crowd, or who codes not chosen) | **A crowd** |
| A crowd whose participant id was required | **Individual links with a participant id**, the same parameter and pattern |
| A crowd whose participant id was optional | **A single link**. Coders who came with an id keep it |
| A crowd's maximum of coders | The study's **At most … coders** |
| An expert coder | A team coder, with their name and email address, linked to the account of that address (the most recently active), else to an invitation that the address's first login takes over |
| An expert coder who started a session | Joined, since their first session's start: they go on without the join screen |
| An expert coder without a session | **Invited**: the first time they open the study, they see the join screen and press **Join** |
| A crowd's coder | A crowd coder, with their participant id if they came with one |
| The people of a team study | Connected (their **Connections**): each joined coder with a registered account and the study's researchers, and the researchers among themselves. On the pilot this makes none: each study has one researcher |
| Who made the study | Its **contact person** (or, without a role in it, its first admin). A study without any user role of its own gets none: set one in **Settings** after the update. A crowd doesn't show the contact person to coders until **Show the contact person to coders** is turned on in **Settings** |
| Personal coder links | Gone as links. A deployed study without a link gets one |
| The personal link of an expert coder without an address (not revoked) | That coder's **claim link**, for 90 days: opening it, the coder signs in, presses **Join** and goes on with their answers. Once only; a claim link made later replaces it |
| A loop that divided units | **Automatically divide units**, with its numbers (the first such loop's, for the whole study). "Cover all units first" is a window of all units, "finish units first" a batch of 1 |
| No divided units | A team: **I assign them**; a crowd: **Everyone codes all units** |
| "Until coders agree" | A **Stop this unit** item at the end of the unit block (reason `agreed`) |
| Random groups that selected units | In a crowd: a group set of the same name, with each coder's group; in a team, a deploy issue asks to remove them. Condition sets that no Random group (of the latest or the deployed design) selects units with are deleted, the draft's too |
| An experiment whose condition came from a URL parameter | A balanced experiment that the parameter sets: a coder whose link has none is drawn one |
| Gold units | **Check units**. Sessions that a gold check ended were ended by a check; each unit served so far gets the kind its test set has |
| Right answers in `answer_<question>` and practice messages in `feedback_<question>` | The question's right-answer column and its message, the same columns. The names are ordinary column names from then on |
| Set columns of the units (coder set, part set, test set, group sets) | Sets, as they were, kept apart from the unit data: the design drops its set fields |
| A unit version: every uploaded field | The same versions. A new version comes only when a field the design uses changes |

Every design is brought to the current format at the server's start,
deployed ones too: no redeploy is needed. Responsive layouts become fixed
ones.

## What changes for a running study

### A team

- **Personal links stop working as links.** Coders open the study's link
  (at the top of **Coders**; there is no Links page any more) or find the
  study on their **Code** page. The personal link of
  a coder without an email address is their claim link (below).
- **Every coder signs in**, with the same login as researchers use: the
  account of the email address on the study's **Coders** page (its first
  login needs a confirmed address). That account picks up the coder's
  work, on any device, also after its address changes at the provider.
- **A coder without an email address signs in to go on.** Their personal
  link, if it wasn't revoked, is now their claim link, for 90 days: they
  open it, sign in, press **Join**, and go on with their answers. On the
  device they were coding on, opening the study (also from its **Code**
  page) asks them the same. A coder without a live personal link can't go
  on until the researchers add their address on the **Coders** page or
  send them a claim link (**Copy claim link…** in the coder's menu).
  Deploying warns of all of a team's coders not linked to an account yet
  (`coders_without_account`), with units or not: those are the coders
  without an address who haven't used a claim link.
- **A coder with an email address who is coding on a device goes on there**
  without signing in, until the browser's cookie is gone.
- **A coder who hasn't started yet joins first**: after signing in, the
  join screen shows the study and its researchers, and that they will
  see each other's name and email address; **Join** starts. The **Coders**
  page says _Invited_ until then. Coders can leave a study on their
  **Code** page, and ask for their data to be deleted.
- **The contact person** is whoever made the study: coders see their
  name and address on the join screen and where they may need you.
  Choose another in **Settings** (**Contact person**).
- **Coders need an account at the login provider.** Coders who can't log in
  there (no institutional account) can't go on in a team. Check this
  before the update.

### A crowd

- Sessions go on: the same link, device and settings.
- **A crowd whose participant id was optional has a single link**: anyone
  with it can take part, with or without the id. To go back to individual
  links, choose them on **Coders** (a link without the id then doesn't
  start).
- **Coders who signed in to continue on another device** use a continue
  link (on the coding screen). Transfer links of 0.10 stop working.
- **Stopping for good gives a deletion link**, then or later. Requests made
  before the update stay.

### Every study

- **Gold units are called check units**, in the editor, the Units page
  and the results. Nothing to do.
- **Uploading a set column**: a column of JSON objects (`{"pre": 1}`,
  `{"overlap": null}`) named `coder_set`, `part_set`, `test_set` or a
  group set sets the units' sets, and is not data. A column of other
  values named like a set is data; the Units page offers to make sets
  from it (**Create special set…** → **From a column**), which takes it
  out of the data.
- **Units taken out of the draft are removed units**: the Units page lists
  them, and restores them. Units with answers can be removed too.
- **No Links page**: the study's link, with revoking and renewing it, is at
  the top of **Coders**; the **Deploy** page shows it once the study is
  live. While changes wait, the menu says **Deploy changes**.
- **A unit's kind is kept with each answer** (`unit_kind` in
  `annotations.csv`). For answers given before the update it is the kind
  the unit had at the update.

### Scripts and AI assistants

- A study has `kind` (`team` or `crowd`), `participantParam`,
  `maxCoders`, `contactUserId` and `showContact`; no `coderKind`, `crowd` or `coderSignup`. A coder has
  `joinedBy`, not `kind`. `POST /study/:id/coders` needs `email`.
- The way of getting units is the study's (`PUT /study/:id/distribution`),
  not the design's: a design sent with it loses it.
- Gold is check everywhere: a loop's `units.check`, `checkAnswers` and
  `practiceAnswers`, each question with its right-answer column
  (`answer`); `test_set` takes `check`. A script that sends a design with
  `gold` gets it converted; one that reads `gold` back finds `check`.
- Sets are not unit fields: the field types `set`, `test_set` and `group`
  are gone. Sets are uploaded with the units (`sets` per unit), made from
  a column (`POST /study/:id/sets/:group/from-column`, which takes it out
  of the data) or by dividing units (`POST /study/:id/sets/:group/divide`).
- `CHANGELOG.md` lists every change; `docs/api/` has the details.

## Before the update: look at the pilot's data

Run these on the pilot's database before the update (or on a restored
copy). They return counts and ids only, so their output can be shared
without personal data.

```bash
cd /opt/annotinder
docker compose exec db psql -U annotinder -d annotinder
```

```sql
-- The release the database is at: 2 is 0.9.0, 3 is 0.10, 19 is 0.11 (0000-0018; GET /api/health shows the server's release)
SELECT count(*) FROM drizzle.__drizzle_migrations;

-- Studies per kind, and which are deployed
SELECT s.coder_kind, count(*) AS studies, count(d.study_id) AS deployed
FROM studies s LEFT JOIN deployments d ON d.study_id = s.id GROUP BY 1;

-- Expert coders without an email address, per study (they sign in through a claim link)
SELECT study_id, count(*) FROM coders WHERE kind = 'expert' AND email IS NULL GROUP BY 1;

-- The urgent ones: without an address and mid-way (a session not finished)
SELECT c.study_id, count(DISTINCT c.coder) FROM coders c
JOIN coder_sessions s ON s.study_id = c.study_id AND s.coder = c.coder
WHERE c.kind = 'expert' AND c.email IS NULL AND s.ended IS NULL GROUP BY 1;

-- Without an address and without a live personal link: they need an address or a claim link
-- from their researchers (the others' personal link becomes their claim link)
SELECT c.study_id, count(*) FROM coders c WHERE c.kind = 'expert' AND c.email IS NULL
AND NOT EXISTS (SELECT 1 FROM links l WHERE l.study_id = c.study_id AND l.params->>'coder' = c.coder
  AND l.retired_at IS NULL AND l.revoked_at IS NULL)
GROUP BY 1;

-- Studies that aren't expert studies but become teams: expert coders, or a design (latest or deployed) that invites coders
SELECT s.id FROM studies s WHERE s.coder_kind IS DISTINCT FROM 'expert' AND (
  EXISTS (SELECT 1 FROM coders c WHERE c.study_id = s.id AND c.kind = 'expert')
  OR EXISTS (SELECT 1 FROM design_versions dv WHERE dv.study_id = s.id
    AND dv.session->'invite'->>'mode' = 'coders'
    AND (dv.id = (SELECT max(id) FROM design_versions WHERE study_id = s.id)
      OR dv.id IN (SELECT design_version_id FROM deployments WHERE study_id = s.id))));

-- Condition sets (Random groups that select units): those no such group uses are deleted
SELECT study_id, live, name FROM unit_sets WHERE grp = 'condition_set' ORDER BY 1, 2, 3;

-- Studies without a user role of their own: they get no contact person (set one after the update)
SELECT s.id FROM studies s WHERE NOT EXISTS (
  SELECT 1 FROM roles r WHERE r.study_id = s.id AND r.user_id IS NOT NULL AND r.email_domain IS NULL);

-- Crowd designs with an optional participant id (they become a single link)
SELECT study_id, id FROM design_versions WHERE session->'invite'->'participantParam'->>'optional' = 'true';

-- Gold units per study (they become check units)
SELECT s.study_id, count(*) FROM unit_sets s JOIN unit_set_members m ON m.set_id = s.id
WHERE s.grp = 'test_set' AND s.name = 'gold' AND s.live GROUP BY 1;

-- Designs with more than one loop that divides units (the first loop's numbers are kept)
SELECT study_id, id FROM design_versions
WHERE (SELECT count(*) FROM jsonb_path_query(items, 'strict $.**.divide')) > 1;
```

With the answers, the researchers of each team know what to do: add email
addresses (first for the urgent coders without a live personal link),
check their coders can log in, and plan to send the link.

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
   - the log says what the update did, and the server answers
     `/api/ready`. From 0.10.1:

     ```
     Database: applied 16 migrations (19 in all)
     Database: ran data steps 0003_numpad_style, 0003_one_link, …
     ```

     and at a later start `Database: up to date (19 migrations)`;
   - each study opens on every page, as a team or a crowd as the table
     above says;
   - a team coder who signs in (a test account whose address you add to a
     study) sees their units; a coder's old personal link, for a coder
     without an address, leads to signing in and the join screen; a
     crowd's link starts;
   - the studies without a contact person (`SELECT id FROM studies WHERE
     contact_user_id IS NULL`): set one in **Settings**.
2. **Locally, from a checkout**, without the login provider: restore the
   dump into a local Postgres and run
   `cd packages/server && DATABASE_URL=postgres://…/restored AUTH_DEV_MODE=1 pnpm dev`.
   In development mode `POST /api/auth/dev-login {"email": …}` signs anyone
   in, so you can try being a team coder.

**Should Claude get a copy of the database?** It would let it run the
update on the real data and check every study, but the dump holds personal
data (coders' email addresses and answers, researchers' accounts). Only if
the data agreements allow it. Often enough: the output of the queries
above, and the log of a test run on your own test machine.

## On the day

1. **Release first.** Update to a release (0.11.0), not to the branch's
   image: a branch tag moves with every push.
2. **Tell the researchers** when, and that open tabs need a reload. For
   teams: that coders will sign in, and with which address.
3. **At a quiet hour**, take the dump and keep it (`hosting.md`, "Updating":
   `docker compose restart db-backup`), then change `ANNOTINDER_VERSION`,
   `docker compose pull && docker compose up -d`.
4. **Check** with the smoke test (`scripts/smoke-test.sh`), and open a team
   and a crowd study.
5. **Teams:** their researchers add missing email addresses (or send
   those coders a claim link) for coders without a live personal link,
   then send their coders the study's link (at the top of **Coders**).
   Coders with a personal link use it once more, within 90 days. Don't
   make a new claim link for a coder who still has their old personal
   link: it replaces the 90-day link with one that works for 30 days.

## Going back

Restore the dump taken just before the update (`hosting.md`, "Restoring")
and set the old version. Answers given since the update are lost, so decide
within hours, not days.

## From 0.9.0

A server still on 0.9.0 can update straight to 0.11: the migrations of 0.10
and 0.11 run one after the other. The steps of 0.10 come first all the same
("Before updating a 0.9.0 server" in `CHANGELOG.md`: the login provider
changes). 0.10 itself can't update a 0.9.0 server, so don't stop at 0.10.
