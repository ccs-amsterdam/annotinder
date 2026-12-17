# Privacy statement

> **DRAFT, not reviewed.** Written by the developers as a starting point.
> To be reviewed and changed by the owner and the university's privacy
> officer and legal office before it is published
> ([`README.md`](README.md)). Text in `[SQUARE BRACKETS]` must be filled in
> per server. Notes for the reviewer are at the end and are not part of
> the statement.

**This statement is for the AnnoTinder server at `[SERVER ADDRESS]`.**
Other AnnoTinder servers are run by other organisations and have their own
statement.

Version `[DATE]`.

## 1. In short

- AnnoTinder is a tool for research: researchers set up annotation tasks
  and surveys, and coders or participants answer them.
- If you **take part in a study**, the researcher who invited you decides
  what is collected and why, and should have told you. We store it for
  them. Ask the researcher first; you can also contact us.
- If you are a **researcher**, we keep an account for you with the email
  address from your login.
- We use **no advertising, no tracking and no analytics**. We set only
  the cookies the tool needs to work, so there is no cookie banner.
- We don't sell or share data. Some suppliers handle it for us (§6).

## 2. Who we are

This server is run by `[OPERATOR: LEGAL NAME, ADDRESS, REGISTRATION
NUMBER IF ANY]` ("we").

- General contact: `[CONTACT EMAIL]`
- Privacy questions and requests: `[PRIVACY EMAIL]`
- Data protection officer: `[NAME OR OFFICE, CONTACT; OR "none appointed"]`

## 3. Two kinds of data, two roles

**Study data.** Everything in a study (the material that is coded, who
took part, the answers) belongs to the research of the researcher who
made the study. The researcher, or their institution, is the *controller*:
they decide what is collected and why, they are responsible for informing
participants and for a lawful basis, and they are the first contact for
questions and requests about a study. We are their *processor*: we store
and handle the data only to provide the service, under the agreement in
`[LINK TO TERMS / DATA PROCESSING AGREEMENT]`.

**Accounts and running the server.** For researchers' accounts, security
and the technical operation of the server, we are the *controller*.

## 4. What we store, and why

### If you take part in a study (coders and participants)

You don't need an account. Per study, the server stores:

