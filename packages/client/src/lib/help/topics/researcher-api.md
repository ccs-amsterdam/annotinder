---
title: Scripts and the researcher API
section: Results
order: 2
summary: Use AnnoTinder from R, Python or other scripts with an API key - upload units, make sets, list links, download answers.
---

Scripts can do what the researcher pages do, through the **researcher
API**: upload many units from R or Python (or every day), make sets from
your own data, list links, and download answers (or only what is new).
For an ordinary study you don't need it. This page assumes you have called
a web API before.

## API keys

1. Click your account (top right) → **Sessions and API keys** → **New API
   key**.
2. Describe the key (_laptop R scripts_), tick what it may do, choose the
   studies (every study, or only some) and click **Create key**.
3. Copy the key (`atk_...`); it is shown only once.

A key acts as you in the studies it reaches, with what you ticked. Keep it
out of shared scripts (use an environment variable, e.g. in `.Renviron`)
and **Revoke** keys you no longer need. **Edit** changes what a key may do
and where; giving it more asks you to log in again, as making one does. A
key limited to some studies that may create studies also reaches the
studies it creates.

A study's admins can narrow what API keys may do in their study (study
**Settings** → **API and MCP keys**): a key then does what you ticked,
within what the study allows, within your role there. **Read unit data**
is the units' texts and fields, wherever they show; **Read answers** the
answers without the units (the results download then has the units' ids,
not their data).

A key can't do everything you can. It never does the actions that ask you
to log in again: making or revoking keys, deleting a study, your account or
coders' data, resetting answers, exporting a study, changing who is a
study's ADMIN. It doesn't manage access either: it can't change a study's
users, list your keys or sessions, or ask to become a researcher. And it is
never a server admin, also when you are one.

## Connecting an application (OAuth)

