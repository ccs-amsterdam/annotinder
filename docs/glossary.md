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
| **Design** | Everything someone repeating the study needs: the **unit fields**, the **session** (URL parameters, the normal end, the display) and the **items**: a list of blocks, **coder blocks** and unit loops (in coder blocks questions, experiments, branches and end items; in loops questions, layout items, branches, end items and stop items). Versioned. | "codebook" for the whole |
| **Design version** (v1, v2, ...) | A saved state of the design. The latest one is the **draft** until it is deployed; deployed versions are frozen. | "codebook version" |
| **Codebook** | The part of the design coders see: questions with their instructions and options, layouts, conditions, end messages. What the coding client gets (the *coder codebook*) and what **Export** writes (`codebook.md`), e.g. for a paper. The **Questions** page edits the design's items and session. | the whole design; a version |
| **Item** | An entry of the design: a coder block, branch, unit loop, layout item, question, experiment, end item, or the session (the Study entry: the first item, edited above the editor's tree). | |
| **Question** | An item coders answer; its **answer type** (`variable` in the JSON, e.g. `nominal`) says how. Its answers are a column in the results. | "variable" in UI text |
| **Unit** | A thing coders code, with **unit fields** (declared in the design). | document, item |
| **Unit version** | A unit's content as deployed; answers point to the version their coder saw. Draft edits make no versions. | |
| **Role column** | A unit column with a fixed name and meaning: `coder_set`, `condition_set`, `part_set` (set columns: each cell lists the unit's values, `anna;bob`) and `test_set`. Any other column is data. Stored as a *set group* (`unit_sets`; the sets endpoints say `group`). | "set group" in UI text; a free-named "set column" |
| **Coder set** | The units' `coder_set`: who codes each unit, by the ids of the study's coders who sign in (`anna`, `anna;bob`). Names only coders there are. Made with the Coders page's form **A set per coder**, which also makes new coders from their addresses. Used by the coders whose way of getting units is **A set per coder**. | "coder distribution", "coders column" |
| **Condition set** | The units' `condition_set`: named sets of units. A group of an experiment gets the units of one (`units`; **Add groups from the condition sets** in the editor). | a "linked column" |
| **Part set** | The units' `part_set`: parts of the study (e.g. `pre`, `post`); a unit loop shows one part (`units.part`). | "subset" |
| **Set** | One value of a set column: the units whose cell holds it, in order (`anna#3`: with a position). | "unitset" |
| **Test set**, **test unit** | The units' `test_set` (label **Test set**): `overlap`, `practice` or `gold`, one per unit; a test unit is a unit in a test set: `overlap` (coded by every coder, to compare them), `practice` (feedback when wrong) or `gold` (checked silently). Empty: a coding unit (`$unit.test_set` is the unit's test set in layouts). Test units are everyone's: `coder_set` and `condition_set` don't select them; one with a part is only in that part's loops. | "special unit", `test_unit`, `_overlap`, `_practice`, `_gold` |
| **Answer column**, **feedback column** | Unit columns `answer_<q>` (the right answer to question `q`, for practice and gold units: `politics`, alternatives `a\|b`, ranges `3..5`) and `feedback_<q>` (feedback on practice units). Never shown to coders. | `<q>_gold`, `<q>_practice`, `<q>_practice_message` |
| **How coders join** | A study setting (`join`, contracts `join.ts`; chosen when making the study, changed in Settings, **How coders join**): **Sign in by email** (`signIn: true`: the researchers add coders by email address; with `signup.open` anyone with the link can also sign up) or **By a link, without signing in** (`signIn: false`: anyone with the link takes part, optionally with a panel's participant id from the URL, `participantParam`, and a maximum of coders, `maxCoders`). Null: not chosen yet; a study can't be deployed before it is chosen. A draft until deployed. | `coderKind`; a design setting; "mode" or "kind" of a study |
| **Joined by** | How a coder came into the study (`coders.joined_by`, the results' `joined_by`): `invited` (added by the researchers), `signup` (signed up by the link), `participant_id` (by the link, with a participant id) or `public` (by the link, without one). Never changes: a coder who is in stays in when the study's way of joining changes. In the Coders table: **Added by you**, **Signed up**, **Participant id**, **Public link**. | "kind" of a coder; "expert" or "crowd" coder |
| **Blocked coder** | A coder the researchers stopped (`coders.blocked_at`): they can't continue (403 `coder_blocked`), their answers stay. Set per coder on the Coders page, or by the answer when sign-in is turned on (**existing coders**). | |
| **Time to finish** | A study setting (`studies.finish_minutes`, `finish_by`; Settings, **Time limits**): how long a coder has after they start, and/or a date to finish before; the earlier counts. After it a coder who hasn't completed can't go on (access `timed_out`, 403 `time_up`; the coding screen says **Time's up**), their answers stay. | "expiry" |
| **Reopen time** | A study setting (`studies.reopen_minutes`; Settings, **Time limits**, "When coders finish"): how long a coder can go back after finishing (null: always). Never past the time to finish. | |
| **URL parameter** | A value a link carries in its URL, declared in `session.urlParams`; `$session.<name>`. Required unless it has a default. In the editor: **URL parameters**. | "session parameter", "link parameter" |
| **Branch** | An item (`type: "branch"`, **Only for some coders** in the editor): items only some coders get. Its `condition` (required) decides: its `children` show only when it holds, its optional `elseChildren` instead when it doesn't. Holds questions, experiments, end items and other branches (in a loop also layout items, but no experiments), with an optional `label` for the editor (e.g. "Screen-out"). In a coder block or a unit loop; a unit loop can't go in one (give the loop a condition). | a coder block, "Show if", a group of items without a condition |
| **Coder block** | A block of the design (`type: "coder_block"`, **Coder block** in the editor: "Ask survey questions and assign coders to groups"): survey questions about the coder, experiments, branches and end items, in order. An optional `label` for the editor and an optional `condition` (its items only for the coders for whom it holds). No id: its questions are coder questions, in the results too. The top level of the design is coder blocks and unit loops. | a branch, "Questions block" |
| **Experiment** | An item (`type: "experiment"`, **Random groups** in the editor) that assigns each coder one of its **conditions** when they reach it, never asked: drawn at random or balanced, or the value the link gives in a URL parameter (`variable: { type: "experiment", draw: "random" \| "balanced", param?, options, stratify? }`, each option `{ value, weight?, units? }`; with `param`, a coder whose link has no value is drawn one). The results' `<experiment>.assigned` says which: `link` or `drawn`. In coder blocks only. `$var.<name>` is the coder's condition. | "random condition", "computed variable", "auto question" |
| **Condition** (of an experiment) | One of an experiment's values (e.g. `control`, `treatment`); a coder is assigned one. Not to be confused with a branch's or loop's **condition** (when it is shown). | group, arm |
| **Group units** | A condition of an experiment with `units: "<condition set>"`: its coders get that condition set's units in the loops after the experiment, with the units without a condition set, whatever the **distribution**. With two experiments (a crossed design) a coder gets those of both their conditions. A condition set goes to one condition at most; a condition without `units` gets no units of its own. | `selectsUnits` |
| **Distribution** | Which units a coder gets (chosen when making the study, changed in Settings, **How coders get units**): **All units** (`all`, the default), **Units that still need coders** (`divided`, with its numbers in `divide`) or **A set per coder** (`own`: the units with the coder in `coder_set`; only when coders sign in and can't sign up). The study has one (`studies.distribution`), a draft until deployed: one way for every coder, or **Mixed** (`mixed`). Every coder has one way (`coders.distribution`) and keeps it once in (in a Mixed study the researchers can change it). The same for every loop. **Group units** narrow it to the units of the coder's conditions. | a loop setting, `units.divide` |
| **Mixed** | A study whose coders get units in more than one way (`{ mode: "mixed", divide? }`): coders who are in keep their way, a coder added by email gets the way chosen when adding them, and a coder who joins by a link gets that link's way (a link per way). The only change of how coders get units once coders are in, until every coder who can still continue has one way again. The researchers can change a coder's way only here. | |
| **Existing coders** | The question turning sign-in on asks when coders who joined by the link are in (`existingCoders`): **keep** them as they are, or **block** them. Asked when the setting is saved, applied by the deploy. | |
| **Share** | The units a session gets in a loop: those the distribution gives it, narrowed by **group units** (those of its conditions' condition sets and those without one), plus the test units, within the loop's part (`units.part`) and with the coding units or not (`units.coding`). | |
| **Shared queue** | With divided units: one part's units (or all units, without `part_set`) for the coders of one condition, handed out until each is done. A coder draws from it in the first loop they reach that goes through the part; later loops through it reuse the units they finished there. A row of the Overview's progress. In the app: **Units that still need coders**. | |
| **Stopped unit** | A unit a **stop item** (`type: "stop"`, **Stop this unit** in the editor, directly in a unit loop) holds for: its rules (`when`: `agree` coders gave the same answer to a question above it, or `coders` coders answered `value`) hold for the unit's current answers. New coders don't get it (in its loop, or every loop with `scope.blocks: "all"`; per group with `scope.groups: "own"`); a coder who reaches the item skips the rest of the unit. Never stored: a changed answer can bring the unit back. Its `reason` is in the results. Test units never stop. | "until coders agree", a done unit |
| **Placement** | Where a loop puts the overlap, practice or gold test units among the coding units: spread (the default for overlap and gold units), before (the default for practice units), after, or left out (`ignore`). In the editor: **Spread throughout**, **Before coding units**, **After coding units**, **Leave out**. | |
| **Sign-in** | Coders logging in with their email address, in a study where coders sign in: it finds their session on any device; researchers see the address they signed in with. Coders who join by a link never sign in. | |
| **Draft** | Anything not deployed yet: the latest design version if it isn't deployed, units and sets as edited, and the distribution as saved. | |
| **Deploy** | Make drafts live: a design version, the draft distribution, and/or the draft units and sets. One dialog, one verb. | "publish" |
| **Deployment** | What coders get now (a design version with the deployed units, sets and distribution, active or paused) and its **settings**: panel return links. | |
| **Link** | What coders open to start a session; made by the first deploy: one per study. Its settings come from the study (how coders join) and the design (URL parameters). | "invite" for a link; a link per set |
| **Coder** | Anyone coding or answering (also in surveys and experiments), known in a study by their **coder id**: added by the researchers by email address, or made when someone signs up or opens the link (by the participant id of their link, or anew). A coder keeps how they joined (**joined by**) and has their own way of getting units (**distribution**). Every session has a coder. | annotator, participant, respondent |
| **Coder id** | Who the coder is: `$session.coder`, the results' `coder` column, the values of `coder_set`. Random (8 characters), per study, never changed, saying nothing about the person; never a key. | coder name |
| **Pseudonym** | A readable id of a coder ("fast blue heron"), made by the server, changeable by the researchers; unique per study. Goes where ids go (downloads, assistants). | alias |
| **Participant id** | A coder's id from the link's URL parameter, in a study joined by a link (`participantParam`, e.g. a panel's `PROLIFIC_PID`): finds a returning coder; personal data. In the results only if the researcher chooses, as it is or as its hash (`participant_id_hash`). | coder id |
| **Coder's details** | A coder's name, email address and participant id: personal data, shown only to who may see it (`listCoders` with `details`), and in a download only as chosen. | |
| **Coder session** | One coder's session in a study (`sessionId`, the results' `session_id`); a coder can have more than one (e.g. a new device). | "coder" for a session row |
| **Researcher's session** | A session a researcher of the study coded by the study's link (joined without signing in), after being told on opening it that answers there count as a real coder (**Preview instead** or **Code anyway**). Marked (`researcher`) in the sessions list and the download, to leave out of the results; not left out by itself. | test session |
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
| set groups (`unit_sets`, the sets endpoints' path `:group`) | **role columns** (`column` in the recipe's `sets[]` and the units page query) |
| `join` (`studies.join`, `deployments.join`), `joinedBy` | **how coders join**; how a coder **joined** |
| guide states `expert`, `crowd-*` (the Coders guide's sample data) | a study where coders sign in; one joined by a link |