| What | Details |
| --- | --- |
| Your answers | Per question: the answer, when you first gave it and last changed it |
| Response times | Per question: how long it was on screen before you answered and in total, how long the page was hidden meanwhile, and how often you changed the answer. Per unit: when the server handed it to you |
| Your session | Which link you used, when you started, which units you were given, and how the session ended |
| Your device, roughly | The kind of device (phone, tablet, desktop), the browser and the operating system. Not the full "user agent" |
| How your screen looked | The style of keyboard shortcuts, whether the screen was narrow or wide, light or dark theme, and when these changed |
| A participant id | If the researcher's link carries one (for example the id a panel company gave you). It is then also the id the researchers see and download for you (your pseudo-ID), unless they mark such ids personal data (for example when they are email addresses or student numbers); otherwise your pseudo-ID is three random words such as "fast blue heron". The researchers can change your pseudo-ID |
| Other link details | Only the ones the study is set up to keep (for example a condition, or a panel's session id); the researcher can keep some of them with you as a coder, marked as personal data or not |
| Your email address, entered by the researcher | In a study where coders log in, the researcher can enter your name and email address (people the researcher asked to code), so that you can log in for the study; it links you to the account of that address. It is then stored before you ever log in; when you first log in with it where the study requires that, we note when (so the researcher knows the address is right). The researcher can change or remove it, and it is deleted when the researcher deletes you from the study. The researcher should have told you so `[SEE REVIEWER NOTE 9]` |
| Your email address, from logging in | Only in a study where coders log in: the researcher added you by your email address, or you signed up for the study with it; the researcher sees it in the results. In other studies you don't log in: being logged in on this server (for something else) doesn't count, and your address is not stored with the study `[SEE REVIEWER NOTE 8]` |
| Joining and leaving | In a study where coders log in: when you joined (you press **Join** after seeing the study's researchers; nothing is stored before), and when you left it, if you did |
| Who you did team studies with | In a study where coders log in, joining connects you with the study's researchers: you see each other's name and email address while you share a team study, or always if you choose so in your **Team settings**. The connection stays after the study; otherwise each of you sees only a number for the other. Researchers can add private tags to their connections, which only they see. Studies where you take part anonymously connect you with no one |
| A request to delete | If you stop for good and ask for your answers to be deleted, then or later with the deletion link you got, or if you leave a team study and ask for your data to be deleted (§8) |

If you log in, you also get an account like a researcher's (below), without
the right to create studies: your logins are then in the security log, with
the IP address you logged in from.

Not stored about you by AnnoTinder while you code: your name, your IP
address or your location. Without a login, nothing stored links the studies you took part
in: your browser keeps one random id for all studies in a cookie, but the
server stores only a separate code per study derived from it. With a login,
your sessions in different studies carry the same email address.

**Purpose and legal basis:** these are decided by the researcher, for
their research. They should be in the information you got from the
researcher.

**Content from other websites.** A researcher can show images, audio or
video in a study that are loaded from another website. That website then
sees your IP address, as with any web page. The researcher is responsible
for what they include.

### If you are a researcher

| What | Details | Why | Legal basis |
| --- | --- | --- | --- |
| Your account | Your email address, your name as your login provider has it (shown with your address; updated at each login, and every few minutes while you use AnnoTinder), an id from your login provider, whether the provider verified your address, whether your last login used a second factor, when you registered and last logged in, and your display and keyboard settings | To give you access and let colleagues add you to a study by email address | `[TO DECIDE, e.g. performing the agreement with you (the terms of use) / legitimate interest / public task]` |
| Roles and limits | Your role on the server and in studies, your plan and limits, a request to become a researcher if you made one | To decide what you may do | The same |
| An invitation | If a colleague or an admin gives your email address a role, or a researcher adds you as a coder by it, before you ever logged in: that address and the role or the study, waiting for your first login. An invitation only for coding goes when you are deleted from the study or the researcher changes the address | So that you get the role, or code in the study, when you log in | The same |
| Login sessions and API keys | A random key per session or API key, stored only as a hash; for a session also the provider, when it authenticated you and whether with a second factor, your browser and operating system, roughly (for example "Firefox on Linux", not the full "user agent"), and the IP address you logged in from (both so you can recognize the session in your list of sessions), and two tokens the provider issued, stored encrypted: the latest ID token (to end your login there too when you log out) and a refresh token (to check with the provider, every few minutes while you use AnnoTinder, that your login there wasn't ended, for example when you signed out a device in your account settings; it is revoked at the provider when the session ends); for a key its label, what it may do (its scopes) and in which studies, when it expires, when it was made and last used, how many requests it made on each day (and how many of them changed something) with the IP address it was last used from that day, and the AI assistant it was made for if you connected one (an MCP key: the name and web address the assistant gives). An AI assistant you connect gets the study designs and counts the key allows, and a study's data (units, answers, coders by id and pseudo-ID) only where that study's admin allowed AI access to it; never coders' names, email addresses or participant ids | To keep you logged in; for R and Python clients and AI assistants | The same |
| Security log | Your logins: when, with which provider, with a second factor or not, your browser roughly; logins you linked; sessions you ended or your login provider ended; keys you made, changed or revoked; sensitive actions: exports of a whole study, answers reset, a study deleted, who has access to a study, what keys may do in a study, AI deploying or AI access to a study's data allowed or turned off. Each with the IP address it came from. You see the last 90 days of it on the Sessions and API keys page ("Recent account activity"); the server's admins can read it in the database | To detect misuse of accounts, and so you can notice what you didn't do | `[TO DECIDE, e.g. legitimate interest in a secure service; for the IP addresses: legitimate interest in network and information security, GDPR recital 49]` |
| Admin log | Changes that the server's admins made to accounts and studies, with the admin's email address | Accountability | The same |
| A study's history | Who changed what in a study you have a role in (you, by your account) and how: the web, an API key (its label or assistant). Never what was changed (no unit texts, no names). Seen by everyone with a role in the study; it goes with the study, and in a study export without who did it | So the study's team knows who did what | The same |
| Deploy history | Who deployed each version of a study (you, by your account), and how: the web, an API key (its label or assistant) | So the study's team knows who made what live | The same |
| AI access to a study | If you, as a study's admin, allowed AI assistants to deploy and pause the study, or to read its data (answers, unit data): for each, that you did and when, with the statement you confirmed (shown to the study's admins; cleared when it is turned off, and not taken along when the study is exported) | So the study's team knows who decided what AI assistants may do there | The same |
| Your studies | Everything you put in them: see "Study data" in §3 | To provide the service | Processing on your behalf |

You don't give us a password: you log in at `[LOGIN PROVIDER: NAME AND
OPERATOR]`, which has its own privacy statement: `[LINK]`.

**Email.** AnnoTinder itself sends no email. We may write to the address
of your account about the service: a security problem, planned downtime,
or a change of these terms. Not for anything else.

### Technical data

- **IP addresses.** To limit floods and guessing, the application counts
  requests per address and per minute; these counters are deleted after
  about ten minutes. For the security of accounts (to show you your own
  logins and keys, and to look into misuse), it stores the IP address of
  researchers' and logged-in users' logins and sensitive actions (security
  log), of each login session, and the last one per day of each API key,
  for as long as those records are kept (§7). Coders' IP addresses are not
  stored. `[IF THE SERVER IS BEHIND A PROXY: the address is the one the
  proxy passes on, as the operator configured it]`.
- **Server logs.** The application itself writes no log of requests.
  `[DESCRIBE THE WEB SERVER IN FRONT: e.g. "It keeps no access logs" /
  "It keeps access logs with IP addresses for N days, for security"]`.
- **Our proxy and hosting suppliers** process IP addresses and traffic to
  deliver the pages and to stop attacks (§6).

## 5. Cookies and storage in your browser

We use only what the tool needs to do what you ask of it. Nothing here
follows you across websites or is used for statistics or advertising.
That is why you don't see a cookie banner: the law asks for consent for
tracking and other non-essential storage, not for this.

**Cookies:**

| Name | For | Set when | Kept |
| --- | --- | --- | --- |
| `annotinder_device` | A random id that lets you continue a study on the same device without an account. Scripts on the page can't read it | A study accepts your link for the first time | 400 days |
| `annotinder_session` | Keeps a researcher (or a coder who logged in) logged in. Scripts on the page can't read it | You log in | 24 hours; the login itself ends sooner, after 30 minutes in which you didn't use the researcher pages (or your list of studies under Code). Removed at logout (which also logs you out at the login provider) |
| `annotinder_login` | Carries a login from this site to the login provider and back | You start a login | Until you come back from the login provider, at most 10 minutes |
| `[ANY COOKIES OF THE PROXY, e.g. Cloudflare's "__cf_bm" or "cf_clearance": only if the features that set them are switched on]` | Security of the proxy | | |

**Local storage** (data your browser keeps for this site, not sent to us
automatically):

| What | For |
| --- | --- |
| Your colour theme (light or dark), whether shortcut hints are shown and which keys answer, the height of the answer panel | Your display and keyboard preferences |
| Which instructions of a study you have already seen | So that they are not opened again each time |
| The answers to the unit on your screen that are not yet saved | So that they survive an accidental reload. Removed when the unit is saved |
| The list of studies you opened on this device, each with the details from its link (such as a participant id), never the link's secret | The list of your studies on the coder home page |
| For researchers: unsaved edits of a design, and notices you dismissed | So that a crash or reload doesn't lose your work |

You can delete all of this in your browser's settings. Deleting the
`annotinder_device` cookie means the server no longer recognises your
device: you can't continue studies you started without logging in.

## 6. Who else handles the data

We don't sell data and don't share it for anyone else's purposes. These
suppliers handle data for us, each under a data processing agreement:

| Supplier | What for | Where |
| --- | --- | --- |
| `[HOSTING PROVIDER: NAME, COUNTRY]` | The server and the database | `[LOCATION OF THE DATACENTER]` |
| `[BACKUP STORAGE PROVIDER]` | Encrypted backups. The supplier can't read them | `[LOCATION]` |
| `[PROXY PROVIDER, e.g. Cloudflare, Inc. (United States)]` | Passes all traffic to the server, and protects it against attacks. It can technically see the traffic that passes | `[WORLDWIDE NETWORK / EU]` |
| `[LOGIN PROVIDER AND WHO HOSTS IT]` | Researchers' logins | `[LOCATION]` |

**Outside the European Economic Area:** `[EITHER "None of this data
leaves the EEA." OR describe each transfer and its safeguard, e.g. the
EU–US Data Privacy Framework or standard contractual clauses.]`

Researchers download their study data and handle it under their own
institution's rules. Study admins can also export a whole study and move
it to another AnnoTinder server.

## 7. How long we keep data

| Data | Kept |
| --- | --- |
| Study data | As long as the researcher keeps the study. The researcher decides when to delete it. `[IF A LIMIT APPLIES: "Studies that nobody opened for N months are deleted after a warning to the owner."]` |
| Researcher accounts | Until you ask us to delete it. `[OPTIONAL: "Accounts not used for N years are deleted after a warning."]` |
| Login sessions | They stop working after 30 minutes without use, 24 hours after the login, at logout, and when you log in again in the same browser. The record of an ended session (a hash, the provider, times, your browser, the encrypted tokens) is removed within an hour; at once at logout, a new login, or when you end the session on the Sessions and API keys page. A session also ends when you end it at your login provider (signing out a device, or an admin disabling your account there): within 5 minutes of its next use |
| Links to continue on another device | 15 minutes |
| Security log (with IP addresses) | 1 year, then deleted automatically `[OR THE PERIOD SET WITH ANNOTINDER_SECURITY_LOG_DAYS]`; at once when the account is deleted. You see the last 90 days |
| Admin log | 2 years, then deleted automatically `[OR THE PERIOD SET WITH ANNOTINDER_ADMIN_LOG_DAYS]` |
| API keys' use per day (with IP addresses) | 90 days |
| A study's history | As long as the study |
| Invitations nobody used | They stop working after 3 months; `[PERIOD UNTIL REMOVED]` |
| Rate limit counters with IP addresses | About 10 minutes |
| Backups | `[PERIOD, e.g. 60 days]`. Deleted data disappears from the backups when they expire |

## 8. Deleting data

- **Coders and participants.** You can stop a study for good at any
  time. When you do, you get a link with which you can ask for your
  answers to be deleted, then or later; keep it if you may want that. In
  a study where coders log in, you can also leave it on your Code page
  and ask for your data to be deleted there; the page says when it is. The
  link works without logging in, and whoever has it can make the request.
  The researcher sees the request and carries it out. A record that a
  deletion happened is kept, so that the researcher can also remove you
  from data they downloaded earlier: the session's number, your
  participant id if you had one, when you asked, when and by whom it was
  deleted, and how many answers; not the answers `[SEE REVIEWER NOTE 8]`. If
  the researcher doesn't respond, contact us at `[PRIVACY EMAIL]` and
  tell us which study it was (the link you used helps).
- **Researchers** can delete a coder's data and delete a whole study.
  This is immediate and permanent in the database, and disappears from
  backups after `[PERIOD]`. (Resetting answers is not deleting: reset
  answers are set aside and stay in the researcher's download until the
  coder's data or the study is deleted.)
- **Your account.** Write to `[PRIVACY EMAIL]`. Before we delete an
  account, the studies it owns must be deleted or handed over to another
  owner.

## 9. Security

In short: connections are encrypted; researchers log in through a login
provider, and sensitive actions (deleting data, API keys, admin work)
need a recent login (in a study: as its researchers choose, also with a
second factor), and admin work a second factor; session keys and
API keys are stored only as hashes; the database is not reachable from the internet;
`[IF SET UP SO: backups are encrypted before they leave the server]`. No system is
perfectly secure. If something goes wrong with your data, we tell the
researchers concerned and, where the law requires it, the supervisory
authority and you.

To report a security problem: `[SECURITY EMAIL]`.

## 10. Your rights

Under the GDPR you may ask to see the data about you, to have it
corrected or deleted, to limit or object to its use, and to receive it in
a usable format. Where the use rests on your consent, you may withdraw
it.

- About a **study**: ask the researcher, who decides about that data. We
  help them carry it out.
- About your **account**: ask us at `[PRIVACY EMAIL]`. We answer within a
  month.

You may complain to the supervisory authority: `[AUTHORITY, e.g. for the
Netherlands the Autoriteit Persoonsgegevens, autoriteitpersoonsgegevens.nl]`.

## 11. Changes

When this statement changes, the new version is published here with its
date. Researchers with an account are told about important changes by
email.

---

## Notes for the reviewer (not part of the statement)

1. **Facts checked in the code** (November 2026, commit `9b26c2a`): the
   lists in §4 and §5 follow what the server stores
   (`server/src/db/schema/`, `docs/coder-identity.md`, `docs/accounts.md`)
   and what the client keeps in the browser. Cookies: `annotinder_device`
   (`runtime/session.ts`: path `/api/d`, 400 days), `annotinder_session`
   (`researcher/login.ts`: `AUTH_SESSION_MAX`, default 24 hours) and `annotinder_login` (10 minutes,
   path `/api/auth`). Local storage keys: `annotinder:theme`,
   `annotinder:show-shortcuts`, `annotinder:key-mapping`,
   `annotinder:answer-keys`, `annotinder:docked-pane-height`,
   `annotinder:instruction-seen:…`, `annotinder:unit-drafts:<session>`,
   `annotinder:unsent-units:<session>` (finished units not sent yet),
   `annotinder:studies`, `annotinder:design-backup`,
   `annotinder.exampleNotice.<study>`. No session storage, no IndexedDB, no
   cookies set by scripts, and the pages load nothing from other sites
   except what a researcher puts in a study. Check them again at each
   release: several items of the release plan change them (notes 5 and 8).
   The session cookie is sent once, at login, and lasts
   `AUTH_SESSION_MAX` (default 24 hours); the server ends the session after
   `AUTH_SESSION_IDLE` without activity (default 30 minutes:
   `shared/sessions.ts`). If the operator changes these settings, change the
   periods above.
2. **No cookie banner: the reasoning.** The ePrivacy Directive (article
   5(3); in the Netherlands article 11.7a of the Telecommunicatiewet)
   requires consent for storing or reading information on a device,
   except when it is strictly necessary for a service the user asked for.
   Everything listed in §5 is first-party and serves a function the user
   asked for (continuing a session, staying logged in, keeping
   preferences they set, not losing work). Display preferences are the
   weakest case; EU regulators' guidance on the exemption (Article 29
   Working Party, Opinion 04/2012) treats preferences set by an explicit
   user action as exempt. Information is still required, which is what §5
   does. **This changes at once if** analytics, embedded third-party
   widgets, or proxy features that set non-essential cookies are added.
3. **The 400-day device cookie** is long. It matches how long a coder may
   want to come back to a study; the reviewer may prefer a shorter period
   (a code change).
4. **Legal bases in §4** are placeholders on purpose. For a university
   the basis may be the public task; for another operator, the agreement
   with the researcher or legitimate interest.
5. **Deleting an account** is in the app now: a user deletes their own
   from the account menu, and a server admin can delete a user's on request
   (`docs/accounts.md` §5). The studies only that user has a role in are
   deleted with it; an account that owns a study others work in can't be
   deleted until the study is deleted or has another owner. §8 above can say
   so. **Built since:** the hourly sweep (`sweepExpiredSessions`,
   `shared/sessions.ts`, with `deleteOldLogs`, `shared/retention.ts`)
   removes ended login sessions, the security log after
   `ANNOTINDER_SECURITY_LOG_DAYS` (default 365), the admin log after
   `ANNOTINDER_ADMIN_LOG_DAYS` (default 730) and keys' use per day after 90
   days (`docs/security.md` §7). If the operator changes the two settings,
   change the periods in §7. **Still by hand:** studies and accounts nobody
   uses (§7's optional limits).
6. **The lab's own server** can use a shortened version: §2, §4, §5, §7,
   §8, with the university's general privacy statement for the rest, if
   the privacy officer agrees.
7. A Dutch translation may be needed, depending on the participants.
8. **Three things in the code that this statement had to follow**, each
   with an item in the release plan; all three are built now, so check the
   text above against them once more. (a) Built (D15, B2-04; `972692e`,
   `d6d0eb9`): an email address is linked to a coder session only where the
   study has coders sign in (a team: coders the researcher added); a
   crowd's coders never sign in, and a
   browser that is merely logged in gets a session without an email
   (`docs/coder-identity.md` §5). §4 above says so. (b) Built (0.10.0): a
   coder is known by a random id that says nothing about them; their name,
   email address and participant id are kept apart, shown only to who has
   a role in the study, and in a results download only as the researcher
   chooses (a participant id possibly as a hash). The deletion record keeps
   the random id, and of a participant id what the researcher chose: the
   id, or only its hash (`shared/coderDeletion.ts`); never a name or an
   email address. The export of a whole study (for the study's admins)
   holds the coders as they are: names, the email addresses researchers
   gave for their coders, participant ids and pseudo-IDs. The address a
   session signed in with (`coder_sessions.email`) goes along for the
   coders who sign in: a crowd's coders never do
   (`shared/studyExport.ts`).
   (c) Built (`docs/plans/go-live.md`, P-15):
   the results download is kept as a file on the server until the next
   download of that study is made, and is removed when a coder's data or
   the study is deleted and when answers are reset.
9. **Email addresses of named coders, entered by the researcher**
   (`docs/coder-identity.md` §2). In a team's study, the researcher
   keeps a list of the coders (the Coders page): an email address each,
   which the coder signs in with, and optionally a name. So an address is
   stored before its owner has logged in or
   opened the study, on the researcher's word. §4 above says so. Check:
   who informs these coders (the researcher, as controller: the terms of
   use should say they must), and the legal basis. The address is in the
   study's database, on the Coders page for everyone with a role in the
   study, in a results download only if the researcher chooses, and in
   study exports (it is the researcher's own data);
   deleting the coder deletes it, and the deletion record keeps no name or
   address (only the coder's random id).
10. **IP addresses are stored** (decided by the owner, December 2026): in
   the security log, with login sessions and per API key per day, for the
   security of accounts (a legitimate interest, GDPR recital 49), kept as
   long as the records they are in. Behind a proxy the address is the one
   `ANNOTINDER_TRUST_PROXY` says to believe (`docs/security.md` §3); with a
   wrong setting it is the proxy's. Check the legal basis in §4 and that
   coders who log in are told (§4, "If you take part").
