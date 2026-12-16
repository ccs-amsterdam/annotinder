# Going live

The owner's checklists for the two servers, the questions that are still
open, and the code they lead to.

- **Part A: the lab's server**, as an invite-only pilot.
- **Part B: the public server** at annotinder.com.
- **Part C: open questions**, each with what it is about and where to
  read more.
- **Part D: code items** still open.

The how-to for almost every line is in [`../hosting.md`](../hosting.md);
the legal drafts are in [`../legal/`](../legal/README.md); updating the
pilot to 0.11 is in [pilot-upgrade-0.11.md](pilot-upgrade-0.11.md). A box
you can't tick is not a reason to stop: write down why, and who decides.

## A. The lab's server: the pilot (invite-only)

The pilot is for the lab and people it invites by name. It runs on a
university VM, with Caddy, without Cloudflare.

**Before you start**

- [ ] **A hostname and DNS.** A name under the university's or the lab's
  domain, and someone who can add the record
  ([hosting, "What you need"](../hosting.md#what-you-need)).
- [ ] **A VM.** Ubuntu 24.04, 2 cores, 4 GB, 40 GB disk is enough for a
  pilot ([sizes](../hosting.md#what-you-need)).
  Ask IT at the same time: are there daily snapshots, where are they kept,
  and does the VM restart elsewhere when its hardware fails
  ([Staying up](../hosting.md#staying-up))?
- [ ] **A quick word with the privacy officer**: "we start a pilot of a
  research tool on a university VM, invite-only, with these people". Ask
  whether it must be registered, and send them
  [`../legal/README.md`](../legal/README.md). You don't need their final
  review to start a pilot inside the university, but they should know.

**Setting up** (hosting, "Setting up", steps 1 to 7)

- [ ] The server set up: Docker and a proxy for HTTPS (the lab's own VM standard).
- [ ] The login client in the lab's Keycloak (step 2).
- [ ] `.env` filled in, with two generated secrets (step 3). The three
  secrets (those two and the login client's) are also in the password
  manager. The startup log shows the right public address. (The server
  doesn't start without `ANNOTINDER_SECRET` and `ANNOTINDER_PUBLIC_URL`.)
- [ ] **First admins**: two people, not one, in `ANNOTINDER_ADMINS`. Each
  has a verified address and a second factor at the login provider
  (steps 3 and 7).
- [ ] Built and started; the smoke test passes, also with an API key
  (steps 4 to 7).
- [ ] One whole study done by hand: create, deploy, code in a private
  window, download, archive (step 7).
- [ ] The checks of `release-checklist.md` §1 that the tests don't cover:
  login with the real provider, a team's coders signing in, moving a
  study.

**Registration: invite-only**

- [ ] In *Server admin › Registration*: "anyone who logs in" **off**, no
  email domains. Decide whether people may send a request to become a
  researcher (handy) or not.
- [ ] Invite each pilot researcher by email address in *Server admin ›
  Users*. **AnnoTinder sends no email**: tell them yourself that they are
  invited and where to log in. An invitation is good for 3 months.
- [ ] Check the default plan in *Server admin › Plans*. It starts at 20
  studies, 50,000 units per study, 200,000 units in total, 5,000 coders and
  2,000,000 answers per study. Consider a smaller default for accounts you
  did not invite (5 studies, 20,000 units, 200,000 answers) and a larger
  plan for the people you did.

- [ ] **A team's coders sign in** at the same login provider as the
  researchers, with the address the study has for them. Check that every
  team coder can get an account there; a crowd needs none
  ([pilot-upgrade-0.11.md](pilot-upgrade-0.11.md), "A team").

**Before real data comes in**

- [ ] **Backups.** The daily dump is written (`dump written` in the
  log). The VM is in the nightly backup, or restic copies the dumps to
  another place ([Backups](../hosting.md#backups)). Check with IT whether
  backups of this data may leave the university.
- [ ] **One restore test, on another machine**, with the date and who
  did it written down here: `[DATE, NAME, HOW LONG IT TOOK]`
  ([The restore test](../hosting.md#the-restore-test)).
- [ ] **Monitoring.** An uptime check on `/api/health` from outside, a
  second check that reaches the database (the health check does not), the
  disk warning, and the backup check
  ([Monitoring](../hosting.md#monitoring)).
- [ ] **A reboot test**: reboot the VM, run the smoke test.
- [ ] **A short privacy note for the pilot**, sent to the pilot
  researchers or put where they can find it: who runs the server, where it
  is, that it is a pilot, what is stored, who to contact. Take it from
  [`../legal/privacy-statement.md`](../legal/privacy-statement.md) §2, §4,
  §5 and §8. The server's own page for this is "About this server" (`/about`): fill in `ANNOTINDER_OPERATOR`, `ANNOTINDER_HOSTING`, `ANNOTINDER_CONTACT`, `ANNOTINDER_PRIVACY_URL` and `ANNOTINDER_TERMS_URL` (`hosting.md`) and send its link.
- [ ] **Tell pilot researchers what a pilot means**: keep your own
  downloads; an update changes the data with it, and going back means
  restoring the dump taken before it, losing what came after
  ([hosting, "Updating"](../hosting.md#updating)); deleting a study asks
  for a fresh login and typing the study's name, and can't be undone; no
  sensitive data yet, unless the privacy officer agreed.
- [ ] **Who to call.** Two people can log in to the VM. Both know where
  the secrets and the restic password are. A contact address for users,
  and one for security reports.
- [ ] Read `../security.md` once more before inviting anyone outside the
  team.

## B. The public server

Everything of part A, on a second server, plus the following. The order
matters: the first block takes the longest and blocks the rest.

**1. Decisions and approvals (start with these)**

- [ ] **Who operates it, legally** (C1).
- [ ] **Cloudflare accepted or not** by the privacy officer (C2).
- [ ] **Where it is hosted**: university VM, EU hosting provider, or
  both (C3).
- [ ] **The legal texts reviewed and approved**: privacy statement, terms
  of use ([`../legal/`](../legal/README.md)). Every `[PLACEHOLDER]` filled
  in.
- [ ] **A data processing agreement on offer**, from the university's
  template or model
  ([outline](../legal/data-processing-agreement-outline.md)), and the
  operator's own agreements with each supplier.
- [ ] **The licence checked** with the university: copyright holder line,
  open-source policy ([licence](../legal/README.md#the-licence-agpl-30-and-what-to-check)).
- [ ] **Registration policy** for the public (C5), and the default limits.
- [ ] **Retention**: how long unused accounts and studies stay, how far
  backups go back (C7). Put the numbers in the privacy statement.

**2. The server**

- [ ] A VM of 4 cores, 8 GB, 80 GB, with the provider's snapshots on
  ([sizes](../hosting.md#what-you-need)). If the
  pilot's VM is reused: a new public address
  ([why](../hosting.md#3-only-cloudflare-may-reach-the-server)).
- [ ] Set up as in part A. One app process, Postgres on the same VM.
- [ ] **A login provider for the public** (C4), with its own registration
  protected against bots, and working email (the provider sends the
  verification and password mails).
- [ ] Hourly dumps, copies at **another** provider, and a restore test on
  another machine ([Backups](../hosting.md#backups)): `[DATE, NAME]`.
- [ ] Monitoring as in part A, plus the daily smoke test with an API key.

**3. The domain and Cloudflare** (only after C2 is answered with yes)

- [ ] List the domain's current DNS records, mail records above all.
- [ ] Is DNSSEC on at the registrar? If so, turn it off a day or two before
  the switch
  ([Domain and DNS](../hosting.md#1-domain-and-dns)).
- [ ] Add the domain to Cloudflare (Free), copy the records, switch the
  nameservers at the registrar, turn DNSSEC on again.
- [ ] The `.nl` domain and `www` redirect to the one public address.
- [ ] TLS mode **Full (strict)**, with an origin certificate in Caddy;
  Always Use HTTPS.
- [ ] The VM's firewall accepts port 443 from Cloudflare only.
- [ ] **The visitor's real address reaches the app**:
  `ANNOTINDER_TRUST_PROXY=cloudflare` in `.env`, and the test
  of [hosting](../hosting.md#4-the-visitors-real-address). Do not open the
  server before this test passes.
- [ ] A cache rule that bypasses the cache for `/api/`.
- [ ] Rocket Loader, Web Analytics, Email Obfuscation, Bot Fight Mode: off
  ([settings](../hosting.md#6-settings-to-turn-off)).
- [ ] One rate limiting rule on `/api/auth/`.
- [ ] Tested through Cloudflare: the smoke test with an API key; coding
  in a private window; an upload near 100 MB; the results download and a
  study export of the largest study you have (the limit of about 100
  seconds: [Limits of the proxy](../hosting.md#7-limits-of-the-proxy)); an
  R or Python client call.

**4. What the public sees**

- [ ] The privacy statement and the terms are published, and who runs the
  server, where each part of it is hosted (VM, database, backups, proxy)
  and the contact addresses are stated: on the server's own information
  page (`/about`; settings `ANNOTINDER_OPERATOR`,
  `ANNOTINDER_HOSTING`, `ANNOTINDER_CONTACT`, `ANNOTINDER_PRIVACY_URL`,
  `ANNOTINDER_TERMS_URL`). The privacy statement and the terms themselves
  live where those two links point: on a page you host elsewhere if the
  server doesn't serve them.
- [ ] Nothing, anywhere, says "hosted in the EU" as a general fact. With
  the Cloudflare proxy on the Free plan it would not be true
  ([Behind the Cloudflare proxy](../hosting.md#behind-the-cloudflare-proxy)).
- [ ] Mailboxes that are read: contact, privacy, security.
- [ ] A one-page incident note: who decides, who tells the researchers,
  the university's procedure for data breaches (C8).
- [ ] `robots.txt` is served (`https://<host>/robots.txt`).

**5. Code that should be in before opening to the public**

From part D: P-12 (accepting the terms), the setting of P-10 (upload size)
and the measuring of P-13 (slow actions). The others can follow.

## C. Open questions

**C1. Who operates the public server?**
The university, a department, a foundation, or the owner personally? It
decides who signs agreements, who is liable, and whose name is in every
legal text. A private person is a bad answer for a service that holds
other institutions' research data. Ask the legal office first.
→ [`../legal/README.md`](../legal/README.md#what-the-owner-must-decide-or-get-checked), decision 1.

**C2. Is Cloudflare acceptable for research data?**
Cloudflare protects the server against attacks, for free, and that is
hard to get otherwise. But it can read all traffic, is a US company, and
on the Free plan serves a visitor from its nearest data centre, anywhere.
The law allows it with the right agreements; the university's policy may
not. If not: an EU proxy company, or no proxy and the hosting provider's
own protection. The lab's server is not affected (no Cloudflare).
→ [hosting, "Behind the Cloudflare proxy"](../hosting.md#behind-the-cloudflare-proxy);
[`../legal/README.md`](../legal/README.md), decision 3.

**C3. Where does the public server run?**
A university VM (free, on premises, but meant for the university's own
work: may it serve the whole world?) or an EU hosting provider (roughly
€15 to €50 a month, a data processing agreement with the provider, and
someone has to pay the bill for years). A mix makes sense as "runs at
one, spare and backups at the other", not as two halves of one system.
→ A standby for later: [hosting, "Staying up"](../hosting.md#staying-up).

**C4. Which login provider for the public server?**
Researchers log in at an outside provider, and the server depends on it:
when it is down, no researcher can log in. The lab's Keycloak (`idp`
realm, where anyone can make an account) is the obvious choice. Then the
lab also runs a public account system: registration that bots will find,
password resets by email, a helpdesk for lost second factors. The
alternative for Dutch universities is SURFconext (no accounts to manage,
but it leaves out researchers elsewhere). Both can't be on at once,
except during a move.
→ [hosting, "Login provider"](../hosting.md#login-provider); `../security.md` §1.

**C5. Who may create studies on the public server?**
The app offers: only invited people; everyone with an address at listed
domains (universities); everyone after an admin approves their request;
or everyone. Open to everyone means strangers can host content and
public links on your domain. A sensible start: listed university domains
get in directly, everyone else sends a request that an admin approves.
That needs an admin who looks at requests every few days.
→ `../accounts.md` §2 and §3.

**C6. Does the app send email?**
No. There is no mail code at all. Consequences: invitations and approved
requests are not announced (tell people yourself); the login provider
sends its own mails and needs a working mail server; and announcements
(downtime, changed terms, an incident) are sent by hand to the addresses
of the accounts. Fine for the start. If automatic mail is wanted later,
it is a feature to plan, with a mail provider as one more supplier.

**C7. How long is data kept?**
The app deletes almost nothing by itself: a study stays until its
researcher deletes it, an account until someone removes it from the
database, and the security log and the admin log stay too. (It does clear
rate limit counters after ten minutes, links to continue on another device
after 15, and the records of expired login sessions whenever someone logs
in.) For a public
server that grows forever, and the law expects a limit. Decide: after how
long without use is a study or account removed (after a warning), how
long are logs kept, and how far back do backups go (which is how long
deleted data survives)? Until P-11 exists, anything promised here is done
by hand.
→ [`../legal/privacy-statement.md`](../legal/privacy-statement.md) §7.

**C8. What happens when something goes wrong?**
A data breach must be reported fast: to the researchers whose studies
are affected, and by the controller to the authority within 72 hours.
The university has a procedure and a team for this. Find out who that
is, write it on one page with the two people who can reach the server,
and publish a security contact address.
→ [`../legal/data-processing-agreement-outline.md`](../legal/data-processing-agreement-outline.md).

**C9. Deleting accounts and studies.**
A study's ADMIN can delete it, and coders' data. The server asks for what
the study's security asks (a fresh login, a second factor), and the app
for the study's name, typed. A user can delete their own account from the
account menu, and an admin a registered user's, both by typing the email
address. What happens to the studies is decided in the code: the studies
only that user has a role in are deleted with the account; the account
can't be deleted while the user owns a study others have a role in, is a
study's only ADMIN, or is the server's only admin (an admin can move a
study to another owner first). Still to decide: whether that is the rule
the owner wants for someone who leaves the university, and who handles a
request by mail from someone who can't log in any more (an admin can do
it in the app).
→ `../accounts.md` §5; `../coder-identity.md` §8.

**C10. How much downtime and data loss is acceptable?**
With one VM and daily dumps: a few hours offline now and then, and in
the rare worst case a day of answers lost. Hourly dumps make that an
hour. A second machine makes it seconds and half an hour, at twice the
cost and more to look after. Pick a level on purpose and tell
researchers what it is.
→ [hosting, "Staying up"](../hosting.md#staying-up),
["Dumps or continuous archiving?"](../hosting.md#dumps-or-continuous-archiving).

**C11. Which licence?**
AGPL-3.0 (or later) is in the repository. The university may own the
copyright and have a say.
→ [`../legal/README.md`](../legal/README.md#the-licence-agpl-30-and-what-to-check).

**C12. Sensitive data on the public server?**
The simplest rule is "no: use your own institution's server for that".
It keeps the public server's risk and paperwork small.
→ [`../legal/terms-of-use.md`](../legal/terms-of-use.md) §5.

**C13. No cookie banner: confirmed?**
The app sets three cookies, all needed to work (the device id, the login
session, and one that lives for the minutes of a login), keeps
preferences and unsaved work in the browser's local storage, and loads
nothing from other sites. So the developers' reading is that no banner is
needed, only the cookie section in the privacy statement. Ask the privacy
officer to confirm. It changes if analytics or
outside widgets are ever added, or if Cloudflare features that set extra
cookies are switched on.
→ [`../legal/privacy-statement.md`](../legal/privacy-statement.md) §5 and
reviewer notes 1 and 2.

## D. Code items

"Before public" means: should be built before the public server opens.
None is needed for the lab pilot.

| Id | What | Why | When |
| --- | --- | --- | --- |
| **P-02** | **The real client address behind Cloudflare** (`ANNOTINDER_TRUST_PROXY=cloudflare`, `server/src/shared/clientAddress.ts`). Open: the test on the real server ([hosting](../hosting.md#4-the-visitors-real-address)), and keeping the list of Cloudflare's ranges up to date | Without it, rate limits lump all visitors of one Cloudflare address together | The test before public |
| **P-18** | **The server information page** (`/about`). Open: a warning in *Server admin* while its settings are empty, and the contact in `/.well-known/security.txt` | Visitors and the privacy statement need to know who runs the server | Before public |
| **P-19** | **Repository basics.** Open: a line on contributions in the README, and a check of the dependencies' licences against AGPL-3.0 | The repository is public | Before public |
| **P-05** | **Turnstile on starting a coder session**, as a study or link option ("check that coders are human"): the widget in the client, `challenges.cloudflare.com` in the Content Security Policy only when configured, a check on the server (`siteverify`) with keys from settings, and a line in the privacy statement. Not on login or registration: those are at the login provider. The caps on sessions per coder id and per address need no outside service | Open links can be filled by scripts | Later |
| **P-07** | **Pages and search engines.** The server sends `X-Robots-Tag: noindex` for every page except `/` (coder links hold a secret; `robots.txt` only asks crawlers not to visit). A social preview image (`og:image`, 1200×630) and `og:url`, which need the server's public address, so the server fills them into `index.html` | `index.html` is one file for all pages, so it can't carry `noindex` without hiding the welcome page | Later |
| **P-08** | **Previews in the database** (marked as preview data, deleted when they expire), instead of in one process's memory (`runtime/preview.ts`) | One of the two things that stop several app servers from working without session affinity; previews also end at every restart | With a second app server |
| **P-09** | **`compose.yml` for an external database**: `DATABASE_URL` from `.env` when set, the `db` and `db-backup` services optional (a compose profile), TLS to the database documented and tested. And a `BACKUP_INTERVAL` for hourly dumps in `db-backup.sh` (it writes one file per day) | A managed Postgres, and dumps more often than daily, need hand edits | With a managed database; the interval before public |
| **P-10** | **Upload size behind a proxy.** A setting for the largest upload that the client shows and checks before sending, or uploads split into parts by the client | Cloudflare's Free and Pro plans refuse requests over 100 MB; the server accepts 256 MB for uploads. A larger upload fails with Cloudflare's error page | Before public (the setting), later (splitting) |
| **P-11** | **Retention tooling.** In *Server admin*: when each account and study was last used, a filter for "not used for N months", and deleting from there. A scheduled clean-up of shadow users whose invitation expired. Later: warnings by email. (Logs and expired sessions are cleared on their own: `security.md` §7.) | The app deletes almost nothing by itself; the privacy statement must state a period | Soon after public |
| **P-12** | **Accepting the terms.** At the first login as a researcher, and again when the terms' version changes: show the terms and the data processing terms, and record who accepted which version and when | A standard data processing agreement as part of the terms only works if acceptance is recorded | Before public |
| **P-13** | **Slow actions behind a proxy.** Measure, on a large study through Cloudflare: making the results download (`POST …/results/export` answers when the whole zip is written), the study export (built in memory before the first byte is sent), the study import, and a deploy. Whatever doesn't start answering within about 100 seconds must stream its answer or run in the background | Cloudflare cuts off answers that take longer to start (error 524) | Before public (measuring) |
| **P-15** | **Results files follow the data.** The results file goes when the study, a coder's data or the answers are deleted, and a download link handed out before stops working. Open: a shared store (S3, [exports-and-files.md](exports-and-files.md)) for several app servers, where a download link made on one server fails on another | The privacy statement says deleting is immediate | With a second app server |
