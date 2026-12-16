# Release plan: 0.11

What is left before releasing 0.11 from the integration branch
(`claude/annotinder-server-architecture-psxrk6`), and what is open from
earlier releases. The steps for every release are in
`../release-checklist.md` §4; what the update means for the pilot server is
in [pilot-upgrade-0.11.md](pilot-upgrade-0.11.md).

## 1. What 0.11 is

- **A team or a crowd**, fixed when a study is made; copying a study;
  security per study; the Coders page per kind (I assign them or divide
  automatically for a team; groups, the way units are divided and the
  links for a crowd); pseudo-IDs; coder details from the link.
- **Units as data**: every uploaded column is data; sets made from a
  column or by dividing units on the Units page (a filter, one dialog,
  order and stratify); import assignments; `sets.csv` and `unit_assigned`
  in the download; Random groups in a unit block; stop items for whom; a
  coder's units in the order of their part, then groups, then coder set.
- **Check units** (was gold): the kind recorded with each answer,
  right answers in a column of any name, practice messages as templates,
  unit versions by the fields the design uses.
- **The upgrade** from 0.10 and from 0.9.0: migrations `0003` to `0014`
  and their data steps; designs to the current format at the start.

`CHANGELOG.md` "Unreleased" lists it all.

## 2. Before the tag

1. **Version**: 0.11.0 everywhere `../release-checklist.md` §4 lists
   (every `package.json`, `RELEASE` in contracts `version.ts`,
   `.env.example`, `README.md`, `hosting.md`). They say 0.10.1.
2. **CHANGELOG**: "Unreleased" becomes `## 0.11.0 (<date>)`. Check that
   it names the current format versions (design, results export, study
   export) and that its parts agree with each other.
3. **The checks**, once, on the final head: lint, the three packages'
   tests, `pnpm test:pg` on Postgres, the whole end-to-end suite on PGlite
   and once on an empty Postgres, `scripts/smoke-test.sh` against the
   built image, and the benchmark (`../release-checklist.md` §4, step 4).
4. **The upgrade rehearsal**: a seeded 0.10 database upgraded by the
   final head and checked study by study; then the same on a restored
   copy of the pilot's database (pilot-upgrade-0.11.md, "Trying it
   first"). No coder, session or answer may be lost.
5. **A security read** of what changed since 0.10.1
   (`../release-checklist.md` §4, step 6): the new routes (copy,
   divide, assignments, sets from a column, the unit filter), team and
   crowd checks on every coder route, and per-study step-up.
6. **Merge, tag `v0.11.0`**, and let CI publish the image.
7. **Update the pilot** as pilot-upgrade-0.11.md says.

## 3. Open from earlier releases

- **CI**: the benchmark's `smoke` preset is not in CI; the end-to-end
  tests run only when started by hand. Run them at least on release
  tags.
- **Checks only a person can do** (`../release-checklist.md` §1): the
  real login provider (with a second factor, step-up, a team coder
  signing in), a restore from a dump onto an empty server, and span
  selection by tap and by drag on iOS Safari and Android Chrome.
- **A server-side check of how a session ended**: `POST /end` accepts any
  end item. Researchers who pay panels on the "complete" redirect should
  know.
- **Smaller, after the release**: one definition of "finished" (progress
  reads `unit_codings`); fewer round trips when handing out units and on
  submit; a cheap stamp for previews (they read the whole draft per
  request); drafts or a confirmation for span and relation work lost on
  navigation; an accessibility pass (touch targets, radio groups, `alt`
  texts, unlabelled inputs); whether READ may make a results download
  link; an error tracker; R and Python clients; end-to-end tests for the
  login in a browser, server admin, API keys, coder deletion, resets,
  Firefox and Safari.

Longer-term open points are in `../architecture.md` §11 and
`../client.md` §9.
