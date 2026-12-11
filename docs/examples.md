# Recipes and example studies

A **recipe** (contracts `recipe.ts`) is everything a new study starts
with, in one document: units, the coders the researchers add (`coders`: each by email
address, with a name or without), role columns (`sets`: `coder_set`,
`condition_set`, `part_set`, `test_set`, by the units' ids; a `coder_set`
names the recipe's coders only), the first
design version (a draft, or deployed with `deploy`, with its declared unit
fields), how coders join (the study's `join`: `{ "signIn": true }`, or
`{ "signIn": false }` with an optional `participantParam` and
`maxCoders`) and the unit distribution (`distribution`; left out: all
units), at the top level, not in the design. A deployed recipe needs
a `join`; without one the study hasn't chosen yet. `POST /study/from-recipe` makes a study from one in a
single transaction (`server/src/shared/recipes.ts`), with the same role,
limits and ownership checks as creating a study. Afterwards it is an
ordinary study: nothing records how it was made except `origin` for an
example.

Two things make recipes:

- **Example studies** (`packages/server/examples/<id>.json`, loaded by
  `server/src/examples.ts`): recipes with a deployed design, a title, a
  category, a description, and sometimes example answers.
- **A design file** (`designs/v<n>.json` in the results download, or
  Export › Design file in the editor): **Create new study › From a file**
  makes a recipe of it in the browser (`client/src/lib/admin/designImport.ts`):
  a study with that design, its declared unit fields, and no units. Who
  codes isn't chosen yet, unless the file is of an older format (2) that
  had `session.invite`: then the study gets it (contracts
  `formatSettings`).

## Example studies

`GET /examples` lists them; `POST /study/from-example` (`{ example, name? }`)
makes the study, deploys its design and writes its example answers, so it
can be tried right away. The study records the example it came from
(`origin`), and its overview says what to try until the researcher
dismisses it.

| Category | Example | Shows |
| --- | --- | --- |
| Simple annotation | Sentiment by swiping | a swipe question; a study whose coders sign in (`"join": { "signIn": true }`; the other examples are joined by a link, `{ "signIn": false }`) with a set per coder (distribution `own`): 20 units divided over 3 coders (`coder_set`; anna, bob and carla, with email addresses `@example.org`, sign in on the one link) plus 5 overlap units (`test_set`); example answers that disagree on some overlap units |
| Simple annotation | Labeling actors in texts | span annotation |
| Surveys and experiments | A simple survey | survey question types, labelled branches (one holding an end item that screens out) |
| Surveys and experiments | A simple experiment | an experiment whose condition chooses one of two versions of a text |
| Surveys and experiments | Survey with annotations | survey questions, then a unit loop; both in one download |
| Surveys and experiments | Experiment with annotations: a tour | the question types, labelled branches (one with else items), a condition that changes layout and questions, a unit loop |
| Crowd coding | Practice and gold units | one link; headlines given to coders until each is coded by two (distribution `divided`); practice units (`test_set`, right answers and feedback in `answer_<q>` / `feedback_<q>`) with feedback first, gold units spread among them, a screen-out when too many gold answers are wrong |

**Example answers** are written when the study is made, with fixed
answers, so results look the same every time. In a study whose coders
sign in they are the recipe's coders' own (each answer names its coder in
`session.coder`); in a study joined by a link each comes from a coder of
its own. A researcher who adopts the study for real use removes them with a
reset or by deleting those coders.

Units in examples are texts written for them, so there are no copyright
questions. Each example's role columns must each show something (a column
that gives every coder all units only confuses). A development server on an
empty database creates the tour through the same code.

## Later

- **Actors and their stance**: label actors, then a stance question per
  labeled actor. Needs value loops (`plans/question-loops.md`).
- **Templates**: "Save as template" writes a recipe without units, with
  the unit fields the design declares. Making a study from one asks for a
  CSV and matches its columns to those fields.
- **A library**: templates shared between researchers and linked to the
  publications that used or introduced them, so a coding scheme or
  experiment can be found, reused and cited.
