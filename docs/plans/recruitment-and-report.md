# Plan: testing links, recruitment and the study report

Status: open, not designed in detail. What exists: a crowd's recruiter
page (`../architecture.md` §7, the help topic "Online panels and crowd
coding").

## 1. Testing a link

- **`#test`** after a study's link shows only whether it works, or which
  kind of problem it has (no participant id, an invalid value, the study
  closed): no condition and no details, since a participant can add it
  too. The fragment never reaches the server; the page asks for it.
- **Test runs** of a real link (the deployed study, its values, through to
  the end redirect) store nothing, like previews.

## 2. The start log

One entry each time a coder starts or opens the study, not on every
reload: the time; how (the study's link, the coder's Code page, the
continue link); the link's URL parameters as JSON.

It follows the rules of coder details: deleted with the coder's data, in
downloads only with coder details. It is the recruitment trail.

## 3. More on the recruiter page

The recruiter page shows the study's link, its URL parameters, the end
redirects and counts by outcome. To add:

- **a link builder**: a value per URL parameter, or all combinations as
  a table;
- **check a link**: works or not, the values it sets, problems, the end
  date; and a test run (§1);
- **progress per Random group**;
- **participants**, per participant id: started and finished (by day
  only), how it ended, the links they came by (from the start log, by
  day), and a **quality summary**: median seconds per unit, the share of
  units faster than a limit, the check score and whether they were
  screened out. As CSV.

Still no answers, units, design, coder details, names or addresses. The
panel knows its participant ids already, so it learns how they did in
this study, not who they are. The help says the study's information sheet
should mention that this is shared. An API key scope could give the same
data.

## 4. The study report

Replication needs the design (what one coder sees and answers, Random
groups included) and how the study was run. The second exists only after
running, so it is not in the design file. A **study report**, generated
from the settings and what happened:

- **the settings**: a team or a crowd, how units were given out (the way,
  the numbers), the links (without addresses, secrets or values);
- **the course**: deploy history and dates, coders started and finished
  per Random group, units per coder, coders per unit, drop-outs,
  agreement;
- a page and a download (Markdown or PDF, and JSON), to cite with the
  design in a paper or a replication package.

Most numbers exist (Overview, Results, the deploy history); the report
brings them together.

## 5. Later

- **Values computed from coder details** in the design, not checked at
  deploy. Coder details from the link are not usable in the design.
- **Attention checks**, in the quality summary (§3).
- **Looking at other coders' answers**: a study setting (not allowed,
  researchers only, all coders of the study); reviewing is read-only;
  changing someone else's answers is for researchers, and each changed
  answer records who changed it and when.
- **Help for a wrong address**: a team coder who signs in with an address
  the study doesn't have sees which studies expected them, if the
  researchers allow it.
- **A general coder sign-up**: coders say what they want to code, and
  researchers add them to a team from it.
- **A conversation with the researchers** from the coding screen's
  menu; then the contact person could be hidden by default.
