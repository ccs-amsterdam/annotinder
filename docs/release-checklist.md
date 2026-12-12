# Release checklist

What to do before the pilot server and before a release: what is ready,
what is open, and the checks for every release. **Decide** marks a choice for
the maintainer.

## 1. Pilot server

The step-by-step guide is `hosting.md`, "Setting up": from the published
image to AnnoTinder on HTTPS with a login provider. The owner's checklists
for going live are in `plans/go-live.md`.

Ready:

- [x] The guide is for any server with Docker: a reverse proxy on the machine
  does HTTPS, the app listens on `127.0.0.1` only.
- [x] `compose.yml` has the app (the published image of a release), Postgres
  18 and a `db-backup` service with daily dumps in `backups/`. Tested locally
  with the built image: the containers become healthy, the dumps are written,
  and both the restore test of the guide and a full restore work.
- [x] `.env.example` lists every setting, grouped into required and
  optional, with comments.
- [x] `scripts/smoke-test.sh <url> [api key]` checks a running server
  (`hosting.md`, "Smoke test").
- [x] The e2e tests pass against real Postgres (16), not only PGlite.

To do on the server (the guide's steps):

1. **The hostname and DNS**, the server with Docker and a proxy, and the
   app folder ("Setting up", step 1).
2. **The login client** at the provider, with the redirect URI
   `https://<host>/api/auth/callback` (step 2).
3. **Settings** (step 3): `ANNOTINDER_PUBLIC_URL`, `ANNOTINDER_SECRET`,
   `POSTGRES_PASSWORD`, the `OIDC_*` settings and `ANNOTINDER_ADMINS`. Never
   `AUTH_DEV_MODE` or `ANNOTINDER_DEMO`. Run one server process (previews
   and answer limits are per process, `architecture.md` §11).
4. **The first start on the server** (step 4), with the published image of
   the release.
5. **Login with the real provider** (step 7). The automated tests use a mock
   provider only. Check:
   - a researcher without a second factor (the orange shield, its link to
     `OIDC_ACCOUNT_URL`) and an admin with one (`OIDC_MFA_CLAIM`);
   - a step-up for a sensitive action (an API key): signing in again, and
     with a PIN (set, used, five wrong tries, a new sign-in);
   - a coder signing in on a link whose invitation requires sign-in;
   - logging out in one browser leaves another logged in: log in on two
     browsers, log out on one, and the other is still logged in after 5
     minutes (some Keycloak versions end all of a user's offline sessions
     for the client at a logout).

   For 0.10.0, also check on the real server:

   - **Keycloak revocation**: (a) logging out removes the offline session
     from the user's Device activity in Keycloak; (b) ending one session,
     and **End all other sessions**, on the Sessions and API keys page
     removes theirs; (c) signing out a device in Keycloak's account settings ends
     the AnnoTinder session within 5 minutes (AnnoTinder asks for a login
     at the next click); (d) disabling the user in Keycloak, and blocking
     them in AnnoTinder's server admin, end their sessions.
   - **The MCP consent flow** (`api/mcp.md`): the assistant finds the
     login; the consent page first asks to tick that you started this
     connection (a new client, by its name), then for a step-up, and
     comes back to `/research/connect` with the tick kept; **Deny** returns to the client; the MCP key shows
     on the Sessions and API keys page, and revoking it ends the
     connection; a study set to **No AI** doesn't show to the assistant;
     `deploy_study` is refused until the study's AI policy is **AI can
     also deploy and pause**, and then shows a dry run before it deploys.
   - **A claude.ai custom connector** reaches `https://<host>/api/mcp`
     (through Cloudflare, if used) and lists the researcher's studies.
   - **The R OAuth flow** (`api/researcher.md`, "OAuth from R or Python"):
     client id `annotinder-r` with `resource=https://<host>/api` gets an
     API key (audience API, works on `/api`); the consent page first asks
     to confirm the "annotinderr" R package (Continue only once ticked;
     the tick survives the step-up login), then shows AnnoTinder R with
     its logo; `coders:details` shows only when the
     package asks for it, and the key gets it only when ticked.
   - **Live updates behind the proxy** (and Cloudflare, if used): who else
     is active shows in the study's header; a colleague's design save
     shows in the open editor; a second browser on the Results page sees a
     new answer within seconds, without reloading.
   - **Server admin lists**: the Users, Studies and Log pages search, and
     **Show more** reads the next page.
6. **The smoke test with an API key**, and one full study (steps 6 and 7).
7. **Backups:** copy the dumps off the machine, and run the restore test once
   (`hosting.md`, "Backups").
8. **Coders who sign in, by hand.** Use a study whose coders sign in (**How
   coders join**: **Sign in by email**), each coder added by email address
   (the Coders page), with **A set per coder**. Each coder gets
   their own units, under their coder's id; any other address gets 403 `email_not_allowed`.
   The e2e tests sign coders in with the development login
   (`POST /api/auth/dev-login`), not through the login provider.
9. **Move a study.** The tests export and import on PGlite and on
   Postgres 16 (`TEST_DATABASE_URL`). On the pilot server (Postgres 18),
   export a study with answers from Settings and import it (`hosting.md`
   "Moving a study"); compare the two downloads.
10. **Read `security.md`** before inviting anyone outside the team.

## 2. Decisions

1. **Decided: the MCP endpoint** (0.10.0, `api/mcp.md`). An assistant
   gets an **MCP key**, not tokens: 30 or 90 days, chosen on the consent
   page, no refresh tokens; the researcher sees, narrows and revokes it on
   the Sessions and API keys page. Rate limits as in `security.md` §3
   (client registration 10 per minute, the other OAuth endpoints and
   `/api/mcp` 600). A connection works with its user's role in each study,
   as any key does, within the study's **AI policy**, which its ADMINs set
   (study **Settings** → **API and MCP keys**): no AI, design and manage
   (the default), or also deploy and pause, and on their own reading
   answers and unit data. A study's ADMINs see the keys that reach it, MCP
   keys included.
2. **Texts**: the README, the welcome page and the "About AnnoTinder"
   help topic from `philosophy.md` (pending the maintainer).

## 3. Open work

- **R and Python clients** follow the researcher API's names: `study`
  (not job), `links`, `design` (design versions), everything under
  `/api`, experiments (`POST /experiment/:name`, `assignCondition`, in
  the coder API).
- **Answer keys**: the "Create gold values" dialog has no input for a
  range (`3..5`); ranges are typed in the cell.
- **Accessibility**: the researcher UI has about 55 form labels not linked
  to their inputs (`label` without `htmlFor`, or inputs without `id`).
- **Layouts** haven't been checked with `position: fixed` content (in
  `::html` and style blocks).