An application such as an R package can get its own key without you
copying one: it opens AnnoTinder's **connect** page in your browser (OAuth,
for the API). You sign in again to confirm it's you, tick what it
may do, choose its studies and for how long (30 or 90 days), and click
**Allow**; it then gets an **API key**, listed with your other keys.
Coders' names, email addresses and participant ids
(**Coders' personal data**) are offered only if the application asks for
them (with **Read answers**), and are unticked: tick them only if your
script needs them. You can take scopes or studies away from a key made
like that, but for more you connect it again.

When you connect an AI assistant, it gets an **MCP key** the same way,
listed with your API keys; it works only for the assistant, not for
scripts, and never sees coders' names, email addresses or participant ids
(see [Working with an AI assistant](ai-assistant.md)).

## How requests work

The API is at your AnnoTinder address plus `/api`
(`https://annotinder.example.org/api/study`). Send the key in a header:

```text
Authorization: Bearer atk_...
```

JSON in and out. An error is `{ "error": "…" }`, often with a `code` for
your script to check, and for a request that doesn't fit with `issues`
(where, and why). Statuses: `400` (the request is wrong), `401` (no valid
key), `403` (role too low, a limit, or something a key can't do), `404`
(not found, or a study you have no role in), `409` (not allowed now, e.g.
an existing unit id), `429` (too many requests: wait the seconds in the
`Retry-After` header; the limit is 1,200 a minute for all your keys
together). An "Internal error" comes with a `requestId` to pass on to
whoever runs the server. Most paths
start with the study's number; list studies to find it:

```text
curl -H "Authorization: Bearer $ANNOTINDER_KEY" https://annotinder.example.org/api/study
```

## What scripts can do

| Task                                  | Request                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| List or create studies                | `GET /study`, `POST /study` with `{ "name": ... }`                                                                           |
| Upload units (max 200 per request)    | `POST /study/<id>/units`                                                                                                     |
| List fields                           | `GET /study/<id>/units/fields`                                                                                               |
| List, replace or delete set columns   | `GET /study/<id>/sets`; `PUT`, `DELETE /study/<id>/sets/<column>`                                                            |
| Make sets from a field                | `POST /study/<id>/sets/<column>/from-column` with `{ "column": "<field>" }`                                                  |
| Divide units over sets or coders      | `POST /study/<id>/sets/<column>/divide` (as the Units page's dialog)                                                         |
| Import a team's assignments           | `POST /study/<id>/coders/assignments` with `{ "rows": [{ "id": ..., "email": ..., "order": ... }] }`                         |
| Save a design version                 | `POST /study/<id>/design` with `{ "items": [...], "note": ... }`                                                             |
| Deploy (makes the links)              | `PUT /study/<id>/deployment` with `{ "designVersionId": ..., "units": true }`                                                |
| What deploying would change; versions | `GET /study/<id>/deployment/pending`, `.../deployment/versions`                                                              |
| Dry run of a deploy (its warnings)    | `POST /study/<id>/deployment/check`, same body as the deploy                                                                 |
| List links, change one                | `GET /study/<id>/links`; `PUT /study/<id>/links/<link id>`                                                                   |
| A coder's address                     | `<server>/code/<publicId>?link=<secret>`: the study's `publicId`, not `<id>`                                                 |
| Coders: list, add, change             | `GET` (`?details=true`: names, addresses, participant ids), `POST /study/<id>/coders`; `PATCH /study/<id>/coders/<coder id>` |
| Sessions, with survey answers         | `GET /study/<id>/sessions`                                                                                                   |
| Answers, a page at a time             | `GET /study/<id>/annotations`                                                                                                |
| Units as coders saw them              | `GET /study/<id>/unit-versions`                                                                                              |

Rights follow your study role: reading needs any role, changing (and
links, coders) a role that may edit, deploying admin. A design version is
the same JSON as the editor's JSON view.

## Uploading units

```json
{
  "units": [
    { "externalId": "a001", "data": { "headline": "Storm hits the coast", "likes": 128 } },
    { "externalId": "a002", "data": { "headline": "Minister resigns", "likes": null } }
  ]
}
```

The rules of [uploading a CSV](uploading-units.md) apply: the first upload
sets the fields and types; later uploads give every field a value (`null`
for empty). Existing ids need `"overwrite": true`, coded ones also
`"overwriteCoded": true`. A unit's `"sets"` gives its sets per set column,
as a CSV's set column does: `"sets": { "part_set": { "pre": 1 } }` (see
[Set columns](uploading-units.md#set-columns)). Units and sets are drafts
until deployed.

In R, with httr2:

```r
library(httr2)

server <- "https://annotinder.example.org/api"
study <- 12
api <- function(path) {
  request(server) |>
    req_url_path_append(path) |>
    req_auth_bearer_token(Sys.getenv("ANNOTINDER_KEY"))
}

articles <- readr::read_csv("articles.csv")
units <- lapply(seq_len(nrow(articles)), function(i) list(
  externalId = as.character(articles$id[i]),
  data = list(headline = articles$headline[i], text = articles$text[i])
))

# 200 units per request
for (batch in split(units, ceiling(seq_along(units) / 200))) {
  api(sprintf("study/%d/units", study)) |>
    req_body_json(list(units = unname(batch))) |>
    req_perform()
}
```

`PUT /study/<id>/sets/<column>` replaces a whole [set column](sets.md)
(`coder_set`, `part_set` or `test_set`, or a crowd's group set by its name): each value is a
name with AnnoTinder's unit ids (`id` from
`GET /study/<id>/units`); `"ordered": true` keeps that order. A
`coder_set`'s names are the coder ids of your coders who sign in: add them first
with `POST /study/<id>/coders` and
`{ "coders": [{ "email": "anna@uni.nl", "name": "Anna" }, { "email": "bob@uni.nl" }] }`
(the name is optional), which returns each coder with their new random
`coder` id; a coder set that names anyone else is refused.
`POST /study/<id>/sets/<column>/from-column` makes the sets from a field of
the units instead, each value a set (as
[Sets from a column](sets.md#sets-from-a-column)); the field then leaves the
units' data. A coder set's values may be email addresses. Every other
endpoint names coders by that id too: `GET /study/<id>/coders?details=true`
gives their names (and addresses and participant ids) to join on.

```r
# A list is an object with its items (and `next` if there are more than 10,000: see docs/api/README.md)
uploaded <- (api(sprintf("study/%d/units", study)) |> req_perform() |> resp_body_json())$units
ids <- sapply(uploaded, \(u) u$id)
api(sprintf("study/%d/sets/part_set", study)) |>
  req_method("PUT") |>
  req_body_json(list(sets = list(list(name = "pilot", unitIds = as.list(head(ids, 50)))))) |>
  req_perform()
```

## Downloading answers

`GET /study/<id>/annotations` gives a row per coder, question and unit
(`unitId` `null` for survey questions; `assigned: true` for Random groups),
up to `limit` (max 10000) per page. Pass `next` as `after` until it is
`null`:

```python
import os, requests

server, study = "https://annotinder.example.org/api", 12
headers = {"Authorization": f"Bearer {os.environ['ANNOTINDER_KEY']}"}

rows, after = [], None
while True:
    params = {"limit": 10000} | ({"after": after} if after is not None else {})
    page = requests.get(f"{server}/study/{study}/annotations", headers=headers, params=params).json()
    rows += page["annotations"]
    if page["next"] is None:
        break
    after = page["next"]
```

A row has `unitId`, `externalId`, `sessionId`, `coder`, `variable`,
`value` (a list of `values`, or `spans`, or `"skip": true`),
`designVersionId`, `unitVersionId`, `created` and `updated`.

- **Only what is new**: keep the last row's `id` and pass it as `after`
  next time. Changed answers keep their row (later `updated`): download
  everything to be sure of every change.
- **Reset answers**: `retired=true` includes them, with `retiredAt`.

> For most analyses the [results download](results.md) is easier: a column
> per question, with labels.
