# Researcher API

Managing studies: designs, units and sets, links, deploying, results. Paths
are relative to `/api`. Called by the researcher UI (`ResearcherApi`), scripts
(R, Python) and other systems (AmCAT).

- Contracts: `researcherEndpoints` in
  [`contracts/src/endpoints/researcher.ts`](../../packages/contracts/src/endpoints/researcher.ts).
- Implementation: [`server/src/researcher/`](../../packages/server/src/researcher/), one file per
  path, with shared queries in [`shared/`](../../packages/server/src/shared/).
- Caller: [`client/src/lib/api/httpResearcherApi.ts`](../../packages/client/src/lib/api/httpResearcherApi.ts).

**From R or Python**: create a study, upload units ([createUnits](#createunits))
and a design version, deploy it (which makes the links), send coders a link,
then download the answers ([listAnnotations](#listannotations)) and the coder
sessions ([listSessions](#listsessions)). `server/src/__tests__/researcherApi.test.ts` does
exactly this.

**Authentication.** A researcher is a user (a login at the provider). Requests
carry one of:

- the **session cookie** from logging in (the researcher UI): same origin
  only, with the header `x-annotinder: 1` (CSRF). See `docs/coder-identity.md` §7.
- a personal **API key**: `authorization: Bearer <key>` (keys start with
  `atk_`). Made in the UI ([createApiKey](#createapikey)) or, without
  login, with the server's `keys` command (`packages/server/README.md`).
  A key has **scopes**, may be limited to some studies, and may expire;
  see below. (An **MCP key**, made when an AI assistant connects,
  works only through `/api/mcp`: [mcp.md](mcp.md).)
- development only (`AUTH_DEV_MODE=1`, as `pnpm dev` sets; localhost only):
  `x-dev-role` / `x-dev-email` (and `x-dev-account-role`, default `admin`).
  `POST /api/auth/dev-login` with `{ email }` (and `x-annotinder: 1`) logs
  in as that address without a provider: the e2e tests and the benchmark
  sign coders in with it.

**Roles.** A user has a role per study: `READ` < `WRITE` < `ADMIN` (the Role
column below is the minimum). A study's creator is its `ADMIN` and owner.
Each user also has an **account role** (`docs/accounts.md`): `user`,
`researcher` (creates studies), `admin` (also the [admin API](admin.md)).
A study the user has no role in answers **404**, like a study that doesn't
exist; 403 is for a role that is too low.

**Scopes.** A key does at most what its scopes allow, on top of the
user's roles (403 `insufficient_scope` otherwise; sessions have every
scope). Keys from 0.9.0 have every scope but `coders:details`: personal data only for a key it was chosen for.
In a study, a key's scopes are also limited by the study
([putStudyKeySettings](#putstudykeysettings)): an API key's by the scopes
its ADMINs let API keys use there at most, an MCP key's by the study's AI
policy. So, per study: **the key's scopes, within the study's limit for
its kind, within the user's role** (`security.md` "Keys").

**Where a key works.** A key's `audience`: `api` (made by hand, or through
OAuth for the resource `<public URL>/api`) works here; `mcp` (made through
OAuth for an AI assistant) works only on `/api/mcp` (403 `wrong_audience` here).

**OAuth from R or Python.** The official packages are known clients, built
into the server with fixed client ids: `annotinder-r` (R) and
`annotinder-python` (Python). They are public clients (no secret): the
authorization request ([mcp.md](mcp.md) "OAuth") has PKCE (S256),
`resource=<public URL>/api` (they get API keys only; the MCP endpoint is
`invalid_target`) and a loopback redirect URI: `http://127.0.0.1:<port>/`,
`http://localhost:<port>/` or `http://[::1]:<port>/`, any port, path `/`.
No registration. The consent page names the package, with its logo, and
first asks the researcher to confirm, with a checkbox, that they started
this with the official package (`annotinderr` for R, `annotinder` for
Python); allowing without that is refused (400 `confirmation_required`).
With httr2:

```r
base <- "https://annotinder.example"
client <- httr2::oauth_client(id = "annotinder-r", token_url = paste0(base, "/api/oauth/token"))
req <- httr2::request(paste0(base, "/api/study")) |>
  httr2::req_oauth_auth_code(
    client,
    auth_url = paste0(base, "/api/oauth/authorize"),
    redirect_uri = "http://127.0.0.1:1410/",
    auth_params = list(resource = paste0(base, "/api"))
  )
```

Known clients are listed in
[`server/src/knownClients.ts`](../../packages/server/src/knownClients.ts):
to add one, add an entry there (id, name, logo, language and package name,
which the confirmation names, and optionally a link) and its logo in the
client (`components/icons`).

**Studies.** A key may be limited to some studies (`studies`, ids):
it then reaches only those (others answer 404, as for a stranger, and
are not in [listStudies](#liststudies)). With `studies:create` it may
create studies, and each one it creates is added to its list. Null: every
study the user has a role in.

| Scope | Gives |
| --- | --- |
| `studies:read` | reading studies: list, overview, designs, unit fields, unit ids (`GET /units`: no data), sets, deployment, its status and pending changes, examples; coders by coder id and pseudo-ID, their sessions (their coder-level answers and `$session` values only with `results:read`); results metadata: agreement, progress per coder and per unit (`results/units`, `results/coders`), counts of answers per option (open values only with `results:read` too) |
| `studies:create` | creating studies: [createStudy](#createstudy), from an example, a recipe (deploying it at once needs `studies:deploy` too) or an export (its deployment comes paused without `studies:deploy`) |
| `studies:write` | saving designs, adding units and sets, adding coders and changing their pseudo-IDs, study settings |
| `studies:deploy` | deploying, pausing and resuming ([putDeployment](#putdeployment)); setting a study's `redirectUrls` ([updateStudy](#updatestudy); they apply at once). The Coders setup (`participantParam`, `selfSignUp`, `maxCoders`) is a draft: `studies:write` sets it, deploying applies it |
| `units:read` | unit content (texts, fields) wherever it appears: units with their data (`units/page`, `units/:id`), sets made from it (`sets/:group/from-column`, `sets/:group/divide`, with `studies:write` too), unit versions, previews, a unit with its answers (`results/units/:unitId`, with `results:read` too), the units' data in the results export |
| `results:read` | the answers themselves: annotations, devices, links, the deletion log, counts of open values, the results export (its `units.jsonl` with `data` only with `units:read` too; else the ids and hashes, to join the answers); writes there need `studies:write` too |
| `coders:details` | with `results:read` (a key with it and without `results:read` is a 400): coders' personal data, their names, email addresses and participant ids (`listCoders?details=true`, the results export with them, sessions' email addresses, the deletion log's participant ids and its search); with `studies:write`, changing the name or email address of a coder who signs in ([updateCoder](#updatecoder)), naming coders by their address in a coder set ([importAssignments](#importassignments), [putSetGroupFromColumn](#putsetgroupfromcolumn)), and refusals that name another coder's name, address or participant id. Through OAuth only for an API key (resource `<public URL>/api`), when the application asks for it with `results:read` and the researcher ticks it; never for an MCP key (through `/api/mcp` no key sees them) |

**Second factor and sensitive actions.** Researchers work without a second
factor; server admin access needs one (else 403 `mfa_required`;
`security.md` §1). **Sensitive actions**
(creating or revoking API keys, resetting answers, deleting coders' data, a
study or one's account, exporting a study, changing a study's ADMINs or who
is a server admin, turning a study's security down) need a step-up: a web
session whose login is at most `AUTH_STEP_UP_MAX_AGE` seconds old, and at
most `AUTH_STEP_UP_IDLE` seconds after it or the last sensitive action (403
`step_up_required`: log in again with `/auth/login?stepUp=1`). Those in a
study need what the study asks instead (its `security`): `stepUp`, that
step-up; `secondFactor`, a login with a second factor (403
`second_factor_required`: log in again with one); neither, only a web
session. They never work with an API key (403 `not_with_api_key`).

**API keys** do everything else their user can do as a researcher, except
managing access: a study's users ([putStudyUsers](#putstudyusers)), the
user's keys and sessions, asking for an account role (web session only,
403 `not_with_api_key`). A key is never an admin: an admin's key works as a
researcher's (`GET /me` answers `role: "researcher"` for it). An MCP key
(made through OAuth for an AI assistant) works only through `/api/mcp`
([mcp.md](mcp.md)); here it gets 403 `wrong_audience`.

**Errors** are `{ error, code?, issues? }` ([README](README.md#errors); a 500
also has `requestId`):

| Status | Meaning |
|---|---|
| 400 | invalid body or parameter (`issues`: what the schema refused); `confirmation_mismatch` (a deletion's `confirm` isn't the name or address); `confirmation_required` (allowing an OAuth client without `confirmed`) |
| 401 | not logged in, no valid API key |
| 403 | a role in the study that is too low; `researcher_required` (the account role); `limit_reached` (the owner's limits); `study_suspended` (a server admin suspended the study: only reading, deleting coders' data and deleting the study still work); `step_up_required`, `second_factor_required`, `not_with_api_key` (sensitive actions, managing access); `wrong_audience` (an MCP key outside `/api/mcp`); `reconnect_required` (more scopes or studies for a key made through OAuth) |
| 404 | not found, or a study the user has no role in |
| 409 | not allowed in this state (e.g. editing a deployed design version) |
| 413 | too large (`request_too_large`, `unit_too_large`) |
| 429 | `rate_limited`, with `Retry-After`: 6000 requests a minute per address and 1200 per user, over all their keys and sessions (`security.md` §3) |

| Endpoint | | Role | Request | Response |
|---|---|---|---|---|
| **Account** | | | | |
| [getAuthOptions](#getauthoptions) | `GET /auth/options` | none | – | `AuthOptionsSchema` |
| [logout](#logout) | `POST /auth/logout` | none | – | `LogoutResponseSchema` |
| [reportActivity](#reportactivity) | `POST /auth/activity` | any | – | – |
| [getMe](#getme) | `GET /me` | any | – | `MeResponseSchema` |
| [requestResearcher](#requestresearcher) | `POST /me/researcher-request` | any | `ResearcherRequestWriteSchema` | `MeResponseSchema` |
| [getAccountDeletion](#getaccountdeletion) | `GET /me/deletion` | any | – | `AccountDeletionSchema` |
| [deleteAccount](#deleteaccount) | `DELETE /me` | any | `ConfirmDeletionSchema` | – |
| [listLoginSessions](#listloginsessions) | `GET /me/sessions` | any | – | `LoginSessionSchema[]` |
| [endLoginSession](#endloginsession) | `DELETE /me/sessions/:id` | any | – | – |
| [endOtherLoginSessions](#endotherloginsessions) | `POST /me/sessions/end-others` | any | – | `EndedSessionsSchema` |
| [listAccountActivity](#listaccountactivity) | `GET /me/activity` | any | – | `AccountActivityPageSchema` |
| [listConnections](#listconnections) | `GET /me/connections` | any | – | `ConnectionSchema[]` |
| [putConnectionTags](#putconnectiontags) | `PUT /me/connections/:userId/tags` | any | `ConnectionTagsSchema` | `ConnectionTagsSchema` |
| [listApiKeys](#listapikeys) | `GET /me/keys` | any | – | `ApiKeyListedSchema[]` |
| [createApiKey](#createapikey) | `POST /me/keys` | any | `ApiKeyWriteSchema` | `ApiKeyCreatedSchema` |
| [editApiKey](#editapikey) | `PATCH /me/keys/:id` | any | `ApiKeyEditSchema` | `ApiKeyResponseSchema` |
| [revokeApiKey](#revokeapikey) | `POST /me/keys/:id/revoke` | any | – | `ApiKeyResponseSchema` |
| [getOAuthRequest](#getoauthrequest) | `GET /oauth/requests/:id` | any | – | `OAuthRequestInfoSchema` |
| [approveOAuthRequest](#approveoauthrequest) | `POST /oauth/requests/:id/approve` | any | `OAuthApproveSchema` | `OAuthRedirectSchema` |
| [denyOAuthRequest](#denyoauthrequest) | `POST /oauth/requests/:id/deny` | any | – | `OAuthRedirectSchema` |
| **Studies** | | | | |
| [listStudies](#liststudies) | `GET /study` | any | – | `{ studies: StudyResponseSchema[], next? }` |
| [createStudy](#createstudy) | `POST /study` | any | `StudyCreateSchema` | `StudyResponseSchema` |
| [copyStudy](#copystudy) | `POST /study/:id/copy` | READ | `StudyCopySchema` | `StudyResponseSchema` |
| [listExamples](#listexamples) | `GET /examples` | any | – | `ExampleSummarySchema[]` |
| [createStudyFromExample](#createstudyfromexample) | `POST /study/from-example` | any | `StudyFromExampleSchema` | `StudyResponseSchema` |
| [createStudyFromRecipe](#createstudyfromrecipe) | `POST /study/from-recipe` | any | `RecipeSchema` | `StudyResponseSchema` |
| [exportStudy](#exportstudy) | `GET /study/:id/export` | ADMIN | – | gzip file |
| [importStudy](#importstudy) | `POST /study/import` | any | the export's bytes | `StudyResponseSchema` |
| [getStudy](#getstudy) | `GET /study/:id` | READ | – | `StudyResponseSchema` |
| [updateStudy](#updatestudy) | `PUT /study/:id` | ADMIN | `StudyUpdateSchema` | `StudyResponseSchema` |
| [deleteStudy](#deletestudy) | `DELETE /study/:id` | ADMIN | `ConfirmDeletionSchema` | – |
| [getStudyUsers](#getstudyusers) | `GET /study/:id/users` | ADMIN | – | `StudyUserResponseSchema[]` |
| [putStudyUsers](#putstudyusers) | `PUT /study/:id/users` | ADMIN | `StudyUsersWriteSchema` | – |
| [listStudyKeys](#liststudykeys) | `GET /study/:id/keys` | ADMIN | – | `StudyKeySchema[]` |
| [getStudyHistory](#getstudyhistory) | `GET /study/:id/history` | READ | – | `StudyHistorySchema` |
| [getStudyKeySettings](#getstudykeysettings) | `GET /study/:id/key-settings` | ADMIN | – | `StudyKeySettingsSchema` |
| [putStudyKeySettings](#putstudykeysettings) | `PUT /study/:id/key-settings` | ADMIN | `StudyKeySettingsWriteSchema` | `StudyKeySettingsSchema` |
| [getOverview](#getoverview) | `GET /study/:studyId/overview` | READ | – | `StudyOverviewSchema` |
| [studyEvents](#studyevents) | `GET /study/:studyId/events` | READ | – | `text/event-stream` of `StudyEventSchema` |
| [reportPresence](#reportpresence) | `POST /study/:studyId/presence` | READ | `PresenceWriteSchema` | – |
| [leavePresence](#leavepresence) | `DELETE /study/:studyId/presence` | READ | – | – |
| **Designs** | | | | |
| [listDesignVersions](#listdesignversions) | `GET /study/:studyId/design` | READ | – | `{ versions: DesignVersionMetaSchema[], next? }` |
| [getDesignVersion](#getdesignversion) | `GET /study/:studyId/design/:id` | READ | – | `DesignVersionSchema` |
| [createDesignVersion](#createdesignversion) | `POST /study/:studyId/design` | WRITE | `DesignWriteSchema` | `DesignVersionSchema` |
| [updateDesignVersion](#updatedesignversion) | `PUT /study/:studyId/design/:id` | WRITE | `DesignWriteSchema` | `DesignVersionSchema` |
| [deleteDesignVersion](#deletedesignversion) | `DELETE /study/:studyId/design/:id` | WRITE | – | – |
| **Units and sets** | | | | |
| [listUnits](#listunits) | `GET /study/:studyId/units` | READ | – | `{ units: UnitMetaSchema[], next? }` |
| [getUnitFields](#getunitfields) | `GET /study/:studyId/units/fields` | READ | – | `UnitFieldSchema[]` |
| [putUnitFields](#putunitfields) | `PUT /study/:studyId/units/fields` | WRITE | `UnitsSpecSchema` | `UnitFieldSchema[]` |
| [listUnitPage](#listunitpage) | `GET /study/:studyId/units/page` | READ | – | `UnitPageSchema` |
| [getUnit](#getunit) | `GET /study/:studyId/units/:id` | READ | – | `UnitResponseSchema` |
| [createUnits](#createunits) | `POST /study/:studyId/units` | WRITE | `UnitsCreateBodySchema` | `UnitResponseSchema[]` |
| [deleteUnit](#deleteunit) | `DELETE /study/:studyId/units/:id` | WRITE | – | – |
| [restoreUnits](#restoreunits) | `POST /study/:studyId/units/restore` | WRITE | `UnitsRestoreBodySchema` | `UnitResponseSchema[]` |
| [listSetGroups](#listsetgroups) | `GET /study/:studyId/sets` | READ | – | `SetGroupResponseSchema[]` |
| [putSetGroup](#putsetgroup) | `PUT /study/:studyId/sets/:group` | WRITE | `SetGroupWriteSchema` | `SetGroupResponseSchema` |
| [putSetGroupFromColumn](#putsetgroupfromcolumn) | `POST /study/:studyId/sets/:group/from-column` | WRITE | `SetsFromColumnSchema` | `SetGroupResponseSchema` |
| [divideUnits](#divideunits) | `POST /study/:studyId/sets/:group/divide` | WRITE | `DivideUnitsSchema` | `DivideUnitsResultSchema` |
| [deleteSetGroup](#deletesetgroup) | `DELETE /study/:studyId/sets/:group` | WRITE | – | – |
| **Links and coders** | | | | |
| [listLinks](#listlinks) | `GET /study/:studyId/links` | WRITE | – | `{ links: LinkResponseSchema[], next? }` |
| [revokeLink](#revokelink) | `POST /study/:studyId/links/:id/revoke` | WRITE | – | `LinkResponseSchema` |
| [reopenLink](#reopenlink) | `POST /study/:studyId/links/:id/reopen` | WRITE | – | `LinkResponseSchema` |
| [renewLinkSecret](#renewlinksecret) | `POST /study/:studyId/links/:id/secret` | WRITE | – | `LinkResponseSchema` |
| [getRecruiterPage](#the-recruiter-page) | `GET /study/:studyId/recruiter` | WRITE | – | `RecruiterPageSchema \| null` |
| [createRecruiterPage](#the-recruiter-page) | `POST /study/:studyId/recruiter` | WRITE | – | `RecruiterPageSchema` |
| [renewRecruiterSecret](#the-recruiter-page) | `POST /study/:studyId/recruiter/secret` | WRITE | – | `RecruiterPageSchema` |
| [deleteRecruiterPage](#the-recruiter-page) | `DELETE /study/:studyId/recruiter` | WRITE | – | – |
| [listCoders](#listcoders) | `GET /study/:studyId/coders` | READ | – | `CoderListSchema` (`{ coders, next?, unassigned }`) |
| [createCoders](#createcoders) | `POST /study/:studyId/coders` | WRITE | `CodersCreateSchema` | `CodersCreatedSchema` |
| [updateCoders](#updatecoders) | `POST /study/:studyId/coders/update` | WRITE | `CodersUpdateSchema` | `CodersCreatedSchema` |
| [assignCoderUnits](#assigncoderunits) | `POST /study/:studyId/coders/assign` | WRITE | `CoderUnitsAssignSchema` | – |
| [importAssignments](#importassignments) | `POST /study/:studyId/coders/assignments` | WRITE | `AssignmentsImportSchema` | – |
| [updateCoder](#updatecoder) | `PATCH /study/:studyId/coders/:coder` | WRITE | `CoderPatchSchema` | `CoderResponseSchema` |
| [makeClaimLink](#makeclaimlink) | `POST /study/:studyId/coders/:coder/claim-link` | WRITE | – | `ClaimLinkSchema` |
| [listCoderUnits](#listcoderunits) | `GET /study/:studyId/coders/units` | READ | – | `CoderUnitsSchema` |
| [deleteCoders](#deletecoders) | `POST /study/:studyId/coders/delete` | ADMIN | `DeleteCodersSchema` | `DeleteCodersResponseSchema` |
| [listSessions](#listsessions) | `GET /study/:studyId/sessions` | READ | – | `{ sessions: CoderProgressSchema[], next? }` |
| [postponeDeletion](#postponedeletion) | `POST /study/:studyId/sessions/:id/deletion-request/postpone` | ADMIN | – | – |
| [listCoderDeletions](#listcoderdeletions) | `GET /study/:studyId/coders/deletions` | READ | – | `{ deletions: CoderDeletionSchema[], next? }` |
| [searchCoderDeletions](#searchcoderdeletions) | `POST /study/:studyId/coders/deletions/search` | READ | `DeletionSearchSchema` | `DeletionSearchResponseSchema` |
| [getDistribution](#getdistribution) | `GET /study/:studyId/distribution` | READ | – | `DistributionResponseSchema` |
| [putDistribution](#putdistribution) | `PUT /study/:studyId/distribution` | WRITE | `DistributionWriteSchema` | `DistributionResponseSchema` |
| **Deploying** | | | | |
| [getDeployment](#getdeployment) | `GET /study/:studyId/deployment` | READ | – | `DeploymentResponseSchema \| null` |
| [putDeployment](#putdeployment) | `PUT /study/:studyId/deployment` | ADMIN | `DeploymentWriteSchema` | `DeploymentResponseSchema` |
| [checkDeployment](#checkdeployment) | `POST /study/:studyId/deployment/check` | READ | `DeploymentWriteSchema` | `DeploymentPlanSchema` |
| [getPendingChanges](#getpendingchanges) | `GET /study/:studyId/deployment/pending` | READ | – | `PendingChangesSchema` |
| [listDeploymentVersions](#listdeploymentversions) | `GET /study/:studyId/deployment/versions` | READ | – | `DeploymentVersionSchema[]` |
| [getDeploymentStatus](#getdeploymentstatus) | `GET /study/:studyId/deployment/status` | READ | – | `DeploymentStatusSchema` |
| [createPreview](#createpreview) | `POST /study/:studyId/deployment/preview` | WRITE | – | `PreviewSessionSchema` |
| [resetAnnotations](#resetannotations) | `POST /study/:studyId/annotations/reset` | ADMIN | `ResetAnnotationsSchema` | `{ retired }` |
| **Annotations** | | | | |
| [listAnnotations](#listannotations) | `GET /study/:studyId/annotations` | READ | query `AnnotationsQuerySchema` | `AnnotationPageSchema` |
| [listUnitVersions](#listunitversions) | `GET /study/:studyId/unit-versions` | READ | query `UnitVersionsQuerySchema` | `UnitVersionPageSchema` |
| [listDevices](#listdevices) | `GET /study/:studyId/devices` | READ | – | `{ devices: DeviceSchema[], next? }` |
| [getResultsAnswers](#getresultsanswers) | `GET /study/:studyId/results/answers` | READ | – | `ResultsAnswersSchema` |
| [getResultsAgreement](#getresultsagreement) | `GET /study/:studyId/results/agreement` | READ | – | `ResultsAgreementSchema` |
| [listResultUnits](#listresultunits) | `GET /study/:studyId/results/units` | READ | – | `ResultsUnitsSchema` |
| [getResultUnit](#getresultunit) | `GET /study/:studyId/results/units/:unitId` | READ | – | `ResultsUnitSchema` |
| [listResultCoders](#listresultcoders) | `GET /study/:studyId/results/coders` | READ | – | `ResultsCodersSchema` |
| [exportResults](#exportresults) | `POST /study/:studyId/results/export` | READ | – | `ResultsExportSchema` |

## Account

Schemas: [`contracts/src/account.ts`](../../packages/contracts/src/account.ts).
Implementation: [`researcher/me.ts`](../../packages/server/src/researcher/me.ts),
[`shared/accounts.ts`](../../packages/server/src/shared/accounts.ts).

### getAuthOptions

`GET /auth/options` → `AuthOptionsSchema`, without authentication: whether
this server has login (`login`), accepts development headers (`devMode`),
while it moves to another login provider, until when the previous one is
accepted (`previous: { until }`, else null), and the provider's account page
(`accountUrl`, `OIDC_ACCOUNT_URL`, else null: the client links to it when a
login is refused because the email address isn't confirmed).

### logout

`POST /auth/logout` (with `x-annotinder: 1`) → `LogoutResponseSchema`,
`{ redirect: string | null }`: ends the login session, clears its cookie,
and revokes the session's refresh token at the provider. `redirect`: where the browser goes to end the login provider's
session too (its `end_session_endpoint` with `id_token_hint`, `client_id`
and `post_logout_redirect_uri`, which brings it back to the home page);
null when there is none (no such endpoint, a session without an ID token,
no provider).

Logging in itself is not a JSON endpoint: the browser opens
`GET /auth/login?returnTo=<path on this origin>`, which redirects to the
provider; the provider redirects back to `/api/auth/callback`, which starts the
session and redirects to `returnTo`. A refused login comes back with
`?loginError=email_unverified|blocked|login_failed|step_up_failed|link_failed`
(`LoginErrorSchema`). Options: `stepUp=1` (a new login for sensitive
actions: the provider authenticates the user again, `docs/security.md` §1); `provider=previous` (the
previous login provider, until `previous.until`); `link=1` (with a session:
adds the login at the current provider to this account, account linking:
only while the server moves providers, from a session of the previous
provider, for a user without a login at the current one; `link_failed`
otherwise, and if that login is someone else's; `docs/security.md` §1). The login is the user of
that identity (`iss` + `sub`), or claims an invitation for its verified
email (`docs/accounts.md` §1).

The session cookie (`annotinder_session`, httpOnly) is sent once, at login,
and lasts `AUTH_SESSION_MAX` seconds (default 24 hours). The server ends the
session sooner after `AUTH_SESSION_IDLE` seconds without activity (default
30 minutes): requests that change something (not `GET`), and
`reportActivity`, are activity (`security.md` §1, "The session"). While the
session is used, the server checks it with the provider every 5 minutes;
a session ended there ends here too (`security.md` §1, "The session
check"). Then requests with the cookie answer 401.

### reportActivity

`POST /auth/activity` (session cookie, `x-annotinder: 1`) → 204: the user
is at work in the client (types, clicks, scrolls) without making requests,
so their session goes on. 401 when the session has ended. The client sends
it while the user is active, at most every 5 minutes.

### getMe

`GET /me` → `MeResponseSchema`: the email the request is authenticated as,
their `name` at the login provider (for display only; null without one),
`accountUrl` (the provider's account page, `OIDC_ACCOUNT_URL`: the Account
settings link, also where a second factor is set up; null without one),
their account `role`, their `limits` and `usage` (studies they own and their
units), an open `researcherRequest`, whether the server takes requests
(`canRequestResearcher`), `twoFactor`: `enabled` (the server asks for a
second factor), `used` (this login had one), `adminOff` (a server admin whose login
had none: admin access is off), and `stepUp`: `until` (until when sensitive
actions work without signing in again: each one moves it on, up to
`AUTH_STEP_UP_MAX_AGE` after the login; null: they need a step-up now).

### requestResearcher

`POST /me/researcher-request` (`{ message }`) → `MeResponseSchema`: asks
the server's admins to become a researcher. 403 if the server takes no
requests, 409 for researchers. Web session only (403 `not_with_api_key`).

### getAccountDeletion

`GET /me/deletion` → `AccountDeletionSchema`: what deleting your account
would do, for the dialog that asks to confirm it (`docs/accounts.md` §5):

- `email`: the address to type to confirm;
- `studies` (`[{ id, name }]`): deleted with the account, with all their
  data: the studies you own and nobody else has a role in;
- `blocking` (`[{ id, name, reason }]`): studies that keep the account from
  being deleted. `reason: "shared"`: you own it and others have a role in
  it; `"last_admin"`: someone else's study in which you are the only ADMIN;
- `lastAdmin`: you are the server's only admin.

### deleteAccount

`DELETE /me` with `{ confirm: <your email address> }` → 204: deletes your
account (logins, sessions, roles, API keys, security log) and the `studies`
of [getAccountDeletion](#getaccountdeletion), and clears the session
cookie. `confirm` is compared without capitals and surrounding spaces: 400
`confirmation_mismatch` if it isn't the address. 409 `account_has_studies`
while `blocking` has studies, 409 `last_admin` for the server's only
admin; nothing is deleted then. Sensitive, as `createApiKey`.

### listLoginSessions

`GET /me/sessions` → `LoginSessionSchema[]`: the browsers you are logged
in on (your live login sessions), the latest activity first: `device`, the
browser and operating system at login ("Firefox on Linux"; null when not
recognized), `created`, `lastActive`, `mfa` (the login had a second
factor), `address` (the client address it logged in from, `docs/security.md`
§7; null when not known) and `current` (the session of this request). Only
in a web session: an API key gets 403 `not_with_api_key`, here and in the
two below.

### endLoginSession

`DELETE /me/sessions/:id` → 204: ends one of your other sessions, and
revokes its refresh token at the login provider, so its session there
ends too. 404 if it isn't one of yours; 409 `current_session` for the
session of this request ([logout](#logout) ends that one). Not sensitive:
ending your own sessions protects the account. Logged as
`session_ended_by_user`.

### endOtherLoginSessions

`POST /me/sessions/end-others` → `EndedSessionsSchema`, `{ ended }`: ends
all your sessions but this one, as [endLoginSession](#endloginsession).

### listAccountActivity

`GET /me/activity?before=&limit=` → `AccountActivityPageSchema`, `{ events,
next? }`: your recent account activity, your security log of the last 90
days (`docs/security.md` §7), newest first, `limit` per page (default 20,
at most 100); `next`: give it as `before` for older entries. Each entry:
`id`, `at`, `event` (contracts `SECURITY_EVENTS`; a newer server may add
others), `address` (the client address of the request that did it; null
when not known), `device` (a login's browser, "Firefox on Linux") and
`details` in a form to show: `provider` (the login provider's host), `mfa`,
`stepUp`, `key` (a key's label), `study` (a study's current name; null for
a deleted study without a recorded name), `count` (sessions ended, answers
reset, users changed). Only your own entries. Web session only, as the
login sessions (403 `not_with_api_key`).

### listConnections

`GET /me/connections` → `ConnectionSchema[]`: the users you did team
studies with (`docs/coder-identity.md` §5): `userId`; `name` and `email`
while you share a study now or the other chose `always` (else null);
`studies`, how many studies you share now; `researcher`, whether they
have a role in any study; and `tags`, your own private tags. Web session
only (403 `not_with_api_key`), never through MCP.

### putConnectionTags

`PUT /me/connections/:userId/tags` with `{ tags }` (at most 20, each 1
to 40 characters on one line; repeated ones count once; empty: none) →
the tags saved. 404 for a user you aren't connected with. Web session
only, as above.

### listApiKeys

`GET /me/keys` → `ApiKeyListedSchema[]`: your keys, revoked ones
included, with their prefix, scopes, studies (null: all), expiry, the AI
application an MCP key was made for (`client`, null for an API key),
when they were last used, `usage` (per day of the last 7, oldest first,
today included, UTC: `{ day, requests, writes }`; a call through MCP counts
once; written at most a minute late, `docs/security.md` §7) and
`lastAddress` (the client address it was last used from in the last 90
days; null: none). Never the keys themselves: the server stores only a hash. Web
session only, as the login sessions (403 `not_with_api_key`).

### createApiKey

`POST /me/keys` with `{ label, scopes, expiresInDays, studies? }`
(`scopes`: at least one, `coders:details` only with `results:read`;
`expiresInDays`: 30, 90, 365, or null for no expiry; `studies`: ids of
studies you have a role in, else 400 `unknown_study`; left out, null or
empty: every study) → `ApiKeyCreatedSchema` (201): a new key, `key` shown
only in this response.
Sensitive: a web session with a step-up (403
`step_up_required`), never an API key (403 `not_with_api_key`). Keys never
do sensitive actions. An expired key gets 401, as a revoked one. Logged
in `security_log` (`api_key_created`).

### editApiKey

`PATCH /me/keys/:id` with `{ scopes?, studies? }` (as in createApiKey;
left out: kept) → `ApiKeyResponseSchema`. Web session only, the key's
owner (403 `not_with_api_key`; 404 for someone else's key). Taking scopes
or studies away always works; giving an API key more (a scope, a study,
or `studies: null` for every study) is sensitive, as createApiKey. A key
made through OAuth only loses scopes and studies: more is 403
`reconnect_required` (connect the application again). A revoked or expired key is 409 `key_inactive`.
Logged in `security_log` (`api_key_changed`, with what it was before).

### revokeApiKey

`POST /me/keys/:id/revoke` → `ApiKeyResponseSchema`. The key stops working
at once (for an MCP key: the AI assistant is disconnected). 404 if it isn't one of
your keys. Sensitive, as `createApiKey`.

### getOAuthRequest

`GET /oauth/requests/:id` → `OAuthRequestInfoSchema`: for the consent page
(`/research/connect?request=<id>`), an application's request to connect:
the client as it names itself, where the browser returns to, the key's
`audience` (`mcp` or `api`, from the resource it asked for) and the
scopes it asks for (`studies:read`, `studies:create`, `studies:write`,
`studies:deploy`, `units:read`, `results:read`, and for an API key
`coders:details`; the consent page ticks all of them but `studies:create`
and `coders:details`). Each load renews the request's 10
minutes (the page first asks for a step-up login when the last one isn't
recent). 404 `request_expired` after 10 minutes, or once answered. See [mcp.md](mcp.md).

### approveOAuthRequest

`POST /oauth/requests/:id/approve` with `{ scopes, studies?, lifetimeDays: 30 | 90 }`
→ `{ redirectTo }`: back to the application with a code, which its token
request exchanges once for a key of the request's audience with these
scopes (at most what it asked for, `coders:details` only with
`results:read` and never for an MCP key; 400 otherwise), studies (as in createApiKey; left out: every
study) and lifetime. Sensitive, as `createApiKey`.

### denyOAuthRequest

`POST /oauth/requests/:id/deny` → `{ redirectTo }`: back to the application
with `error=access_denied`.

## Studies

Schemas: [`contracts/src/study.ts`](../../packages/contracts/src/study.ts), [`overview.ts`](../../packages/contracts/src/overview.ts).
Implementation: [`researcher/study.ts`](../../packages/server/src/researcher/study.ts), [`study.$id.ts`](../../packages/server/src/researcher/study.$id.ts), [`study.$id.users.ts`](../../packages/server/src/researcher/study.$id.users.ts), [`study.$id.keys.ts`](../../packages/server/src/researcher/study.$id.keys.ts), overview in [`overview.ts`](../../packages/server/src/researcher/overview.ts) / [`shared/progress.ts`](../../packages/server/src/shared/progress.ts).

### listStudies

`GET /study` → `{ studies: StudyResponseSchema[], next? }` (a [list](README.md#lists)). The studies the user has a role in (a key: those it reaches, whose key scopes include `studies:read`; with
development headers: all studies), newest first. `?q=` finds studies by
name (as written, whatever its case), and a number (`12` or `#12`) by id.
Read in pages in the database: an `after` that is no study (deleted since)
continues with the studies older than it.

### createStudy

`POST /study` → `StudyResponseSchema` (201). Needs the account role
`researcher` (403 `researcher_required`), within their `studies` limit (403
`limit_reached`); a key needs `studies:create` (also for the other ways of creating a study; a key limited to studies then reaches the new one). The creator owns it and becomes its `ADMIN`. A new study's AI policy is "AI can design and manage", also when an AI assistant created it. (With
development headers the study has no study users, so any development role
gets in.) The `name` is stored without spaces around it (`StudyNameSchema`:
1 to 256 characters after trimming; also in `updateStudy`,
`createStudyFromExample` and a recipe), since deleting a study is
confirmed by typing its name. The body (`StudyCreateSchema`) is
`updateStudy`'s with `kind` (required): who the coders are, `team` (they
sign in by email address; the researchers add them) or `crowd` (by the
link, without signing in), fixed for the study's life
(`docs/architecture.md` §6.1). Also `distribution` (optional, as
[putDistribution](#putdistribution); left out: a team's units are
assigned, a crowd gets all units; 400 for a way of the other kind) and
`security` (optional; left out: neither part). A team has no
`participantParam` and a crowd no `selfSignUp` (400). The response has `kind`, `maxCoders`,
`participantParam` and `selfSignUp`.

### copyStudy

`POST /study/:id/copy` (`StudyCopySchema`: `{ name, kind, design, units }`)
→ `StudyResponseSchema` (201): a new study, as [createStudy](#createstudy)
(the same role, limits and ownership; a key needs `studies:create`), with
what is copied of study `:id`: its latest design version (`design: true`;
reading the study is enough) and/or its draft units with their columns
with a role but `coder_set`, and a crowd's group sets into a crowd
(`units: true`; a key needs `units:read`). At
least one (400). The copy has its own `kind`, no coders, answers or
settings, the kind's default distribution, and isn't deployed. This is
how a study changes from a team to a crowd, or back.

### listExamples

`GET /examples` → `ExampleSummarySchema[]`: the example studies this server
ships (`packages/server/examples/<id>.json`): id, category, title, what it
shows and what to try (`docs/examples.md`).

### createStudyFromExample

`POST /study/from-example` (`{ example, name? }`) → `StudyResponseSchema`
(201): a new study from an example, like `createStudy` (the same role, limits
and ownership): its units and sets, its design deployed (which makes
its links), and its example answers (coders named "Example coder n").
The study's `origin` is the example's id, its `kind` the
example's (`docs/examples.md`). 404 for an unknown example.

### createStudyFromRecipe

`POST /study/from-recipe` → `StudyResponseSchema` (201): a new study from a
recipe (`contracts/src/recipe.ts`), as importing a design file writes one, like
`createStudy` (the same role, limits and ownership), in one transaction:

- `units` (`{ id, data }`; the first unit's fields become the study's),
  `coders`: the coders the researchers add, by email address (`[{ email, name? }]`, as
  [createCoders](#createcoders); each gets an id), and `sets`: role columns by the units' ids
  (`[{ group, sets: [{ name, units, ordered? }] }]`, `group` one of
  `coder_set`, `part_set`, `test_set`, or a crowd's group set by its name). A `coder_set` names
  the recipe's `coders` only, by email address, ignoring case (400 otherwise);
- `design` (`{ formatVersion?, note?, public?, session?, units?, items }`; a design of
  an earlier format is converted, see [createDesignVersion](#createdesignversion)): the first version, saved as a draft that
  may have issues (e.g. questions without an answer type yet). With
  `deploy: true` it is deployed, and must then pass validation. `units`:
  the unit fields, declared (types, descriptions, in their order), as a
  design file has them; the units' values must fit them, and
  fields only the units have are added after them;
- `kind`: who the coders are (`team` or `crowd`, as [createStudy](#createstudy)),
  with a crowd's `participantParam` and the most coders `maxCoders`
  (optional, as [updateStudy](#updatestudy));
- `distribution` (optional, as [putDistribution](#putdistribution)): which
  units coders get; left out, the kind's default.

A recipe has no links: deploying its design makes them. 400
`recipe_invalid` for a unit id used twice, a set naming an unknown unit, a
column defined twice, or a design to deploy that has issues or fails the
deploy's errors ([putDeployment](#putdeployment); those as `deployIssues`); nothing is created then. Example studies are recipes too
(`packages/server/examples/`), with example answers.

### getStudy

`GET /study/:id` → `StudyResponseSchema`.

### updateStudy

`PUT /study/:id` → `StudyResponseSchema`. Rename, set `archived` (hidden from
active lists), `reopenMinutes`: how long coders can go back after
finishing (null: always, the session stays open; three hours by default:
`docs/coder-identity.md` §9), the time to finish: `finishMinutes` (how
long a coder has after they start, 1 minute to a year) and `finishBy` (a
date to finish before; each null: no limit; with both, the earlier
counts; coders get the change at once), or `redirectUrls`: the
deployment settings end items' `redirectSetting` names, e.g. a panel's
return links (`docs/architecture.md` §5); coders get them at once, without
a deploy. Since they can carry coders' `$session` values to another site,
an API key needs `studies:deploy` to set them. `StudyResponseSchema` also has
`suspendedAt` (a server admin suspended the study).

`security` is what the study's sensitive actions need (`StudySecuritySchema`;
"Second factor and sensitive actions" above): `stepUp` (a recent login) and `secondFactor` (a
login with a second factor), both false for a new study unless `POST /study`
sets them. Turning one off is itself a sensitive action, under the security
the study has (403 `step_up_required`, `second_factor_required` or
`not_with_api_key`); turning one on is not.

Who the coders are (`kind`) is fixed when the study is made: a `kind` in
the body is refused (400); [copyStudy](#copystudy) makes a study of the
other kind. These settings go with it (`docs/architecture.md` §6.1).
`maxCoders`, `selfSignUp` and `participantParam` are the Coders setup,
with the distribution: drafts, which a deploy applies
([putDeployment](#putdeployment) `distribution`; the deployed ones are
the deployment's `setup`). Before the first deploy the draft `maxCoders`
counts for adding coders. The others apply when saved:

- `maxCoders`: the most coders the study takes (null: no maximum), every
  coder: past it, adding coders gets 403 `limit_reached`, and the link
  answers 403 `study_full` to a new coder of a crowd or one signing up.
- `selfSignUp` (`{ emailDomain }`, or null: off, the default), a team's only (400 for a
  crowd): anyone signed in with a verified address can join on the link
  as a new coder (`joinedBy: signed_up`); with `emailDomain` (`uni.nl`,
  `*.uni.nl`), only addresses there (`docs/coder-identity.md` §5). A
  draft, like the rest of the Coders setup: deploying applies it.
- `participantParam` (`{ param, pattern?, personalData? }`), a crowd's only (400 for a
  team): individual links, each with a participant id in that URL
  parameter (a link without it doesn't work); null: a single link, and
  everyone who opens it is a new coder. A participant id is pseudonymous
  and a new coder's pseudo-ID; with `personalData: true` it is personal
  data, and new coders get a random pseudo-ID. A draft: deploying
  applies it.
- `groupBalance` (`each` or `combinations`, default `each`): how a crowd's
  coders are balanced over its group sets, each group set on its own or
  the combinations of groups.
- `contactUserId`: the contact person, a user with a role in the study
  (400 `contact_without_role` otherwise; at first whoever made the
  study). Coders see their name and address on a team's join screen, when
  their link was used on another device and when the study is closed to
  them (`docs/coder-identity.md` §2).
- `showContact` (default true): whether a crowd's coders see the contact
  person; a team's always do.

Left out, each field is kept.

### deleteStudy

`DELETE /study/:id` with `{ confirm: <the study's name> }` → 204. Removes
the study and everything in it, also its stored results downloads (a
download link handed out before stops working). `confirm` is the study's
name exactly (surrounding spaces don't count): 400 `confirmation_mismatch`
otherwise. Sensitive: a web session with what the study's `security` asks,
never an API key (403 `not_with_api_key`). Logged in
`security_log` (`study_deleted`). Works on a suspended study too.

### exportStudy

`GET /study/:id/export` → the study export (`application/gzip`, a file
`<study>_<date>.annotinder.gz`): the whole study, coders and answers
included, as gzipped JSON lines (a manifest, `StudyExportManifestSchema`,
then the rows). Study ADMIN, and sensitive: a web session with what the
study's `security` asks, never an API key (403
`not_with_api_key`). Logged in `security_log` (`study_exported`). The
coders go along as they are (ids, how they came in,
pseudo-IDs, names, email addresses, participant ids), and so does the
deletion log, with what was chosen at each deletion. The address a
session signed in with (`coder_sessions.email`, a coder's own login) goes
along for coders who sign in; a session started by the link has none. See
`docs/hosting.md` "Moving a study" and `docs/coder-identity.md`.

### importStudy

`POST /study/import` with the export's bytes as the body → `StudyResponseSchema`
(201): a new study from it, owned by the importer (a researcher, within
their limits). Query: `name` (else the exported one), `coders=false`
(without coders' sessions, devices and answers, and without the coders who
came by the link; the coders who sign in come along, since the units'
`coder_set` names them; links' uses start at 0). Without `studies:deploy` (a key) the
deployment comes paused; else as exported. The
export's rows are migrated to this release first; every id is new and
links get new secrets. 400 `export_invalid` for a file that isn't an
export, comes from a newer release or from a database this release doesn't
know, unpacks to more than 400 MB, or holds something a save or a deploy
would refuse (a study setting, a design version, the deployed design, a row
that refers to a row the file doesn't have); `issues` says what. 403
`limit_reached` if it doesn't fit the importer's limits or this server's
largest unit or answer. The body can be 256 MB. Nothing is created when it
is refused.

### getStudyUsers

`GET /study/:id/users` → `StudyUserResponseSchema[]`: `userId`, email, `name` (at
the login provider, for display; null without one) and role per user; `pending`: invited, not logged in yet; `disabled`: the safeguards
turned the role off (an invitation older than 3 months, or a user back
after a year without a second factor; `docs/accounts.md` §2).

### listStudyKeys

`GET /study/:id/keys` (`ADMIN`) → `StudyKeySchema[]`: the active keys
that reach the study (of users with a role in it, not limited to other
studies): owner email, label, prefix, scopes, studies, the client
it was made for through OAuth (an AI assistant, the R package), expiry, last use, and `usage` as in
[listApiKeys](#listapikeys) (its requests in all the studies it reaches),
but not its addresses: those are its owner's. Never the keys themselves. A key is
revoked or limited by its owner, or loses this study when its owner's
role is removed. What it may do here is also limited by the study's key
settings.

### getStudyHistory

`GET /study/:id/history?before=&limit=` (`READ`; a key needs
`studies:read`) → `StudyHistorySchema`, `{ changes, next? }`: who changed
what in the study, and how (`docs/architecture.md` §8.6), newest first,
`limit` per page (default 20, at most 100); `next`: give it as `before` for
older entries. Each change: `id`, `at`, `what` (an action, contracts
`STUDY_CHANGES`, e.g. `units_uploaded`, `design_saved`, `deployed`,
`paused`, `coders_deleted`, `ai_access_allowed`; a newer server may add
others), `by` (the user's name, else their email address; null for a
deleted account or before an import), `via` (`web`, `key`, `mcp`),
`keyName` (the client the key was made for through OAuth, or else its label; null without one)
and `details`: counts and ids, never content (e.g. `{ units: 200,
replaced: 0 }`, `{ version: 3, designVersionId: 12 }`, `{ count: 2,
coders: ["k7m2q9xt", ...] }`). Every successful write to the study makes
an entry, from the web client, a key or MCP alike; live updates send
`history` with it.

### getStudyKeySettings

`GET /study/:id/key-settings` (`ADMIN`) → `StudyKeySettingsSchema`:
`keyScopes`, the scopes API keys may use in this study at most (by
default all; `studies:create` is in no study), `ai`, the AI policy for
MCP keys (contracts `aiPolicy.ts`): `{ level, data }`, `level` one of
`none` (MCP keys don't see the study), `design` (`studies:read`,
`studies:write`; the default) or `deploy` (`studies:deploy` too), `data`
any of `results` (`results:read`) and `units` (`units:read`), and
`aiConsents`: per setting allowed with a statement (`deploy`, `results`,
`units`), `{ setting, at, by }` (who, their email address; null for a
deleted account).

### putStudyKeySettings

`PUT /study/:id/key-settings` (`ADMIN`) with `{ keyScopes?, ai?, confirmed? }`
→ `StudyKeySettingsSchema`. Web session only (403 `not_with_api_key`).
`ai` is the whole AI policy (`data` must be empty with `level: "none"`,
400). Each setting it turns on that needs a statement (`deploy`,
`results`, `units`) must be in `confirmed`: the ADMIN ticked its
statement (contracts `AI_CONSENT_STATEMENTS`; 400 `statement_required`
otherwise), and is sensitive (what the study's `security` asks);
who and when are recorded, and kept while it stays on. Turning a setting
off needs neither and deletes its record. Logged in `security_log`
(`key_scopes_changed`; `ai_access_allowed` per setting, with the
statement; `ai_access_withdrawn`). A study export takes `keyScopes`
along, but not the AI policy: an import starts with a new study's.

### putStudyUsers

`PUT /study/:id/users` → 204. Replaces the whole list; it must keep at least one `ADMIN` (400 otherwise). Emails are stored lowercased, as accounts are; an email twice in the list is a 400. The role goes to the user who has the address now, or to an invitation (a shadow user) that their first login claims. `restore: true` on an entry turns a `disabled` role on again. Web session only: never an API key, also not through MCP (403 `not_with_api_key`); a change in who is `ADMIN` is sensitive, with what the study's `security` asks. Every change is logged in `security_log` (`study_users_changed`: who went from which role to which). Taking away the contact person's role is a 400 (`contact_without_role`): choose another contact person first. New roles connect their users with the study's joined coders and other researchers (`docs/coder-identity.md` §5).

### getOverview

`GET /study/:studyId/overview` → `StudyOverviewSchema`. Counts for the overview
page: units, role columns with their values' sizes (`groups: [{ name, sets:
[{ name, units }] }]`), coders (total, started, active in the last
24 hours), live answers, finished codings for the live design's loops
(`codings`, and per loop `loops: [{ loop, title, codings }]`), and
answers per day for the last 30 days. "Finished": every question of the
loop has a live answer.

### studyEvents

`GET /study/:studyId/events` → `text/event-stream` (Server-Sent Events): live
updates of the study, for pages that show it. Whenever something in the study
changes (a researcher in the web client, a script with a key, an AI
assistant over MCP, coders at work) the stream sends

```
event: changed
data: {"type":"changed","what":["design"],"by":{"via":"key"}}
```

`what`: the topics that changed (`StudyTopicSchema`): `study` (name,
settings, team and roles), `design`, `units` (units, unit fields, sets),
`coders`, `links`, `deployment`, `results` (answers, coder sessions and their
progress), `history` (the study's history, [getStudyHistory](#getstudyhistory)),
`keys` (the keys that reach the study and its key settings, ADMIN only).
`by.via`: `web`, `key`, `mcp` or `coder`. No content and no other
ids: ask again for what changed. Right after the `retry:` hint, and whenever
it changes, the stream also sends who else is at work in the study
([reportPresence](#reportpresence)), never the stream's own user:

```
event: presence
data: {"type":"presence","who":[{"user":12,"name":"Anna Smith","page":"Design","since":"2026-12-01T10:42:00.000Z"}]}
```

`name`: the user's name at the login provider, else their email address;
`page`: a page of the web client (`StudyPageSchema`); `since`: when they came
to that page. A write says what it changes by its path
(`shared/studyEvents.ts`): deleting coders also `units` and `deployment`
(their answers went); POSTs that only read (`deployment/check`,
`coders/deletions/search`, a preview, a results export) nothing. Coders' activity is at most one `results`
event per 5 seconds per study, and who is coding now (`codingNow` in
[listCoders](#listcoders)) one `coders` event. Other event types may come later; ignore what
you don't know.

The stream starts with a `retry:` hint (ms) and sends a comment (`:
keep-alive`) every 25 seconds; before each, the credentials are checked
again, and the stream ends when they no longer give a role in the study (a
login session that ended, a revoked key, a removed role): connecting again
then answers 401 or 404. At most 10 streams per user at once (429
`too_many_streams`). Opening it is one request against the rate limits, and
no activity of a login session. The web client reads it with `fetch` (its
headers, like any request); `EventSource` can't send `x-annotinder`, so with
a session cookie it gets a 401.

### reportPresence

`POST /study/:studyId/presence` with `{ "tab": "k3x9q2", "page": "Design" }`
(`PresenceWriteSchema`; `tab` an id the browser tab makes up, up to 64
characters; `page` a page of the web client: `Overview`, `Units`, `Design`,
`Coders`, `Deploy`, `Results`, `Settings`, `Preview`) → 204: the
researcher is at work on that page of the study, in that tab. A user with
several tabs is present once, on the page of the tab that sent last. Web sessions only
(API keys, also through MCP: 403 `not_with_api_key`); READ is enough, also in
a suspended study. The web client sends it on the user's input, at most every
45 seconds; 90 seconds after the last one they are no longer present. A new
user, or another page, is a `presence` event on the study's
[event stream](#studyevents); the same page again is none. It is no activity
of the login session (the client reports that with
[reportActivity](#reportactivity)), and no `changed` event. Presence is kept
in the server's memory: a restart forgets it until the next heartbeats.

### leavePresence

`DELETE /study/:studyId/presence` with `{ "tab": "k3x9q2" }`
(`PresenceLeaveSchema`) → 204: the researcher's tab left the study's pages
(the web client sends it with `keepalive` when the page closes); in another
tab they are still present. A `presence` event if who or where changed. The same access as
[reportPresence](#reportpresence).

## Designs

Versions of the study's design, in order of creation. One is **live** (the
deployment's); the latest, if unpublished, is the **draft**
([`docs/client.md`](../client.md) §7).
Schemas: [`contracts/src/design/designVersion.ts`](../../packages/contracts/src/design/designVersion.ts).
Implementation: [`researcher/design.ts`](../../packages/server/src/researcher/design.ts), [`design.$id.ts`](../../packages/server/src/researcher/design.$id.ts).

### listDesignVersions

`GET /study/:studyId/design` → `{ versions: DesignVersionMetaSchema[], next? }` (a [list](README.md#lists)) (id, note, created,
immutable), oldest first: the position is the version number.

### getDesignVersion

`GET /study/:studyId/design/:id` → `DesignVersionSchema`: the whole document.

### createDesignVersion

`POST /study/:studyId/design` → `DesignVersionSchema` (201). A new version.
The body is always the full document, with an optional `note` (what
changed). A draft may be saved while it doesn't pass validation (work in
progress): `items` only has to be a list (`DraftItemsSchema`). The response says whether it is `valid`
(`DesignItemsSchema`: nesting rules, unique names, references), which
deploying and previewing require. Versions also have `updated`,
`updatedBy` (the email of who saved last) and `revision`.

**The design format.** A design version has a `formatVersion` (contracts
`DESIGN_FORMAT_VERSION`, 14): what a write sends may say which format its
design is in (left out: the current one; a newer one is refused).
AnnoTinder 0.9 writes format 1, 0.10 format 2 and 0.11 format 14; formats
3 to 13 come from development builds of 0.11. A design
of format 1 (AnnoTinder 0.9: design files, recipes, scripts) is converted
first (`contracts/src/design/upgrade.ts`), as the database migration
converted stored designs (where coders the researchers named kept their id, the name):
`coderParam` becomes `participantParam`;
`$session.coder` is the coder's random id, so in a design for one open link it
becomes `$session.participant_id` and in a design for named coders (`mode: "coders"`)
`$session.coder_name` (the name: it was the id the researcher gave); and a URL parameter, or
Random groups that selected units, named `coder_name`, `participant_id`,
`email` or `pseudonym` (built-in session values) gets `_param` after
its name, keeping its key in links (`param`), with the references to it.
A design of format 2 (AnnoTinder 0.10) is converted too: the display's
`layouts` goes, and so do who codes (`session.invite`) and a loop's
`divide` and `sameAsPrevious`, which are the study's settings from format 3 on.
Importing a design file, a recipe (`POST /study/from-recipe`, where the
recipe doesn't say them itself) and the database migration hand them to
the study (contracts `formatSettings`: its `kind`, participant id, most
coders and distribution); a design version written through the API loses them.
A design of format 3 is converted too: an experiment
with `draw: "url_param"` becomes `draw: "balanced"` and keeps its `param`,
so the link's value still sets the condition, and a coder without a value
is drawn. A design of format 4 is converted too: a gold check's health
gets the message and redirect of the end item it named. A design of
format 5 is converted too: the items go in blocks (each run of coder items
in a coder block; a branch around unit loops gives its condition to the
blocks inside it, its else items the opposite condition), a loop without
a `practice` placement keeps `spread`, and Random groups that selected
units (`selectsUnits`) link each listed group to the condition set of its
name (`units`). Such Random groups took their groups from the units'
`condition_set` (listed groups gave weights): the database upgrade and a
study import add the ones not listed from the units first; a design file
or a recipe that lists none is refused (400), as it has no units to take
them from. A design of format 6 needs no change: format 7 adds `stop`
items. A design of format 7 is converted too: Random groups whose groups
link condition sets (`units`) become a group set of the units of the
item's name, each group with its condition set's units, and the item
goes; `$var.<name>.` becomes `$coder.groups.<name>.`. For stored designs
the database's data step `0012_group_sets` makes the group sets (also of
the deployed units) and keeps the coders' groups; a design file or a
recipe has no units, so only the item goes. A format 2 loop's `divide.until` becomes a `stop` item at the end
of the loop (reason `agreed`), its `agree` the least coders per unit; for
stored designs the database's data step `0008_until_to_stop_items` does
the same with the study's distribution. A design of format 8 is converted too: a URL parameter named `pseudo_id`
gets `_param` after its name (keeping its key), and `$session.pseudonym`
becomes `$session.pseudo_id`; for stored studies the data step
`0013_pseudo_id` does the same in the return links and the sessions' values.
A design of format 9 is converted too: a stop item's `scope.groups` becomes
`scope.for` (`own` is `group`; `all`, the default, goes). Format 10 also
lets an `experiment` item be directly in a unit loop (`draw: "random"`,
no `param`): a condition per coder and unit. A design of format 10 is
converted too: gold units become check units (`units.gold` is
`units.check`, `goldCheck` is `checkAnswers`, `practiceCheck` is
`practiceAnswers`, and `$unit.test_set` compares with `"check"`); each
checked question names its right-answer column, `answer_<question>`, and
a practice question gets the message `$unit.feedback_<question>`. The
migration `0014_check_units` renames the units' `gold` test sets to
`check`. A design of format 11 is converted too: its unit fields of type
`set`, `test_set` and `group` go (sets are no unit fields). A design of
format 12 is converted too: a URL parameter that isn't a coder detail is a
design variable, so `$session.<name>` becomes `$var.<name>.value`, and an
experiment's stratify `session.<name>` becomes `<name>`; a URL parameter
whose name is also an item's (in any capitals) gets `_param` after its
name, keeping its key in links (`param`). For stored studies the data
step `0017_url_param_variables` moves the sessions' values to the new
name, and the return links read `$var.<name>.value`. A design of format 13
is converted too: an end item directly in a block with a condition is put
in a branch with that condition (an end item goes only in a branch now),
and a stop item gets the scope it had by default, `{ "for": "everyone",
"blocks": "this" }` (the defaults are now the coder's group and every unit
block). Format 14 also lets a branch's `elseChildren` be empty: an
otherwise part with no items yet, shown in the editor.

**Stop items.** A unit loop's `children` can hold `stop` items (directly,
not in a branch): `{ type: "stop", reason, when, scope? }`. `reason` (up
to 60 characters, e.g. `done`) goes with the unit into the results. `when`
lists rules over the questions above the item in the same loop, all of
which must hold: `{ question, agree: n }` (n coders, at least 2, gave the
same answer: nominal with one answer, ordinal or swipe) or
`{ question, value, coders: n }` (n coders answered that option). `scope`:
`for` `everyone` (default: every coder's answers count), `group` (only
those of coders in the same groups of every group set, for that group)
or `me` (the coder's own answers: every rule `coders: 1`; the coder skips
the unit in their later loops; no `blocks`), and `blocks` `this`
(default) or `all` (the unit stops in every loop). A stopped unit goes to no new coder; a coder who reaches the
item skips the rest of the unit ([coder API](coder.md)). Whether a unit is
stopped is worked out from the current answers: a changed answer brings
it back. Test units never stop.

A design version is `{ public, session, units, items }`: `public` what
coders see about the study (`{ title }`, or null), `session` how a coder's
session starts (URL parameters `urlParams`, the normal end `end`, the
display `display`; `{}` without; a URL parameter's key can't be `link`,
`continue`, `login` or `source`: not `valid`). In a crowd a URL parameter can be a coder
detail (`coderDetail: { personalData }`): stored with the coder (`urlDetails`),
not a `$session` value, so the design can't use it. Who the coders are is not in the
design: it is the study's (`kind`, `participantParam`; [updateStudy](#updatestudy)),
and validation takes the participant id as context. `units.fields` the declared unit
fields, `items` the blocks: coder blocks (`type: "coder_block"`, an
optional `label` and `condition`, its `children`: questions, Random
groups, branches and end items) and unit loops (questions, layouts, end
items and branches). On `PUT`,
a left-out `session`, `public` or `units` is kept; `public: null` removes it.

**Unit loops have an `id`** (`loop_1`, `loop_2`, ...; required, unique in
the design). Coders' progress, results and exports refer to a loop by it, so
a client that writes designs (R, Python) must:

- keep the ids of the loops it received, also when it moves, relabels or
  changes a loop;
- give a new loop a new id: `loop_<n>` with a number not used before in the
  design (one above the highest in the design and, if it has them, in the
  study's earlier design versions). Never reuse the id of a deleted loop.

The server never fills in an id: a loop without one is a validation issue
(the draft saves with `valid: false`, deploying is refused). Deploying a
design that lacks a loop coders reached succeeds with a warning.

### updateDesignVersion

`PUT /study/:studyId/design/:id` → `DesignVersionSchema`. Full replace of
items and note; bumps `revision`. 409 once `immutable` (deployed). With
`revision` (the revision the edits are based on): 409
`DesignConflictSchema` (`code: "design_conflict"`, who saved when) if
someone saved since, instead of overwriting their work. Without it, the
save overwrites.

### deleteDesignVersion

`DELETE /study/:studyId/design/:id` → 204. Deletes a draft (for everyone; the
editor offers this only in the versions dialog). 409 once `immutable`.

## Units and sets

Schemas: [`contracts/src/unit.ts`](../../packages/contracts/src/unit.ts), [`unitFields.ts`](../../packages/contracts/src/unitFields.ts), [`sets.ts`](../../packages/contracts/src/sets.ts).
Implementation: [`researcher/units*.ts`](../../packages/server/src/researcher/), [`sets.ts`](../../packages/server/src/researcher/sets.ts).

**Unit fields.** All units of a study have the same fields, each `text`,
`number`, `boolean`, `list`, or `image`, `audio` or `video`; values are
stored typed (`42`, not `"42"`), and `null` is an empty value of any type.
An `image`, `audio` or `video` value is text: an `https://` link to such a
file (or a `data:` URL of that kind; `mediaUrl` in `media.ts`), checked on
upload and when retyped. The first upload sets the fields
(`fieldsOfUnits` in `unitFields.ts`). A later upload must give every
existing field a fitting value (`checkUnitData`; `null` for empty) and may
add fields (`addedFields`): they are appended, and units already stored
have no value for them. New field names are letters, digits and `_`, not
starting with a digit (`UNIT_FIELD_NAME`), so designs can refer to them
as `$unit.<name>`. Deleting all units resets the fields. Clients infer the
types of CSV columns (`inferFieldType`; a column of https links to image,
audio or video files by their extension) and send typed values, with the
types of new link columns in `fields`. The set
columns (`coder_set`, `part_set`, `test_set`, a crowd's group sets) aren't
unit data: the client's CSV upload writes them with
[putSetGroup](#putsetgroup).

### listUnits

`GET /study/:studyId/units` → `{ units: UnitMetaSchema[], next? }` (a [list](README.md#lists)): id, external id, content
hash, `coded` and `deployed` (coders get it) of every unit of the draft,
without data, in id order; `?removed=true`: of the removed units
([deleteUnit](#deleteunit)). Read in pages in the
database: an `after` that is no unit (deleted since) continues with the
units after it.

### getUnitFields

`GET /study/:studyId/units/fields` → `UnitFieldSchema[]`: the study's fields, in
column order: the latest design version's `units.fields`, the design's
one specification of them (`docs/architecture.md` §8.4). Match this static
path (and `/units/page`) before `/units/:id`.

Uploads keep it up to date: new columns are added to the draft design (a
new draft if the latest version is deployed); the first upload (no units
yet) takes its types from the values. A design write without `units`
keeps the fields; deploying a design version that uses an undeclared field is 400
`deploy_invalid` (issue `undeclared_fields`).

### putUnitFields

`PUT /study/:studyId/units/fields` (`{ fields }`) → `UnitFieldSchema[]`: replaces
the draft design's fields. Declare a field the design uses, retype one
(400 if a unit's value doesn't fit, naming the unit, and the value only
with `units:read`), describe one, or remove one the
design doesn't use (409 if it does): its values leave the draft units
(deployed units keep them until the next deploy).

### listUnitPage

`GET /study/:studyId/units/page?offset=0&limit=50&column=&set=&units=&filter=` → `UnitPageSchema`:
a page of units with their data (`limit` at most 200) and the `total`. All
units by id, the units with the [unit ids given](#filtering-by-unit)
(`units`), or with `column` and `set` that set's units in the set's order
(404 for an unknown set). `filter` (JSON, `UnitFilterSchema`, up to 10
conditions a unit must all meet) keeps the units whose columns match:
`{ field, op: "equals", value }` (the value as text; `""`: no value),
`{ field, op: "contains", value }` (ignoring case), `{ field, op: "range",
min?, max? }` (number values, both ends included). `removed=true`: the
removed units instead, with their last content (with `filter`; not
`column`, `set` or `units`).

### getUnit

`GET /study/:studyId/units/:id` → `UnitResponseSchema`, with `data`: a unit
of the draft, or a removed one with its last content.

### createUnits

`POST /study/:studyId/units` → `UnitResponseSchema[]` (201). Up to 200 per
call, all or nothing. Every unit's data must fit the study's fields (400 with
the first problem, e.g. `Unit 'u3': Field 'n' is number, got text`); the
first upload sets them, later ones may add fields. A new field's type comes
from its values; `fields` (`UnitFieldSchema[]`, optional) can give a new
column of text as `image`, `audio` or `video` (every value must then be a
link: `Field 'clip' is audio: "a.mp3" isn't an https:// link`). Other types
given there are ignored. An existing external id is a 409, unless
`overwrite: true`; a unit that was coded (`coded`) also needs
`overwriteCoded: true`. Its answers keep the unit version their coder saw
([listUnitVersions](#listunitversions)); spans may no longer fit the new
text. Units go into the draft: coders get them, or a changed unit's new
version (a new content hash), once they are deployed
([putDeployment](#putdeployment)). A version holds the fields the deployed
design uses (every `$unit.<field>`, span questions' columns, right-answer
columns): a change to another column makes no new version, and a deploy
of a design that starts using a column makes new versions of the units
with a value in it.

A unit's `sets` (optional, `{ "<set column>": <set cell> }`) sets its sets
in those set columns of the draft: a set cell is an object of set names
and the unit's position in each or null (`{"pre": 1}`, `{"overlap": null}`;
`{}`: in none). It replaces the unit's sets in that column; other units
keep theirs. Positions are kept as given, so batches of one file keep
one order; a set whose units have positions for some only is a 400. A
team takes its role columns, a crowd `part_set`, `test_set` and the group
sets it has (400 `unknown_set_column`, naming them); `test_set` one test
set per unit; `coder_set` names coders by id or email address (as
[putSetGroupFromColumn](#putsetgroupfromcolumn); 400 `unknown_coders`) and
only while the researchers assign the units (409 `not_assigning`). Not
unit data, and no unit field.

### deleteUnit

`DELETE /study/:studyId/units/:id` → 204. Takes the unit out of the draft
and its sets (coders keep it until the next deploy). A unit nobody coded
that isn't deployed is deleted. A coded or deployed unit (`coded`,
`deployed`) is *removed*: from the next deploy coders no longer get it and
it counts for no coder's units or progress; its versions and answers stay,
and so does its content, for [restoreUnits](#restoreunits). A removed unit
nobody coded is deleted at that deploy. Uploading a unit with a removed
unit's id restores it with the uploaded content. The study's history says
`unit_deleted` or `unit_removed`. Deleting the last unit resets the fields.

### restoreUnits

`POST /study/:studyId/units/restore` (`{ ids }`, `UnitsRestoreBodySchema`,
up to 1,000) → `UnitResponseSchema[]`. Puts removed units back in the draft
with their last content, in the study's unit fields (null in a field it
lacks; a value of a field the study no longer has is dropped); from the
next deploy coders get them again ([getPendingChanges](#getpendingchanges)
counts them as `restored`). Not their sets. 404 when an id is not a
removed unit of the study; 400 when a value no longer fits its field's
type (upload the unit again instead); 403 `limit_reached` past the
study's limits. Permission as [deleteUnit](#deleteunit).

**Set columns.** Three unit columns have a fixed name and meaning, the
role columns (`docs/architecture.md` §6): `coder_set` (who
codes a unit, for coders with a set of their own), `part_set` (a loop shows one part) and
`test_set` (`overlap`, `practice` or `check`). A crowd also has group sets:
set columns of any other field name, each value a group of units, a unit
without a value for every group (§6.1). Their values are named sets
of units (tables `unit_sets`, `unit_set_members`). The endpoints call a
column a *group* and its values *sets*. Values are at most 128 characters,
without `;` or `#`. A unit can have several values of a `*_set` column, and
one `test_set` type at most. Sets are not part of the unit's data
(changing them is no new unit version), and no unit field. They are
uploaded with the units ([createUnits](#createunits) `sets`), made from a
field ([putSetGroupFromColumn](#putsetgroupfromcolumn)) or written whole.
They are drafts: coders and links get them when they are deployed with
`units: true`.

### listSetGroups

`GET /study/:studyId/sets` → `SetGroupResponseSchema[]`: per set column its values,
each with its unit ids in order and `ordered` (positions were given). The
draft's sets; `?live=true`: the deployed ones (what coders and links get).

### putSetGroup

`PUT /study/:studyId/sets/:group` (`{ sets: [{ name, unitIds, ordered? }] }`)
→ `SetGroupResponseSchema`. Makes or replaces the whole column. `:group` must be a role column, or of a crowd any name a unit field could
have, for a group set (400 otherwise, also for a team); `test_set` takes only `overlap`,
`practice` and `check`, one per unit (400). The unit ids in order: the order coders get
them in, for loops in set order. Only the study's own units (400
otherwise). `coder_set`'s set names are ids of the study's coders who sign in
([createCoders](#createcoders)), as written: with any other name the
request is refused, 400 `unknown_coders`, listing them.

### putSetGroupFromColumn

`POST /study/:studyId/sets/:group/from-column` (`{ column }`) →
`SetGroupResponseSchema`. Makes or replaces the whole column from a unit
field of the draft (400 if there is none): each unit's value names its
sets (contracts `setEntriesOf`): text is one set, a list or a JSON cell
`["x","y"]` several, `{"x": 1}` a set with the unit's position (all or none
of a set's units have one). Empty: no set. For `coder_set` a name is a
coder id or the email address of a coder who signs in (ignoring case; for
a key only with `coders:details`, else an address names no coder); the
rest as [putSetGroup](#putsetgroup), also `unknown_coders` (in `details.coders`).
The field then leaves the units' data and the unit fields. 409
`column_in_use` while the deployed or latest design uses the field; a
deploy makes no unit version for removing a field the design doesn't use.

### deleteSetGroup

`DELETE /study/:studyId/sets/:group` → 204. 409 while the deployed or latest
design uses the column (`coder_set` with a set per coder, a group set
the design reads as `$coder.groups.<set>`, `part_set` with a loop's part).

A column is also filled by [divideUnits](#divideunits), or by the client
(the test units), which then writes it with [putSetGroup](#putsetgroup); a
team's `coder_set` also changes per coder with
[assignCoderUnits](#assigncoderunits), and from a file with
[importAssignments](#importassignments).

### divideUnits

`POST /study/:studyId/sets/:group/divide` (`DivideUnitsSchema`) →
`{ units }`, how many units were divided (for `coder_set`: units given
to a coder). WRITE. `units`: `{ from: "all" }`, `{ from: "ids", ids }`
or `{ from: "filter", filter }` (as [listUnitPage](#listunitpage));
`sets`: the sets' names (for `coder_set` the coders' ids, 404 for one
that is no coder who signs in); `orderBy` and `stratifyBy`: up to 5 unit
fields each (400 for others); `perUnit` (default 1): sets per unit;
`way` (`coder_set` only): `evenly` or `fewest`. With `orderBy` the units
are taken in that order and the sets are ordered; without, shuffled.
`stratifyBy` spreads each combination of values evenly over the sets.
The units divided leave the column's other sets (a set left empty goes);
the rest of the column stays. A group set leaves out the test units;
`test_set` is refused (400). `coder_set` needs a team whose draft
distribution is `own` (409 `not_assigning`), never goes past
`own.codersPerUnit`, and keeps the units each coder has.

## Links and coders

Schemas: [`contracts/src/coder.ts`](../../packages/contracts/src/coder.ts).
Implementation: [`researcher/links.ts`](../../packages/server/src/researcher/links.ts), [`shared/links.ts`](../../packages/server/src/shared/links.ts), [`coders.ts`](../../packages/server/src/researcher/coders.ts), [`shared/studyCoders.ts`](../../packages/server/src/shared/studyCoders.ts), [`shared/coderDeletion.ts`](../../packages/server/src/shared/coderDeletion.ts), [`shared/progress.ts`](../../packages/server/src/shared/progress.ts).
The coders and their ids: [`docs/coder-identity.md`](../coder-identity.md) §2.
See [`docs/coder-identity.md`](../coder-identity.md) for what links do.

Links are not created by hand: the first deploy makes the study's one
link, an "Open link" ([putDeployment](#putdeployment)), for a team and a
crowd alike. A crowd takes part by it; a team's coders open it and sign
in with their email address. A **retired** link (`retiredAt`) takes no new coders (403
`link_inactive`); coders who started keep working. A study whose links are
all retired gets a new one at its next deploy. A link has no settings of
its own (the study's `maxCoders` as deployed caps its coders, [updateStudy](#updatestudy)).

### listLinks

`GET /study/:studyId/links` → `{ links: LinkResponseSchema[], next? }` (a [list](README.md#lists), read in pages in the database), active links
first (then by id), with `label` ("Open link"), `uses`, `created`,
`revokedAt` and `retiredAt`. The address to send a coder is
`<server>/code/<publicId>?link=<secret>`, with the study's `publicId` (from
`GET /study/:id`), not its `id`.

### revokeLink

`POST /study/:studyId/links/:id/revoke` → `LinkResponseSchema`. No new
coders from this link; coders who already started keep working. A redeploy
keeps it revoked.

### reopenLink

`POST /study/:studyId/links/:id/reopen` → `LinkResponseSchema`. Undoes a
revoke: new coders can start with the link again.

### renewLinkSecret

`POST /study/:studyId/links/:id/secret` → `LinkResponseSchema`. A new
secret: the old address stops working (e.g. it was shared too widely);
coders who already started keep working.

### The recruiter page

The recruiter page of a crowd's study is a read-only page for whoever recruits its
participants (a panel company, a research assistant), reached without
signing in at `<server>/recruit/<publicId>#<secret>`. It shows the study's
public title, its link with the URL parameters it takes, where participants
are sent at the end, and how many sessions of coders who came by the
link started and ended (in all, and
per day for the last 14 days; the researchers' own sessions on the link
left out). No answers, coder ids, participant ids or email addresses.
Schemas: [`contracts/src/recruiter.ts`](../../packages/contracts/src/recruiter.ts);
implementation: [`researcher/recruiter.ts`](../../packages/server/src/researcher/recruiter.ts),
[`shared/recruiter.ts`](../../packages/server/src/shared/recruiter.ts). The
page reads its data from the public `GET /recruit/:publicId`
([README.md](README.md)). Like the link, managing it needs WRITE, and a key
`results:read` (and `studies:write` to change it).

- `GET /study/:studyId/recruiter` → `{ secret, created }`, or `null`
  without a page.
- `POST /study/:studyId/recruiter` → `{ secret, created }`: makes the page,
  with a new secret (as unguessable as a link's); a page that exists stays
  as it is. 409 `no_link_join` unless the study's coders are a crowd.
- `POST /study/:studyId/recruiter/secret` → `{ secret, created }`: a new
  secret; the old address stops working. 404 without a page.
- `DELETE /study/:studyId/recruiter` → 204: turns the page off; its address
  stops working.

The study's history records each change (`recruiter_page_made`,
`recruiter_page_renewed`, `recruiter_page_off`). A study export leaves the
page out.

### listCoders

`GET /study/:studyId/coders` → `CoderListSchema`: `{ coders:
CoderResponseSchema[], next?, unassigned }` (a page of the coders in the
order they were made: `created`, then `coder`; `?limit=`, and
`?after=<coder id>`, the `next` of the page before). Per coder:

- `coder` (their random id, local to the study, never changed),
  `joinedBy` (how they came in, never changed: `invited`, the researchers
  added their email address; `signed_up`, they joined on the link with
  self sign-up; `participant_id`, a link with a participant
  id; `public`, a link without one), `blockedAt` (when the researchers blocked them, or null), `blockMessage`
  (what a blocked coder sees; null: the default text), `access` (whether
  they can go on, by their latest session: `open`, `finished`,
  `screened_out`, `blocked`, `paused` or `timed_out`), `pseudoId` (the participant id where it fits and the study doesn't mark participant ids personal data, else a readable id, e.g.
  "fast blue heron"), `urlDetails` (a crowd's coder's values of the URL parameters that the Study entry marks a coder detail, from their first link: those not marked personal data, all of them with `?details=true`) and `created`.
- With `?details=true` also their personal data: `name` (of a coder who
  signs in), `email` (the address the researchers know them by, or null),
  `emailVerifiedAt` (when the coder first signed in as this coder;
  null: not confirmed, also after the address
  changed), `account` (of a coder who signs in: `registered`, linked to an
  account; `address`, to an address whose owner hasn't logged in yet;
  `none`, to no one: they need a claim link) and `participantId` (the id from the link, or null). Only for who
  may see personal data (a role in the study; through an API key only with
  the scope `coders:details`, never through MCP), else 403
  (`docs/coder-identity.md` §2).
- Their units, for coders who sign in (null for coders who came by the link): `assigned`, the units
  of their set in the deployed `coder_set`; `assignedDraft`, in the
  draft's; `draftDiffers`, whether those are other units (deploying the
  units applies the draft); `remaining`, the deployed ones none of their
  sessions answered.
- `done`: the units their sessions answered (also test units, and units
  that were theirs before); `sessions`: how many sessions they started;
  `lastActive`: their latest answer, or null; `lastSession`: their latest answer or session start, or null.
- `groups`: a crowd's coder's group in each group set (group set → group,
  by their latest session; `{}` before their first unit block).
- `codingNow`: they have the coding screen open now (a live updates
  stream of theirs is open, `docs/api/coder.md` "coderEvents"). When it
  changes, the study's live updates send `coders` (by `coder`, at most every
  5 s).

`unassigned`: the units in no coder's set, test units aside: `live`, of
the deployed units with the deployed sets (null before the first deploy;
e.g. after a coder was deleted), and `draft`. The list is not sorted for
the reader: clients sort it (the researcher UI does, by any column).

### createCoders

`POST /study/:studyId/coders` (`CodersCreateSchema`: `{ coders: [{ email,
name? }] }`, 1 to 5000 coders) → 201 `{ coders:
CoderResponseSchema[] }`, the new coders in the order given, with their
ids, pseudo-IDs and details. WRITE. A team's only (400 for a crowd, whose
coders come by the link). Makes coders who sign in
(`joinedBy: invited`), each with a random id and a pseudo-ID. They get
units as the study's distribution says. Within the owner's limits on
coders (`codersPerStudy`, `signInCodersPerStudy`) and the study's
`maxCoders` as deployed (the draft's before the first deploy; 403 `limit_reached`). The email
address is required; a name is optional (1 to 64 characters, without
spaces at its ends, control characters, `;` or `#`, 400 otherwise; not
unique), and else taken from the coder's login at their first sign-in.
Each coder is linked to the login of their address: its account, else a
shadow user that the owner's first login takes over
(`docs/coder-identity.md` §2); an address whose account is a coder of the
study already (by another address it has now) is refused with 409
`coder_exists` too.
All or nothing: an email address that is given twice,
or that a coder of the study has already (ignoring case), refuses the
request with 409 `coder_exists`, naming them (another coder's only to who
may see coders' details, see the scopes above). Email addresses are stored in
lower case.

### updateCoders

`POST /study/:studyId/coders/update` (`CodersUpdateSchema`:
`{ coders, blocked?, blockMessage?, maxUnits? }`, `coders` 1 to 5000
coder ids, `blocked` or `maxUnits` given, 400 otherwise) →
`{ coders: CoderResponseSchema[] }`, the coders as they are then. WRITE,
scope `studies:write`. Applies at once, without a deploy, also while they
code:

- `blocked`: `true` blocks them: they can't continue (their requests get
  403 `coder_blocked`, except their session, Stop for good, the continue
  link, devices and asking for deletion), and the units reserved for them
  are free again. Their answers stay. `blockMessage` (1 to 2000
  characters) is what they see; left out, the default text. Blocking a
  blocked coder again changes the message and keeps when they were
  blocked. `false` lifts the block and clears the message.
- `maxUnits`: the most units each of these coders codes per part with
  `divided`, in place of `divide.unitsPerCoder.max`; `null` uses the
  study's again. Stored on the coder (`CoderResponseSchema.maxUnits`).

404 when one of the ids is no coder of the study; nothing changes then.

### assignCoderUnits

`POST /study/:studyId/coders/assign` (`CoderUnitsAssignSchema`:
`{ changes: { coder, units }[] }`, 1 to 5000 changes, `units` a whole
number that isn't 0) → 204. WRITE, scope `studies:write`. Changes the
draft's `coder_set` (deploying applies it), for a team whose draft
distribution is `own` (409 `not_assigning` otherwise). `units > 0` adds
that many units to the coder, those with the fewest coders first, never
beyond `own.codersPerUnit`; `units < 0` takes away that many units the
coder hasn't coded, those with the most coders first. Test units are not
touched. All or nothing: 409 `assignment_short` (naming the coders) when
a change doesn't fit, 404 for an id that is no coder of the study who
signs in. Contracts
[`assignUnits.ts`](../../packages/contracts/src/assignUnits.ts) has the
same `Assignment` the client previews with.

### importAssignments

`POST /study/:studyId/coders/assignments` (`AssignmentsImportSchema`:
`{ rows: { id, email, order? }[] }`) → 204. WRITE, scope `studies:write`;
a key also needs `coders:details` (403 `insufficient_scope`), as the coder
set then tells which coder has an address.
Replaces the draft's `coder_set`: each row gives the unit with that unit
id to the coder who signs in with that address (ignoring case). A
coder's set is ordered by `order` when all of their rows have one (400
when only some do). 400 for unit ids the draft doesn't have, and 400
`unknown_coders` (`details.coders`) for addresses without a coder.

### updateCoder

`PATCH /study/:studyId/coders/:coder` (`{ name?, email?, pseudoId? }`, at
least one; `name: null` for none) → `CoderResponseSchema`. WRITE. Changes
a coder, by id: the name and email address of a coder who signs in, any coder's
pseudo-ID; the id never changes. 404 for an unknown coder, 400 for a
name or address for a coder who came by the link, 409 `coder_exists` for another coder's
address or pseudo-ID (ignoring case; the address named only
to who may see coders' details). A key changes a name or an address only
with `coders:details` (403 `insufficient_scope`); a pseudo-ID with
`studies:write`. A new address links the coder to that address's login
(as createCoders), and ends any claim link; a session keeps the address
it started with. A changed address isn't confirmed (`emailVerifiedAt:
null`) until the coder signs in.

### makeClaimLink

`POST /study/:studyId/coders/:coder/claim-link` → `ClaimLinkSchema` (`{
token, expiresAt }`). WRITE, and only for who may see coders' details
(a key with `coders:details` and `results:read`; never through MCP; 403
`insufficient_scope`). A new claim link for a team's coder who isn't
linked to an account (404 for an unknown coder, 400 for a crowd's, 409
for one with an account): whoever signs in through
`/code/<publicId>/join?key=<token>` becomes that coder
(`docs/coder-identity.md` §5). The token is shown this once; only its
hash is stored. It works once, until `expiresAt` (30 days), and replaces
the coder's earlier link. Logged as a study change (`claim_link_made`).

### listSessions

`GET /study/:studyId/sessions` → `{ sessions: CoderProgressSchema[], next? }` (a [list](README.md#lists), newest first, read in
pages in the database; an `after` that is no session continues with the
older ones). Query (`SessionsQuerySchema`): `q` finds sessions by their
coder's pseudo-ID or coder id, and a number (`12` or `#12`) by session
id; for who may see coders' details (`coders:details` and `results:read`
for a key) also by the coder's name, email address or participant id, and
by the address the session signed in with where the study shows it.
`coder=<coder id>`: only that coder's sessions; `requested=true`: only sessions with a deletion request; `signedIn=true`:
only sessions signed in with an email address the caller is shown. The
progress below is counted for the sessions of the page. Per coder session
(`id`) the link, the coder's id (`coder`), `researcher`: a researcher of the
study coded it on the link without sign-in anyway (`coder-identity.md` §5; marked
only, to leave out of the results), started, last active, live answers, `finished`: per
loop of the live design version (in design order) `{ loop, title, units }` (the loop's id, its label or else its id, the units finished), `testUnits`: the deployed test units
(`test_set`: `overlap`, `check`, `practice`) they finished, of how many (for
the kinds the study has), `variables`: their coder-level values
(answers outside unit loops, and experiments' conditions),
`conditionSources`: per experiment, how its condition was assigned (`link`:
the link's URL parameter set it; `drawn`), `session`: their
stored `$session` values (URL parameters, `source`, the coder's id); both
empty for a key without `results:read`; `email` only for sessions of
coders who sign in; `joinedBy` and `blocked`: how the session's coder
came in and whether they are blocked;
`ended`: how the
session ended (at an `end` item: item, outcome `screenout` or `complete`;
at a check: `check`, the loop's key, outcome `screenout`; or outcome
`quit`, the coder stopped for good; and the time), or null; `access`:
whether the coder can go on (`open`, `finished`, `screened_out`,
`blocked`, `paused` or `timed_out`);
`firstCompleted`: when the session was first completed (it stays when the
coder goes back to their answers), or null; and `deletionRequest`: the
coder's request to delete their answers (`at`, `postponedAt` once the
researcher chose to delete later), or null.

### listCoderUnits

`GET /study/:studyId/coders/units` → `CoderUnitsSchema` (`{ coders: [{
coder, coded, served }] }`): per coder id, the units their sessions
answered (`coded`; retired answers left out) and the ones they were sent
but didn't answer (`served`: prefetched, or on their screen). The
researcher UI keeps coded units with their coders when it assigns units
(contracts `Assignment`) or moves units
between coders (a row action on the Coders page, `admin/moveUnits.ts`).

### deleteCoders

`POST /study/:studyId/coders/delete` (`DeleteCodersSchema`: `{ sessionIds?,
coders?, participantIds? }`, at least one session or coder) → `{
sessionIds, answers, coders }`. ADMIN. Deletes the matching coder sessions
of the study and all their answers, also reset ones, for good (a coder
withdrew; docs/coder-identity.md §8), and the study's stored results
downloads. Sensitive, as the study's `security` asks. Units nobody has answers for any
more can be deleted again; unit versions stay. Each deleted session is
logged (listCoderDeletions); `deletedBy` is the researcher's email.

- `sessionIds`: those sessions. A coder who signs in stays; a coder who
  came by the link and whose last session this was goes too.
- `coders` (coder ids): the coders, with every session of theirs. Also a
  coder who never started.
- `participantIds`: what the deletion log keeps of the deleted coders'
  participant ids: `keep` (the ids) or `hash` (only their SHA-256, of the
  id as stored, hex). Required when one of them has a participant id: 400
  `participant_ids_choice` without it.

Deleting a coder (`coders` in the response) also removes their row (name,
email address, participant id), takes them out of the units' `coder_set`
in the draft and as deployed (their units then have no coder: `unassigned`
of [listCoders](#listcoders)). The name can be given again afterwards: a
new coder with a new id.

### postponeDeletion

`POST /study/:studyId/sessions/:id/deletion-request/postpone` → 204 (404 without a
request). ADMIN. Delete later: sets `postponedAt` on the request, which the
UI then no longer brings up. The request stays until the coder is deleted.

### listCoderDeletions

`GET /study/:studyId/coders/deletions` → `{ deletions: CoderDeletionSchema[], next? }`
(a [list](README.md#lists), newest first, read in pages in the database;
until 0.10.0 a bare array): per deleted coder session `id` (the log
entry's, a page's `next`), `sessionId`, `coder` (the coder's id),
`participantId` or `participantIdHash` (as the researcher chose; null for
a coder without one), `requestedAt` (if they asked), `deletedAt`,
`deletedBy` and `answers` (rows deleted). Kept after the data is gone, with
the ids downloaded results use, so the coder can be deleted from those
too, and the participant ids can be passed on to the panel. No units, no
name, no email address (`docs/coder-identity.md` §8). Deletions logged
before 0.10.0 keep a `coder` that looked like an email address as
`sha256:<hex>`. `?kept=true`: only the entries that kept a participant id
as it is (none for who may not see coders' details, who is shown no
participant ids).

### searchCoderDeletions

`POST /study/:studyId/coders/deletions/search` (`{ participantIds }`, 1 to
10,000, as the panel has them) → `{ found: [{ participantId, coder,
deletedAt }], notFound }`. READ. Which of these participant ids the
deletion log has: by the id kept (ignoring case) or by its hash (the
server hashes each id as given).

### getDistribution

`GET /study/:studyId/distribution` → `DistributionResponseSchema`: `{ draft,
deployed, setUp }`, which units coders get (contracts
[`distribution.ts`](../../packages/contracts/src/distribution.ts),
`docs/architecture.md` §6.3): the draft, which the next deploy applies,
and the deployed one (null: not deployed). READ, scope `studies:read`. A
study that never saved one (`setUp` false: the Coders page isn't set up)
has its kind's default as its draft: a team `{ mode: "own" }`, a crowd
`{ mode: "all" }`; deploying it applies that default, with the warning
`coders_not_set_up`.

### putDistribution

`PUT /study/:studyId/distribution` (`DistributionWriteSchema`:
`{ distribution }`) → `DistributionResponseSchema`. WRITE. Saves the draft; deploying applies
it ([putDeployment](#putdeployment)), for every coder. One way for the
whole study, of the two its kind has (contracts `STUDY_KIND_MODES`; 400
for another): a team `own` or `divided`, a crowd `all` or `divided`.
`distribution` is one of:

- `{ mode: "all" }`: every coder gets every unit (a crowd);
- `{ mode: "own", codersPerUnit? }`: a coder gets the units of their set
  in the units' `coder_set`, and one without a set can't start (a team).
  `codersPerUnit` (default 1) is the most coders
  [assignCoderUnits](#assigncoderunits) gives a unit;
- `{ mode: "divided", divide }`: units that still need coders, drawn while
  coders code; every coding of a unit counts, whoever made it.
  `divide` (`DivideSchema`, all optional): `codersPerUnit: { min, max }`,
  `unitsPerCoder: { min, max }` (per part),
  `batchSize` and `leaseSeconds` (default 900). Units go out in one random
  order: first from a rolling batch, the first `batchSize` units that
  need coders (leases count; left out: all units), the least coded first;
  once no unit needs coders, up to `codersPerUnit.max`, the least coded
  first (without `max`, a unit with its coders is done). When a unit is
  done otherwise (coders agree, it is irrelevant) is a `stop` item in the
  design's unit loop (**Stop items**, with the design format). A body
  that breaks these rules is refused, 400.

A team switching between `own` and `divided` rewrites the draft's
`coder_set` to the units each coder who signs in coded (test units
aside): the units they were assigned and haven't coded go back.

A crowd's group sets narrow each mode to the units of the coder's group
in every group set where the unit has a value. MCP: `set_distribution`. Implementation:
[`researcher/distribution.ts`](../../packages/server/src/researcher/distribution.ts),
[`shared/distribution.ts`](../../packages/server/src/shared/distribution.ts).

## Deploying

These change or read what coders get; status and preview go to the study's
runtime (`server.deployments`). Schemas:
[`contracts/src/deployment.ts`](../../packages/contracts/src/deployment.ts).
Implementation: [`researcher/deployment*.ts`](../../packages/server/src/researcher/), [`shared/deployments.ts`](../../packages/server/src/shared/deployments.ts), [`runtime/registry.ts`](../../packages/server/src/runtime/registry.ts).

### getDeployment

`GET /study/:studyId/deployment` → `DeploymentResponseSchema | null`: the live
design version id, `active`, `version`, and `setup`, the Coders setup
coders and links get (`maxCoders`, `participantParam`, `selfSignUp`; the
study's are the drafts); null if never deployed.

### putDeployment

`PUT /study/:studyId/deployment` → `DeploymentResponseSchema`. Deploy a
design version, with the draft units and sets if `units: true`
(default false: the deployed ones stay, so a new design version or a pause deploys
no units by accident; the first deploy always takes the draft's), with
the draft Coders setup unless `distribution: false` (default true; the
distribution, `maxCoders`, `participantParam` and `selfSignUp`; false:
the deployed one stays, the draft waits for a later deploy, as when
pausing or resuming; the first deploy always takes the draft's),
or pause/resume with `active`. `newUnitsMessage`: what returning coders
who got new units are told, once (`{n}`: how many; null: nothing; left
out: unchanged, the first deploy: "{n} new units were added for you.";
`docs/coder-identity.md` §9). Units and sets are drafts until deployed
(`docs/architecture.md` §8.4):

1. check that the design version passes validation (issue
   `design_invalid`, its params the design's `issues`: drafts
   may be saved with issues, coders only get valid designs), that it
   declares the unit fields it uses (`undeclared_fields`; a warning,
   `field_type_unfit`, for a field whose type doesn't fit its use:
   options from a list, spans in text, `::image` and the like in that
   kind or text), and
   check the distribution it deploys against the study's kind
   (`distribution_invalid`), the design against the participant id it
   deploys, and the design against the role columns
   (`no_coder_set` for a set per coder without sets,
   and warn of `coders_without_account`, a team's coders without a login,
   `groups_unknown` for a design that reads coders' groups in group sets
   the units don't have, `groups_in_team` for group sets in a team;
   and warn of `coders_not_set_up` while the draft distribution was never saved;
   `shared/deployChecks.ts`
   `assignmentChecks`). Refused: 400 `deploy_invalid` with the errors as
   `deployIssues` (see [Deploy issues](#deploy-issues));
2. with `units`: new versions of the units the draft changed (versions
   they replace that no answer points to are deleted), and the draft's
   sets become the deployed ones;
3. store it with the draft Coders setup, or the deployed one with
   `distribution: false` (`deployments.distribution`, `max_coders`,
   `participant_param`, `self_sign_up`), bump
   `version` if the design version, the units or the Coders setup changed (pausing
   and resuming don't: coders don't reload), record the version with what
   it changed ([listDeploymentVersions](#listdeploymentversions)), and make
   the design version immutable;
4. give the study its link (`shared/links.ts` `ensureLinks`): one, made
   at the first deploy. No deploy deletes coders;
5. bump the deployment's revision, so every server process re-reads it on
   its next request.

Paused (`active: false`): coders save what they have open, but get no new
units and no new sessions (409 `study_paused`; the coding screen says the
study is paused) until it is resumed.

Return `warnings` the researcher should see, as deploy issues: a loop that
gained questions, which makes units coders finished unfinished again
(`loop_reopens`), a loop coders worked in that is gone (`loop_removed`),
a loop's part
`part_set` doesn't have, a part no loop shows, units no coder gets, practice or check
units a loop checks but doesn't have (or without right answers in the
columns it names), right answers the design also shows (`answers_shown`), an end item's redirect setting without a URL
(`redirect_unset`), or a return link that uses `$session.participant_id`
while the study's link carries none (`participant_id_unset`).

#### Deploy issues

Contracts `DeployIssueSchema` (`deployIssues.ts`): `{ code, severity:
"error" | "warning", params, coders?, units? }`. `params` holds only what
comes from the design and the set columns (loops, questions, columns,
parts, group sets, counts); `coders` are coder ids (random, saying
nothing about the person: `docs/coder-identity.md` §2) and `units`
database ids (`units.id`; at most 1000 units, `params.count` says how
many), never coders' names, email addresses or participant ids, the
researcher's unit ids or unit data. `deployIssueText` writes an issue as plain text; a refused
deploy's `error` is its errors' texts. Codes: `design_invalid`,
`undeclared_fields`, `field_type_unfit`, `no_coder_set`, `distribution_invalid`, `coders_without_account`,
`groups_unknown`, `groups_in_team`, `coders_not_set_up`, `loop_part_empty`, `part_not_shown`,
`units_unassigned`, `test_units_missing`, `answer_keys_unfit`,
`answer_keys_missing`, `answers_shown`, `loop_removed`, `loop_reopens`, `redirect_unset`,
`participant_id_unset`.

A deploy is planned (server `shared/deployPlan.ts`) inside its
transaction, with the study's units locked, and refused or deployed by
that plan. `confirm`: the `token` of a dry run
([checkDeployment](#checkdeployment)) with the same body: the deploy
happens only if its plan is still the same (the design version and its
revision, the draft units and sets when they are deployed, the
Coders setup it deploys, the options,
the reopen time and the issues) and the token hasn't
expired (15 minutes); otherwise 409 `deploy_changed` with the new plan as
`plan`. Through MCP a token is required
(400 `confirm_required`), except for a call that changes nothing but
`active` (pausing, resuming); the web client and scripts may deploy
without one.

### checkDeployment

`POST /study/:studyId/deployment/check` (`DeploymentWriteSchema`, READ,
scope `studies:read`) → `DeploymentPlanSchema`: what
[putDeployment](#putdeployment) with this body would do, without doing
it. `errors` and `warnings` as deploy issues;
`firstDeploy`: whether it is the study's first deploy;
`changes`: whether the design version changes, the units (null:
kept), and whether the Coders setup changes (`distribution`: which units
coders get, who can join, the participant id, the most coders; never
with `distribution: false` after the first deploy); `reopenMinutes` and `newUnitsMessage` in effect; `token`: confirms
deploying exactly this (`confirm`), null when there are errors. Nothing is
written; a study without errors is not refused here.

### getPendingChanges

`GET /study/:studyId/deployment/pending` → `PendingChangesSchema`: what
deploying the drafts would change: `units` (`added`, `changed`, `removed`,
`restored`: removed units back in the study, and whether the `sets`
differ; all added before the first deploy),
`designVersionId`, the latest design version if it isn't the deployed one,
and `distribution`, whether the draft Coders setup (the distribution,
`maxCoders`, `participantParam`, `selfSignUp`) differs from the deployed
one.

### listDeploymentVersions

`GET /study/:studyId/deployment/versions` → `DeploymentVersionSchema[]`,
newest first: each deployed version with its design version and what it changed
(`changes.design`, `changes.units`: null when the units stayed,
`changes.distribution`: the Coders setup), and the
client it ran on (`client: { release, commit }`; null for deployments
before this was recorded), who deployed it (`deployedBy`: their email
address; `deployedVia`: `web`, `key` or `mcp`; `keyName`: the
client the key was made for through OAuth (an AI assistant), or else its label; null when unknown: deploys before this
was recorded, deleted accounts or keys, a study's first deploy from a
recipe says only who). Study exports leave who out. A design version as a file (`design.json`,
contracts `DesignFileSchema`) is built from `getDesignVersion` and this.

### getDeploymentStatus

`GET /study/:studyId/deployment/status` → `DeploymentStatusSchema`: per loop (`loop`: its id, `title`)
and source (`set`) the units complete (a queue: they have the coders they
need, or stopped), full (a queue: no coder gets them any more), stopped
(`stoppedUnits`: a stop item holds for them), started and leased,
codings and coders, computed on demand. A source is a share of the loop's units, named by the
values that select them (`all`, `coder_set=<coder>`,
`<random groups>=<group>`, with ` | part <part>`), a test unit type of
it (`<share>/overlap`), a queue of divided units (`all | divided`,
`all | part <part> | divided`, `<random groups>=<group> | divided`;
one row, under the first loop where a coder draws from it, counting every
loop through its part), or the units coders drew in earlier loops
(`drawn in earlier loops`). `queue`: `shared` for a queue, else `own`. 404 if not
deployed.

### createPreview

`POST /study/:studyId/deployment/preview` → `PreviewSessionSchema`. A preview of
the latest design version (deployed or not), as deployment `<publicId>.preview`:
the real units, but coders and answers kept in memory only. The token (an
HMAC with the server's secret, valid 12 hours) is used like a link
secret. It shows the units, so an API key needs `units:read` (and
`studies:write`). A latest design version with validation issues can't be previewed: the
preview's coder API answers 409 `design_invalid`.

### resetAnnotations

`POST /study/:studyId/annotations/reset` → `{ retired }`. Retires the live values
of these variables (optionally only some units, `unitIds`, or coder sessions, `sessionIds`): kept for
analysis, but they no longer count, so the units are coded again. Bumps
the deployment's `annotationEpoch`: runtimes re-read it and derive the
finished codings again. Only answers to units are reset. The study's stored
results downloads are removed (the next download is written again).
Sensitive: a web session with what the study's `security` asks, never an
API key (403 `not_with_api_key`). Written to
the researcher's security log as `answers_reset`, with the study and the
number retired (`security.md` §1).

## Annotations

Schemas: [`contracts/src/annotations.ts`](../../packages/contracts/src/annotations.ts).
Implementation: [`researcher/annotations.ts`](../../packages/server/src/researcher/annotations.ts).

### listAnnotations

`GET /study/:studyId/annotations?after=&limit=&retired=&units=&unitVersions=` → `AnnotationPageSchema`:
one row per answer: unit, coder session (`sessionId`) and variable (`value` is a
`VariableValue`), with the unit's `externalId`, the coder id
(`coder`), the design version it was answered under, the unit
version the coder saw (`unitVersionId`), the unit's kind when the coder got
it (`unitKind`: `practice`, `check`, `overlap` or `none`; null for answers
outside unit loops), the device (`deviceId`), how
long the coder took as their browser measured it (`timing`), for unit
answers when the server first handed the unit to the coder (`servedAt`),
and `created` / `updated`. Answers outside unit loops (survey questions) are
rows too, with `unitId` null; so are values the server assigned (random
or balanced groups), marked `assigned`.

- **Paging**: rows come in the order they were first written (by `id`).
  `limit` rows per page (default 1000, at most 10000); pass `next` as
  `after` for the next page, until `next` is null. New answers come after
  the rows already read, so a script can keep `next` and fetch what is new
  later. A coder who changes an answer updates its row in place (same `id`,
  a later `updated`): to catch edits, read everything again.
- **Live values only**, unless `retired=true`: then also values that were
  reset (by a researcher), with `retiredAt`. A coder's earlier answer that
  they changed themselves is not kept.
- Coder-level values (rows without a unit) also come with the coders
  ([listSessions](#listsessions), `variables`). Resetting answers
  ([resetAnnotations](#resetannotations)) applies to unit answers only.
- **Filters**: the answers on some units only, by the researcher's unit ids
  (`units`) or the unit versions coders saw (`unitVersions`): see
  [Filtering by unit](#filtering-by-unit).
- **Spans' text** quotes the unit: a key without `units:read` (or, through
  MCP, a study whose AI policy doesn't let AI read unit data) gets spans
  with their `offset` and `length` and an empty `text`. The same holds in
  the [results export](#exportresults).

### Filtering by unit

[listAnnotations](#listannotations), [listUnitVersions](#listunitversions)
and [listUnitPage](#listunitpage) take the same filters, each repeated per
value (a unit id may itself contain a comma): `units` the researcher's
unit ids (`?units=news-02&units=news-05`), `unitVersions` unit version ids
as answers give them (`unitVersionId`; not for listUnitPage, which has the
draft). At most 200 values per filter (else 400); both given, a row must
match both; unknown ids match nothing. Paging works as without them.

### listUnitVersions

`GET /study/:studyId/unit-versions?after=&limit=&units=&unitVersions=` → `UnitVersionPageSchema`:
units as coders saw them (`architecture.md` §8.4), one row per version:
the unit's id and `externalId`, a `hash`, the `data` shown (only the
fields the design used), when it was first shown, and `removed`: the unit
is not among the study's deployed units. Paged like annotations. Join
answers on `unitVersionId`.

### listDevices

`GET /study/:studyId/devices` → `{ devices: DeviceSchema[], next? }` (a [list](README.md#lists)): the devices coders used
(`coder-identity.md` §4), each with its coder, coarse `type` (phone,
tablet, desktop), `browser`, `os`, and when it joined the session. Answers
carry the device they were given on (`deviceId` in `listAnnotations`).

### getResultsAnswers

`GET /study/:studyId/results/answers` → `ResultsAnswersSchema`: per question
of the deployed design (a scale: per item), the answers given and skipped,
and per value how often it was given (several answers count each; span and
relation questions per label). Live answers only. Schemas:
[`contracts/src/results.ts`](../../packages/contracts/src/results.ts);
implementation: [`researcher/results.ts`](../../packages/server/src/researcher/results.ts),
with the summaries in [`shared/results/`](../../packages/server/src/shared/results/).

### getResultsAgreement

`GET /study/:studyId/results/agreement` → `ResultsAgreementSchema`: per
unit-loop question, over units two or more coders answered: Krippendorff's
alpha (nominal, ordinal or interval, from the answer type), percent
agreement (the share of pairs of coders of a unit who agree), per coder
their agreement with the others and their Cohen's kappa (averaged over the
coders they share units with, weighed by the units shared), and `pairs`:
every pair of coders with units in common, with Cohen's kappa and percent
agreement. A question with
several answers has a row per option (given or not); a span question a row
per label, over the words of each text (labelled or not). Special answers
("don't know") are a category of their own in nominal alpha and left out of
ordinal and interval alpha. Measures:
[`contracts/src/agreement.ts`](../../packages/contracts/src/agreement.ts).

### listResultUnits

`GET /study/:studyId/results/units` → `ResultsUnitsSchema`: per loop, the
units two or more coders answered, with `disagreement`: per question the
share of pairs of coders whose answers aren't identical, averaged over the
loop's questions, and `removed` (the unit is no longer in the study).
Most disagreement first.

### getResultUnit

`GET /study/:studyId/results/units/:unitId` → `ResultsUnitSchema`: the unit
versions its coders saw (the `data` shown), and every live answer to it,
with the coder session and coder id.

### listResultCoders

`GET /study/:studyId/results/coders` → `ResultsCodersSchema`: per coder
session with unit answers: units answered, the median time per unit (the
browser's on-screen times of its questions added up), and the answers
practice questions needed on average until right.

### exportResults

`POST /study/:studyId/results/export` → `ResultsExportSchema`: `{ url,
expires, size }`, a link to the study's raw export, valid an hour. Follow
`url` (relative to the server; no API key needed: the link is the key) to
download it. The server writes the export when asked, or returns the same
file while the study is unchanged.

The export is a zip of JSON-lines files, one per table, rows in this API's
shapes: `answers.jsonl` (`AnnotationRow`, also reset answers with
`retiredAt`), `units.jsonl` (`UnitVersion`), `sessions.jsonl`
(`CoderProgress`), `coders.jsonl` (the study's coders, also ones who
haven't started: `coder`, `joinedBy`, `blockedAt`, `pseudoId`, `urlDetails`, `created`, and `name`,
`email`, `participantId` and `personalUrlDetails` (the coder details marked personal data) for who may see personal data: a role in the
study, through an API key with `coders:details`; otherwise a separate export without them, where `deletions.jsonl`
has no participant ids and `sessions.jsonl` no `email` either), `design_versions.jsonl` (`DesignVersion` plus its
`number`), `deployments.jsonl`, `sets.jsonl` (the deployed sets, `SetGroupResponse`), `devices.jsonl`,
`deletions.jsonl`, `stops.jsonl` (`UnitStop`: the units a stop item of
the deployed design holds for, with `loop`, `reason` and, for a stop per
group, `group`), `unassigned.jsonl` (`{ sessionId, unitId }`: the units with
answers of a session that its coder would not get now, by the deployed
sets and distribution), and `manifest.json` (`ResultsExportManifestSchema`) with
the rows per file. The manifest is written last: a zip without it, or with
other counts, is incomplete. All files come from one snapshot of the study.

```r
zip <- tempfile(fileext = ".zip")
download.file(paste0(server, link$url), zip, mode = "wb")
answers <- jsonlite::stream_in(unz(zip, "answers.jsonl"))
```

```python
import io, zipfile, pandas as pd, requests
z = zipfile.ZipFile(io.BytesIO(requests.get(server + link["url"]).content))
answers = pd.read_json(z.open("answers.jsonl"), lines=True)
```

