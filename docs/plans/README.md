# Plans

Designs for what is not built. The rest of `docs/` describes what exists.

Three files are about releasing and running servers, not about a feature:
[release-plan.md](release-plan.md), [go-live.md](go-live.md) and
[pilot-upgrade-0.11.md](pilot-upgrade-0.11.md).

| Plan | What is open |
| --- | --- |
| [release-plan.md](release-plan.md) | Before tagging 0.11: the version, the CHANGELOG, the full checks, the upgrade rehearsal, a security read; what is open from earlier releases |
| [go-live.md](go-live.md) | The owner's checklists for the lab's pilot and the public server, the open questions (operator, Cloudflare, hosting, login provider, retention), and the code they lead to (accepting the terms, upload size, slow actions behind a proxy, retention tooling) |
| [pilot-upgrade-0.11.md](pilot-upgrade-0.11.md) | Updating the pilot server to 0.11: what changes for running studies, the queries to run first, trying it on a copy, the day itself |
| [projects.md](projects.md) | Preliminary. Studies stay standalone; a new study from another study's data, with answers as columns; projects only to group studies (project coders, an archive) |
| [coder-pools.md](coder-pools.md) | Pools of crowd participants that researchers reuse across studies, who opt in; probably a separate app (team studies use connections instead); check a colleague's project first |
| [recruitment-and-report.md](recruitment-and-report.md) | Testing a link (`#test`, test runs), a start log, more on the recruiter page (a link builder, participants with a quality summary), a study report; later ideas |
| [results-viewer.md](results-viewer.md) | Filters by unit block and design version, a histogram for numbers, check scores per coder, spans drawn in the text |
| [final-answers.md](final-answers.md) | One answer per unit from several coders' (a majority rule, or a researcher deciding); links to decide disagreements or code a sample first |
| [design-viewer.md](design-viewer.md) | A browser-only viewer to go through a design file as coders did (placeholder units, the export's units, a coder's answers), one per release |
| [question-loops.md](question-loops.md) | The same questions once per value of a list (per span, per answer value); value loops and value branches; loop settings that depend on a condition |
| [exports-and-files.md](exports-and-files.md) | File storage on S3 (and Garage), multimedia files, an R and Python helper for the export |
| [encryption.md](encryption.md) | Encrypting participants' answers in the browser (on hold) |

Elsewhere: local coding from R and Python (`../compositions.md`), templates
and an examples library (`../examples.md`), smaller open points
(`../architecture.md` §11, `../client.md` §9).
