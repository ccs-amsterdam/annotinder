# Logging: what is recorded, for how long, and what users see

A proposal, not built. What AnnoTinder records today is spread over a few
places; this plan sorts them into four kinds, each with its own purpose,
retention and audience, and adds two things: key activity per day, and an
account activity list on the Sessions and API keys page.

## The principle

Record what is needed to answer three questions, and no more:

1. **Who changed this study, and how?** (accountability, reproducibility)
2. **Was my account used by someone else?** (security, for the user)
3. **What did the admins do?** (security, for the server)

Never the content of what was done (unit texts, answers, designs are in the
study itself), no request bodies, no IP addresses (below). Each kind of record
has a fixed retention; old rows are deleted by the hourly sweep that already
removes expired login sessions.

## What exists now

| Where | What | Kept |
| --- | --- | --- |
| `security_log` (per user) | logins, identity links, sessions ended (by the user or the provider), API keys made and revoked, study exports, answers reset, studies deleted, study users changed | until the account is deleted |
| `admin_log` | what admins did, by the admin's address | forever |
| `deployment_versions.deployed_by` (+ `via`, `api_key_id`) | who deployed, and whether from the web, a key or MCP | with the study |
| `design_versions.updated_by` | who last saved a design version | with the study |
| `session_deletions` | coders' data deleted, by whom | with the study |
| `api_keys.last_used` | when a key was last used | with the key |
| request log (stdout) | one line per request: method, path, status, time, request id; no query strings, bodies, headers or addresses | Docker's limit: 3 files of 10 MB per service |

## The four kinds

### 1. The study's own history (who did what to this study)

Not a log but part of the study: who made each change that matters, kept as
long as the study (and in its export, without this server's user ids, as
`deployed_by` is now).

- **Deploys, pauses, resumes**: who and how (`deployed_by`, `via`, key) —
  exists.
- **Design versions**: who saved, and how (`updated_by`, plus `via` and the
  key, as for deploys) — add `via`/key.
- **Units and sets uploaded or changed, coders added or deleted, answers
  reset, AI access to results allowed or withdrawn**: one table
  `study_changes` (study, at, user, via, key, what, counts), shown to the
  study's members as a "History" on the Overview. Rows are small and few
  (researchers' actions, not coders').

Coders' own activity is research data (sessions, answers, timings), not
logged separately.

### 2. The account's security log (was my account used by someone else?)

`security_log` as now, per user, with:

- **Events**: logins (provider, second factor, step-up), sessions ended,
  keys made, changed and revoked, sensitive actions (study export, answers
  reset, study deleted, team changed, AI access allowed). Not every request.
- **Retention**: 1 year (`ANNOTINDER_SECURITY_LOG_DAYS`, default 365).
  Long enough to look back on an incident, short enough not to keep a
  history of someone's working days. Typical guidance (ISO 27001, NIS2
  practice) asks for logs that cover the period in which an incident is
  usually found: 6 to 12 months.
- **Size**: with 30-minute sessions, a busy researcher logs in a few times a
  day: about 2,000 rows a year each, a few hundred kilobytes. The index on
  `(user_id, at)` makes a user's recent events one index range.
- **Seen by the user**: "Recent account activity" on the Sessions and API keys
  page, the last 90 days, e.g. "Logged in · Firefox on Linux · with second
  factor", "API key 'laptop R' made", "Study 'X' exported". Something the
  user doesn't recognize is the reason to look.

### 3. Key activity (has this key been used?)

Not a log of requests, but one counter row per key per day:
`api_key_usage (key_id, day, requests, writes)`.

- **Written** with the existing `last_used` update (at most once a minute
  per key, the counts in memory in between), so no extra write per request.
- **Retention**: 90 days.
- **Seen by the user**: per key on the Sessions and API keys page, "used on 5
  of the last 7 days, 1,240 requests", and a small bar per day. An MCP key
  that is busy while you aren't is visible at a glance. Study admins see the
  same for the keys that reach their study (Team), without which studies a
  key touched elsewhere.
- **Size**: one row per active key per day: negligible.

### 4. The admin log

`admin_log` as now, but kept for 2 years (`ANNOTINDER_ADMIN_LOG_DAYS`,
default 730) instead of forever: admin actions are rare, and their history
matters longer than a user's own.

### Not stored: IP addresses

Many services keep the IP address of each login, to show "a login from a new
place". An IP address is personal data, and at a university most logins come
from a few shared addresses, which makes it weak as a signal. The login's
browser description (already stored with the session) and the second factor
say more. Rate limits keep addresses only for the minute they count (as
now). If an operator wants addresses, the proxy in front (Caddy, Cloudflare)
has them, under the operator's own retention.

## Privacy

- Every kind has a purpose, an audience and a retention, listed in the privacy
  statement.
- A user's security log and key activity go with their account; the study's
  history goes with the study.
- Nothing in these records is shown to an AI assistant (MCP).

## Order of work

1. Retention: the hourly sweep deletes `security_log` older than its
   setting, and `admin_log` older than its setting.
2. Key activity per day, and its display per key.
3. Recent account activity on the Sessions and API keys page.
4. The study's history (`study_changes`, `via` on design versions) and its
   display on the Overview.