- The scale question's "Grid (columns)" layout label is unclear.
- Relation questions: the dropdowns show values rather than labels, and
  validation doesn't check for cycles (A → B → A).
- **The design viewer** (`plans/design-viewer.md`) needs real release
  versioning (the packages are all `0.1.0`).

Known limitations, documented rather than fixed:

- A link's settings are cached by the server for up to 60 seconds.
- A unit that a re-upload moves to another coder stays open to the coder
  who coded it (the other coder gets it too).
- A long-running development server's dev user hits the default plan's
  limit of 20 studies; the e2e tests start a fresh database each run.

## 4. Every release

1. Bump the version together, and tag the release `v<release>`: CI builds
   the image with its commit and publishes it (`hosting.md`, "Versions"):
   - `RELEASE` (contracts `version.ts`) and every `package.json` version (a
     server test checks they agree);
   - `CHANGELOG.md`: the heading `## Unreleased` becomes
     `## <release> (<date>)`;
   - `.env.example`: `ANNOTINDER_VERSION`;
   - `README.md`: the raw URLs with the `v<release>` tag, and
     `ANNOTINDER_VERSION`;
   - `hosting.md`: the URLs with the `v<release>` tag, and the
     `ANNOTINDER_VERSION` example.

   The format versions are bumped with the change, not at the release: a
   breaking change to the design schema bumps `DESIGN_FORMAT_VERSION`, to
   the results download `RESULTS_EXPORT_FORMAT_VERSION` and
   `EXPORT_FORMAT_VERSION` (`exportColumns.ts`), to the study export
   `STUDY_EXPORT_FORMAT_VERSION`. Check that the CHANGELOG names each one
   that changed.
2. Migrations only add: change `server/src/db/schema/` and run
   `db:generate`; never edit a released migration.
3. Run the checks: `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
   `pnpm test` and `pnpm test:e2e`. Run `pnpm test:e2e` once with
   `DATABASE_URL` set to an empty Postgres database too, not only on PGlite.
4. Run the benchmark against the release (`hosting.md`, "Capacity"):
   `pnpm bench smoke` (20 seconds on PGlite: that nothing errors), then
   `DATABASE_URL=<a Postgres database of its own> pnpm bench public`, which
   exits with 1 when the launch criteria aren't met (no errors, submit p95
   under 100 ms, next batch p95 under 250 ms). It starts the server itself,
   with development auth and without rate limits, and writes the result to
   `bench/<date>-<preset>-<database>.json` in the repository. Never quote
   capacity from a PGlite run. `server/scripts/load-test.mjs` runs one
   scenario against a server that is already running.
5. After updating a server (`hosting.md`, "Updating"): run
   `scripts/smoke-test.sh` against it, and check the startup lines
   (`docker compose logs app`): the login provider, the admins, and
   where client addresses come from (`ANNOTINDER_TRUST_PROXY`). The server
   doesn't start on Postgres without `ANNOTINDER_SECRET` (32 characters or
   more) and `ANNOTINDER_PUBLIC_URL`, or with a `ANNOTINDER_TRUST_PROXY`
   other than `none`, `proxy` or `cloudflare`.
6. A security read of what changed: authorization and study scoping of
   every new route and id (a study without a role answers 404), CSRF
   (`x-annotinder`), cookies, redirect URLs, markdown and `::html`
   rendering, body sizes per route (`shared/bodyLimit.ts`), which actions
   are sensitive (`security.md` §1).
