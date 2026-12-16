# Plans

Designs for features that are not built. The rest of `docs/` describes
what exists.

Two files are about the release, not about a feature:
[release-plan.md](release-plan.md) (the work before the first release) and
[go-live.md](go-live.md) (the owner's checklists for the lab's server and
the public server, the open questions, and the code items they lead to).

| Plan | What |
| --- | --- |
| [coders-and-distribution.md](coders-and-distribution.md) | Expert coders always signed in by email, one link, jobs on the coders page; a crowd without sign-in, with a lasting continue link; who codes out of the design; unit distribution the same for both kinds (all, own set, shared), groups for a crowd. Its kinds of coder are superseded by joining-and-distribution.md |
| [joining-and-distribution.md](joining-and-distribution.md) | Built (0.11). No expert or crowd mode: coders sign in or join by a link, each coder has their own way of getting units, and a change asks what happens to the coders who are in; a URL parameter as an optional override of an experiment's draw; a user menu on the coding screen |
| [easier-to-use.md](easier-to-use.md) | One "closed for you" state for coders (blocked, screened out, finished, paused) that keeps the User menu, with the researcher's own block text; live updates for coders; a simple-first Coders page; one standard for context menus, selection and moving; plainer words in the design editor; the second factor only for server admin work, and step-up by signing in again |
| [study-in-three-steps.md](study-in-three-steps.md) | Built (0.11). Units, Questions, Coders: complexity is opt in. A new-study dialog and Settings for joining and the distribution; one way of getting units, or Mixed (links per way); the Questions editor as blocks (Coder blocks and Unit blocks) with adding, moving and folding per block; Random groups linked to condition sets |
| [when-a-unit-is-done.md](when-a-unit-is-done.md) | Built (0.11). Stopping rules as an item in a unit block (agreement, "irrelevant"; a unit can come back); min and max coders with a batch window instead of the order setting; a time to finish; Settings for what is fixed, the Coders page for the numbers and sets; moving units in several sets. Its open part (sets, groups and Random groups) is team-and-crowd.md |
| [team-and-crowd.md](team-and-crowd.md) | Built (0.11). One fixed setting: a team of known coders (sign in by email) or a crowd (a link, optionally with a participant id); copying a study; security per study; on the Coders page, I assign or divide automatically (team), groups, division and links (crowd); group sets read in the design as `$coder.groups`; test units as "all coders"; pseudo-IDs |
| [units-as-data.md](units-as-data.md) | Approved, to build. Unit data made and changed only by importing; sets made from data, not readable by the design; random conditions recorded (a random column on import, Random groups in a unit block); unit versions by the fields the design uses; check units (was gold), their kind recorded with the coding, right answers as any column; the Units page as set editor; the order rule; a stop item for whom |
| [studies-and-projects.md](studies-and-projects.md) | Preliminary. Studies stay standalone; a new study from another study's units and answers; projects only group studies (project coders, archive) |
| [design-viewer.md](design-viewer.md) | Reproducibility: a browser-only viewer to go through a design file as coders did (placeholder units, the export's units, a coder's answers), versioned per release; importing a design file into a new study |
| [question-loops.md](question-loops.md) | The same questions once per value of a list (per span, per answer value); value loops and value branches; loop settings that depend on a condition |
| [results-viewer.md](results-viewer.md) | Looking at the answers in the app: answers per question, agreement, a unit with every coder's answers, a coder's answers and times |
| [final-answers.md](final-answers.md) | One answer per unit from several coders' (a majority rule, or a researcher deciding); coding jobs: links to decide disagreements or code a sample first |
| [exports-and-files.md](exports-and-files.md) | The raw results export (built) and file storage: S3 and Garage later, multimedia |
| [encryption.md](encryption.md) | Encrypting participants' answers in the browser (on hold) |

Elsewhere: local coding from R and Python (`../compositions.md`), templates
and an examples library (`../examples.md`), smaller open points
(`../architecture.md` §11, `../client.md` §9).
