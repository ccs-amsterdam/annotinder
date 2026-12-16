# Glossary

How AnnoTinder names things, in the app, the help and these docs. Where an
identifier in code differs, §2 says what it means.

## 1. Terms

The design format and the code keep their names for the items; the
editor, the help and the guide call them differently:

| In the format | In the editor |
| --- | --- |
| coder block (`coder_block`) | **Coder block** |
| unit loop (`unit_loop`) | **Unit block** |
| a question outside a unit loop | **Survey question** |
| a question inside a unit loop | **Annotation question** |
| branch (`branch`) | **Only for some coders** |
| experiment (`experiment`) | **Random groups** |
| end item (`end`) | **End here** |
| layout item (`layout`) | **How the unit looks** |
| stop item (`stop`) | **Stop this unit** |
| overlap units (`overlap` in `test_set`) | **Units everyone codes** |

| Term | Meaning | Not |
| --- | --- | --- |
| **Study** | What a researcher runs in AnnoTinder: its design, units, deployments, links and results. Coders take part in it. | job, project |
| **Design** | Everything someone repeating the study needs: the **unit fields**, the **session** (URL parameters, the normal end, the display) and the **items**: a list of blocks, **coder blocks** and unit loops (in coder blocks questions, experiments, branches and end items; in loops questions, layout items, branches, end items, stop items and experiments). Versioned. | "codebook" for the whole |
| **Design version** (v1, v2, ...) | A saved state of the design. The latest one is the **draft** until it is deployed; deployed versions are frozen. | "codebook version" |
| **Codebook** | The part of the design coders see: questions with their instructions and options, layouts, conditions, end messages. What the coding client gets (the *coder codebook*) and what **Export** writes (`codebook.md`), e.g. for a paper. The **Questions** page edits the design's items and session. | the whole design; a version |
| **Item** | An entry of the design: a coder block, branch, unit loop, layout item, question, experiment, end item, or the session (the Study entry: the first item, edited above the editor's tree). | |
| **Question** | An item coders answer; its **answer type** (`variable` in the JSON, e.g. `nominal`) says how. Its answers are a column in the results. | "variable" in UI text |
| **Unit** | A thing coders code, with **unit fields** (declared in the design). | document, item |
| **Unit version** | A unit's content as deployed: the fields the deployed design uses (`$unit.<field>`, span questions' columns, right-answer columns). Answers point to the version their coder saw. A change to another column makes no version; a design that starts using a column makes versions of the units with a value in it. Draft edits make no versions. | |
| **Set column** | A study's sets of one kind, kept apart from the units' data: the role columns `coder_set`, `part_set` and `test_set`, and a crowd's **group sets**. Made from a unit field's values (**From a column**: `x`, `["x","y"]`, `{"x": 1}` with a position) or in AnnoTinder (the Units page's divide dialog, a selection), then on their own: changing a set never changes the data. The design reads no sets, only a unit's test set (`$unit.test_set`) and a coder's groups (`$coder.groups.<set>`). Stored as a *set group* (`unit_sets`; the sets endpoints say `group`). The CSV export has them in `sets.csv`. | "set group" in UI text; a unit field |
| **Coder set** | The set column `coder_set`: who codes each unit, a set per coder, named by the coder's id. Names only coders there are. Made on the Coders page (+ and − per coder, **Distribute units over the selected coders**, **Import assignments…** with `id`, `email`, `order`), or from a column of email addresses, with a number of coders per unit. Used by a team whose way of getting units is **I assign them**. | "coder distribution", "coders column" |
| **Group set** | A crowd's set column without a role (any name): each set a **group** of units, a unit in none of its groups is for every group. Made from a column or with **Make groups** (**Assign groups…** on the Coders page, **Assign coders to unit groups?**). A coder gets a group in each group set at their first unit block, balanced by places (`groupBalance`: each group set, or the combinations), kept as the session's `groups.<set>`; their units are those of their group. In the design `$coder.groups.<set>`. | a condition set, `condition_set`; a team's groups |
| **Part set** | The set column `part_set`: parts of the study (e.g. `pre`, `post`); a unit loop shows one part (`units.part`). | "subset" |
| **Set** | One set of a set column: its units, ordered when they have positions (all or none). A coder's units follow the first ordered set of the part set, the group sets, then the coder set; else the units' order. | "unitset" |
| **Test set**, **test unit** | The set column `test_set` (label **Test set**): `overlap`, `practice` or `check`, one per unit; a test unit is a unit in a test set: `overlap` (coded by every coder, to compare them), `practice` (feedback when wrong) or `check` (checked silently). Empty: a coding unit (`$unit.test_set` is the unit's test set in layouts). Test units are everyone's: `coder_set` and group sets don't select them; one with a part is only in that part's loops. Each answer keeps the kind its unit had when served (`unit_kind`: `practice`, `check`, `overlap`, `none`). | "special unit", gold unit, `test_unit`, `_overlap`, `_practice`, `_check` |
| **Right-answer column** | The unit column a practice or check question names (`answer`, any name) with its right answers: `politics`, alternatives `a\|b`, ranges `3..5`. A practice question's message is a template that can use any unit value. | answer column, `answer_<q>`, `feedback_<q>` |
| **Team** / **Crowd** | Who a study's coders are (`kind`, `studies.kind`, contracts `studyKind.ts`), chosen in the new-study dialog and fixed for the study's life: **A team** (the researchers add coders by email address; they sign in) or **A crowd** (by a single link for anyone, or individual links with a participant id from the URL, `participantParam`, on the Coders page under **How do coders take part?**). Both have the most coders (`maxCoders`, Settings) and a contact address shown to coders (`contactEmail`, Settings). To change it, **copy the study** (the studies list's row menu). | `coderKind`, "How coders join", sign-up; a design setting; "mode" of a study |
| **Joined by** | How a coder came into the study (`coders.joined_by`, the results' `joined_by`): `invited` (a team's coder, added by the researchers), `participant_id` (a crowd's, by the link with a participant id) or `public` (by the link, without one). Never changes. In the Coders table: **Added by you**, **Participant id**, **Public link**. | "kind" of a coder; "expert" coder |
| **Blocked coder** | A coder the researchers stopped (`coders.blocked_at`): they can't continue (403 `coder_blocked`), their answers stay. Set per coder on the Coders page, or by the answer when sign-in is turned on (**existing coders**). | |
| **Time to finish** | A study setting (`studies.finish_minutes`, `finish_by`; Settings, **Time limits**): how long a coder has after they start, and/or a date to finish before; the earlier counts. After it a coder who hasn't completed can't go on (access `timed_out`, 403 `time_up`; the coding screen says **Time's up**), their answers stay. | "expiry" |
| **Reopen time** | A study setting (`studies.reopen_minutes`; Settings, **Time limits**, "When coders finish"): how long a coder can go back after finishing (null: always). Never past the time to finish. | |
| **URL parameter** | A value a link carries in its URL, declared in `session.urlParams`; `$session.<name>`. Required unless it has a default. In the editor: **URL parameters**. | "session parameter", "link parameter" |
| **Branch** | An item (`type: "branch"`, **Only for some coders** in the editor): items only some coders get. Its `condition` (required) decides: its `children` show only when it holds, its optional `elseChildren` instead when it doesn't. Holds questions, experiments, end items and other branches (in a loop also layout items, but no experiments), with an optional `label` for the editor (e.g. "Screen-out"). In a coder block or a unit loop; a unit loop can't go in one (give the loop a condition). | a coder block, "Show if", a group of items without a condition |
| **Coder block** | A block of the design (`type: "coder_block"`, **Coder block** in the editor: "Ask survey questions and assign coders to groups"): survey questions about the coder, experiments, branches and end items, in order. An optional `label` for the editor and an optional `condition` (its items only for the coders for whom it holds). No id: its questions are coder questions, in the results too. The top level of the design is coder blocks and unit loops. | a branch, "Questions block" |
| **Experiment** | An item (`type: "experiment"`, **Random groups** in the editor) that assigns each coder one of its **conditions** when they reach it, never asked: drawn at random or balanced, or the value the link gives in a URL parameter (`variable: { type: "experiment", draw: "random" \| "balanced", param?, options, stratify? }`, each option `{ value, weight? }`; with `param`, a coder whose link has no value is drawn one). The results' `<experiment>.assigned` says which: `link` or `drawn`. In a coder block, per coder: `$var.<name>` is the coder's condition. Directly in a unit loop, per coder and unit: only `draw: "random"` with weights (no `param`), drawn when the server hands out the unit, stored as an answer on it (`assigned`), `$var.<name>` in that loop. A design variable: it never selects units (a crowd's **group sets** do). | "random condition", "computed variable", "auto question" |
| **Condition** (of an experiment) | One of an experiment's values (e.g. `control`, `treatment`); a coder is assigned one. Not to be confused with a branch's or loop's **condition** (when it is shown). | group, arm |
| **Distribution** | Which units the coders get (the Coders page: a team's **How are units assigned to coders?**, a crowd's **How are units divided?**): one way for the whole study, of the two its kind has. A team: **I assign them** (`own`: the units with the coder in `coder_set`, the default) or **Automatically divide units** (`divided`, with its numbers in `divide`); a crowd: **Everyone codes all units** (`all`, the default) or **Automatically divide units**. A draft until deployed (`studies.distribution`), then for every coder. The same for every loop. A crowd's **group sets** narrow it to the units of the coder's groups. | a loop setting, `units.divide`; a coder's own way |
| **Share** | The units a session gets in a loop: those the distribution gives it, narrowed by a crowd's **group sets** (the units of its groups, and those without a value), plus the test units, within the loop's part (`units.part`) and with the coding units or not (`units.coding`). | |
| **Shared queue** | With divided units: one part's units (or all units, without `part_set`) for the coders of one combination of groups, handed out until each is done. A coder draws from it in the first loop they reach that goes through the part; later loops through it reuse the units they finished there. A row of the Overview's progress. In the app: **Units that still need coders**. | |
| **Stopped unit** | A unit a **stop item** (`type: "stop"`, **Stop this unit** in the editor, directly in a unit loop) holds for: its rules (`when`: `agree` coders gave the same answer to a question above it, or `coders` coders answered `value`) hold for the unit's current answers. New coders don't get it (in its loop, or every loop with `scope.blocks: "all"`; per group with `scope.for: "group"`; with `scope.for: "me"` only the coder's own answer counts, and they skip the unit in their later loops); a coder who reaches the item skips the rest of the unit. Never stored: a changed answer can bring the unit back. Its `reason` is in the results. Test units never stop. | "until coders agree", a done unit |
| **Placement** | Where a loop puts the overlap, practice or check test units among the coding units: spread (the default for overlap and check units), before (the default for practice units), after, or left out (`ignore`). In the editor: **Spread throughout**, **Before the normal units**, **After the normal units**, or the kind unticked. | |
| **Sign-in** | A team's coders logging in with their email address: it finds their session on any device; researchers see the address they signed in with. A crowd's coders never sign in. | |
| **Draft** | Anything not deployed yet: the latest design version if it isn't deployed, units and sets as edited, and the distribution as saved. | |
| **Deploy** | Make drafts live: a design version, the draft distribution, and/or the draft units and sets. One dialog, one verb. | "publish" |
| **Deployment** | What coders get now (a design version with the deployed units, sets and distribution, active or paused) and its **settings**: panel return links. | |
| **Link** | What coders open to start a session; made by the first deploy: one per study, for a team (who sign in on it) and a crowd alike. Its settings come from the study (its kind, a crowd's participant id) and the design (URL parameters). | "invite" for a link; a link per set |
| **Coder** | Anyone coding or answering (also in surveys and experiments), known in a study by their **coder id**: a team's coder, added by the researchers by email address, or a crowd's, made when someone opens the link (by the participant id of their link, or anew). A coder keeps how they came in (**joined by**). Every session has a coder. | annotator, participant, respondent |
| **Coder id** | Who the coder is: `$session.coder`, the results' `coder` column, the names of the sets in `coder_set`. Random (8 characters), per study, never changed, saying nothing about the person; never a key. | coder name |
| **Pseudo-ID** | The id of a coder that researchers see and download: a crowd's coder's participant id where they have one (unless it is marked personal data), else a readable id ("fast blue heron") made by the server; changeable by the researchers; unique per study. Goes where ids go (downloads, assistants). | alias |
| **Participant id** | A coder's id from the link's URL parameter, in a crowd's study (`participantParam`, e.g. a panel's `PROLIFIC_PID`): finds a returning coder. Pseudonymous, and then also the coder's pseudo-ID, unless the researcher marks it personal data (`personalData`: e.g. email addresses as ids). In the results only if the researcher chooses, as it is or as its hash (`participant_id_hash`). | coder id |
| **Coder's details** | A coder's name, email address and participant id (personal data; a participant id is pseudonymous unless marked personal data, but is listed with the details all the same), shown only to who may see it (`listCoders` with `details`), and in a download only as chosen. | |
| **Coder session** | One coder's session in a study (`sessionId`, the results' `session_id`); a coder can have more than one (e.g. a new device). | "coder" for a session row |
| **Researcher's session** | A session a researcher of the study coded by a crowd's study's link (without signing in), after being told on opening it that answers there count as a real coder (**Preview instead** or **Code anyway**). Marked (`researcher`) in the sessions list and the download, to leave out of the results; not left out by itself. | test session |
| **Continue link** | The link of a coder who doesn't sign in, to continue their session on another device ("Continue on another device", `?continue=`): one per session, usable more than once, no expiry of its own; **New continue link** replaces it. Coders who sign in do that instead. | |
| **Deletion link** | A coder's link to ask for their data to be deleted, given when they stop for good (`POST /quit` returns its `deletionKey`; `/code/<deployment>/delete?key=`): one per session, working without the session. Opening it records the request; the researchers see it and delete the coder. | |
| **Device** | A browser a session is on (its device cookie): the session's devices are listed in the continue menu, and a coder can **Remove** the others. | |
| **Public title** | What coders see as the study's name (the coder home, the coding screen): the design's `public.title`. The study's name is private. | the study's name |
| **Session** | (1) A coder's run through a study. (2) The design's `session` (the Study entry): the URL parameters (`$session.<name>`), the normal end and the display. | |
| **Preview** | Trying the drafts as a coder; nothing is stored. | test run |

## 2. In code

Code says what the app says. Where it doesn't:

| Identifier | Means |
| --- | --- |
| `CoderCodebook`, `toCoderItems`, the coder session's `codebook` | the **codebook** (what the coding client gets) |
| `design_changed` (coder API error) | the coder's **codebook** changed: a new design version was deployed |
| `codebookMarkdown`, `codebook.md` (the editor's Export) | the **codebook** as a document |
| client `codebook/` | the coding client's runtime (templates, conditions, expressions, the item tree) |
| `putDeployment` (`PUT /deployment`) | **deploy** |
| `variable` (a question's answer type; `VariableValue`) | a question's **answer type**; an **answer** |
| `RandomConditionFields`, help topic `random-condition` | an **experiment**'s settings and help (its conditions, drawn at random or balanced) |
| `condition.ts`, `ConditionEditor`, `conditionRules` | a branch's or unit loop's (or `::: if` block's) **condition**: a script, or simple rules |
| set groups (`unit_sets`, the sets endpoints' path `:group`) | **set columns** (`column` in the recipe's `sets[]` and the units page query) |
| `kind` (`studies.kind`), `joinedBy` | a **team** or a **crowd**; how a coder **joined** |
| guide states `topic`, `crowd-*` (the Coders guide's sample data) | a team's study; a crowd's |
