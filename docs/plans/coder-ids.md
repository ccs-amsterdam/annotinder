# Coder ids, pseudonyms and personal data (0.10.0)

A coder's id becomes a random string, local to the study, that says nothing
about the person. What does say something (a name, an email address, a
panel's participant id) moves to columns of its own, counts as personal
data, and is only shown to who may see it. Every coder also gets a
pseudonym ("fast blue heron") that may go anywhere.

Breaking (the API's `coder`, the design format, the results), so 0.10.0.

## Why

- **Coder ids are everywhere**: sessions, links, coder sets, `$session`,
  results, the deletion log, AI assistants (MCP). Today they are what the
  researchers typed (`anna`, `anna@uni.nl`) or a panel's id
  (`PROLIFIC_PID`): personal data in every one of those places.
- **They can't change**: a typo in a name stays forever, because the name
  is the key.
- **One rule for everything**: the id and the pseudonym may go anywhere;
  name, email address and participant id only where personal data is
  allowed.

## The coders table

The key stays `(study_id, coder)`; every table that refers to a coder keeps
doing so by `(study_id, coder)`.

| Column | What | Personal data | Changes |
| --- | --- | --- | --- |
| `coder` | Random id, e.g. `k7m2q9xt` (below). Every coder has one, also a crowd's coder without a participant id | no | never |
| `kind` | `expert` or `crowd` (as now) | no | never |
| `pseudonym` | A readable id: made by the server ("fast blue heron", below), changeable by the researchers. Unique per study (ignoring case) | no (but see below) | yes |
| `name` | Expert coders: given by the researchers. Required, unique per study (ignoring case). Crowd: empty | yes | yes |
| `email` | Expert coders: the address they sign in with (as now). Crowd: empty | yes | yes |
| `participant_id` | Crowd: the panel's id from the link (`participantParam`), how a returning coder is found and how the panel pays. Unique per study (ignoring case). Expert coders, and a crowd without `participantParam`: empty | yes | never |
| `created` | When the coder was made (as now) | no | never |

- **`coders.id` is removed.** Coders are always referred to by
  `(study_id, coder)`. Lists are sorted and paged by `created`, then
  `coder` (an index on `(study_id, created, coder)`; the page cursor is that
  pair). `created` alone isn't unique: `now()` is the transaction's start,
  so coders added in one request share it.
- **Checks in the database**: an expert coder has a name and no participant
  id; a crowd's coder has no name and no email address.
- **A crowd's session always has a coder**, also without `participantParam`
  (today it has none): a new coder with a random id and no participant id.
  A returning coder on the same device still finds their session by the
  device key (unchanged: it hashes the link's URL values, never the coder
  id).
- **A crowd coder who signs in** keeps their verified address on the
  session (`coder_sessions.email`), not on the coder, shown only where the
  design requires sign-in (as now).

### Random ids

- 8 characters from an alphabet without look-alikes (no `0 O 1 l I`),
  e.g. `k7m2q9xt`. Unique per study.
- Made by the server when a coder is made. Inserted with `ON CONFLICT DO
  NOTHING`; a row that didn't go in gets a new id and is tried again (a few
  times, then an error). Ids in one batch are drawn distinct.

### Pseudonyms

- Three short words: an adjective, a colour and an animal, e.g. "fast blue
  heron", "old red fox", "spotted grey owl". Lists of short, common, neutral
  words (no words that read as a judgement of the person, such as "slow" or
  "lazy"): about 40 adjectives × 15 colours × 60 animals, so tens of
  thousands of combinations per study.
- Drawn at random among the study's unused ones; a number only as a last
  resort ("fast blue heron 2").
- Made with the coder. Researchers can change it, and the Coders page
  can make it from the name or the email address: `k***s@uni.nl` (how many
  first and last characters, 1 and 1 by default, and whether the domain
  stays), or from a name the same way without a domain. Whatever is in it
  goes where pseudonyms go (downloads, assistants): the page says so when it
  is made from a name or an address, because it then holds a hint of who
  the coder is.

### What the researchers see

`[id] [name | email | participant id | pseudonym]`: next to the id, the
first of name, email address and participant id that the coder has and the
researcher may see; else the pseudonym.

## The migration

- Add `name`, `participant_id`, `pseudonym`; drop `coders.id`.
- Existing coders keep their `coder` value as id (only a few pilot studies
  have coders; within those the id stays readable). `name` is that value
  for expert coders, `participant_id` that value for a crowd's coders; each
  gets a pseudonym.
- Crowd sessions without a coder get one (random id, pseudonym, no
  participant id).
- Designs: `coderParam` becomes `participantParam` (stored design versions
  converted by the migration; the design format's schema accepts only the
  new name).

## Endpoints: ids everywhere, details on request

- **Every endpoint names coders by `coder` only** (the random id): sessions,
  progress, links, sets, results, agreement, the deletion log.
- **`listCoders`** gives `coder`, `kind`, `pseudonym`, `created`, and (as
  now) units assigned. With `details=true` also `name`, `email`,
  `participant_id`: only for who may see personal data (a role in the
  study; an API key or assistant only with a scope for it), else 403.
- **The client fetches the coders once** (one cached query) and joins them
  to the ids where it shows coders: names where details are allowed,
  pseudonyms otherwise.
- **Changing a coder** (`PATCH /study/:studyId/coders/:coder`: `name`,
  `email`) and deleting go by id. Making coders takes names (and email
  addresses) and returns the new coders with their ids.

## Names at the edges

Researchers work with names, the database with ids. Translated where people
type or read:

- **Add coders**: a name per line, optionally an email address. With "these
  are email addresses" an address per line: the address becomes the email
  address, and the name a shortened form of it (`k***@uni.nl`; a number
  when two collide), which the researchers can change.
- **A CSV's `coder_set`**: each value is looked up in this order: an email
  address in `coders.email`; else a name; else an exact coder id (so a
  downloaded file can be uploaded again). What isn't found is offered as new
  coders (as now, "Add these coders"). Names keep the rule that they can't
  contain `;` or `#` (the cell's separators).
- **The Units page, coder sets, links, the Coders page**: show the name (or
  the pseudonym without details), never just the id.
- **Links per coder**: the URL holds only the link's secret (as now); the
  link list shows the coder's name next to it, so researchers know which
  link to send. Pick-your-name links show names and look the coder up by
  name (today by `coder_sessions.session->>'coder'`).

## The design format

- `participantParam` (was `coderParam`): the URL parameter with the panel's
  participant id. The editor says "Participant id from a URL parameter
  (e.g. `PROLIFIC_PID`)".
- `$session.coder` is the random id; new: `$session.coder_name`,
  `$session.participant_id`, `$session.email` (the session's verified
  address, where it has one), and `$session.pseudonym`. Conditions compare
  with names in the editor (it shows "is Anna"), stored as ids. Existing
  designs that compare `$session.coder` with a name are converted by the
  migration where the name is a coder of the study, else get a warning.
- `coder_sessions.session` keeps `coder` as the id.

## Results and downloads

- **Every file names coders by `coder`** (the id), and `coders.csv` adds
  their `pseudonym` and `kind`.
- **Coders' details, chosen one by one, with no default**: for each detail
  the study's coders have, the download asks: name (include / leave out),
  email address (include / leave out), participant id (include / hash /
  leave out). The Download button works once each is chosen; the browser
  remembers the last choice per study, shown and changeable. The pseudonym
  is always included. Only who may see personal data gets these choices;
  others get the pseudonyms only.
- **`participant_id_hash`**: the SHA-256 of the participant id exactly as
  stored (the panel's spelling), as hexadecimal, so researchers can still
  match with the panel. The download's `README.txt` says how it is made,
  with a line of R and of Python that computes it, and that it is
  pseudonymised, not anonymous (an id that can be guessed can be found).
- **No hash for names or email addresses**: they are easy to guess, so a
  hash of them would only look safe.

## Deleting a coder's data

- **The dialog asks, and needs an answer to go on**: keep the participant
  ids in the deletion log, or keep only their hash (same hash as above). It
  lists the participant ids with a copy button, to pass on to the panel.
- **The deletion log** keeps the coder id, and the participant id or its
  hash as chosen (the same hash: the id exactly as stored). The hashing of email-like coder ids (`loggedCoder`) is no
  longer needed: ids are random.
- **Search in the deletion log**: paste participant ids; the server hashes
  them and shows which were deleted, and when.
- **Delete all requests**: a button for all open deletion requests at once,
  through the same dialog (`deleteCoders` already takes a list).

## AI assistants (MCP)

- Tools name coders by `coder`, and `listCoders` gives them the
  pseudonyms. `details=true` only with a scope for personal data.
- No other change is needed in the tools: what they return has no names,
  email addresses or participant ids, because no endpoint does by default.

## Study export and import

Ids, pseudonyms and the other columns go along as they are, so results from
before and after an import match by coder. Personal data goes along as
today (email addresses only where the design has coders sign in; names and
participant ids the same way).

## Order of work

1. Contracts: the coder schemas, `participantParam`, `$session` values, the
   endpoints' coder fields.
2. Server: the migration, random ids and pseudonyms, `listCoders` with
   details, the routes by id, sessions and links, pick-your-name, deletion.
3. Client: the coders query and the join, Add coders and the CSV
   translation, the Coders, Units and Links pages, the editor's conditions,
   the deletion dialog and search.
4. Results: `coders.csv`, the personal-data choice, the hash, the README.
5. Docs (`coder-identity.md` first), help topics, CHANGELOG, e2e.

## Open points

- The word lists for pseudonyms: checked later for words that could offend
  in combination.
