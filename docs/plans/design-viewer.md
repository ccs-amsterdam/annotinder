# Plan: a design viewer (reproducibility)

A study is reproducible when anyone with its design file can see what
coders saw, years later, without an account or a server. The design file
exists: every design version downloads as `design.json`
(`DesignFileSchema`, with its format and the release and commit it ran on),
and the results download has one per deployed version (the help topic
"A design describes a process", `../api/researcher.md`
"listDeploymentVersions").
Open: the viewer itself, and a viewer per release.

## 1. The viewer

- **A static page with no server**, built from the coding client:
  the study runner with a **local coder API** (an in-memory `CoderApi`) instead
  of the HTTP one. The researcher preview runs a real server session, so
  this local API is the main new piece. It needs to:
  - serve the session and the coder codebook (contracts `toCoderItems`,
    which the server uses too);
  - hand out units in file order. Distribution is not emulated: no sets,
    leases or quotas. A loop shows its units, or placeholders, one after
    another. The viewer picks session values (a coder, conditions, link
    and URL parameters) from a picker;
  - keep answers in memory. Check and practice feedback can run locally,
    since the answer-key logic is pure contracts code;
  - end where the design ends.
- **Placeholder units:** made from `units.fields`, e.g. a text field shows
  "Text of field *body*", an image field shows a grey box, and so on.
  That's enough to see layouts, questions and flow.
- **Units from a file:** the export's unit versions (CSV or JSON), matched
  to the declared fields.
- **Answers from a file (secondary):** pick a coder from the export's
  annotations. The viewer serves that coder's units, in that coder's
  order, with their answers filled in, read-only. Answers are matched by
  unit version, so the coder sees exactly the text they coded.
- **No upload:** the file stays in the browser, so there are no data
  protection questions.

## 2. Versioned viewers

- Each release builds the viewer as a static bundle at its own address on
  our own domain, `viewer.annotinder.org/1.4.0/`, with a `latest/`. The bundles are
  immutable and never rebuilt.
- **Where they are hosted:** releases are built in CI, so the bundles can
  go to GitHub Pages or any static host for free. The release assets also
  carry the viewer as a zip, for archiving with the data (OSF, Zenodo).
- **Opening a file:**
  - The viewer reads `formatVersion` and `client`.
  - If it can't read the format, it says so and links to the version the
    file names.
  - If it can read the format but is a different release, it offers "Open
    in 1.4.0 (what coders saw)".
- **A single-file viewer, on request:** one self-contained `viewer.html`
  per release (a few MB), as a download per release or an option in the
  results export, so archived data can carry its own viewer and not depend
  on our hosting.

## 3. Compatibility

- The design format has a version, and the contracts upgrade older
  designs (`design/upgrade.ts`). A viewer reads the formats its release
  reads; an older file it can't read opens in its own release's viewer.
- The coding client's rendering is part of the release, so a design with
  an unchanged format can look different in a later release. That is why
  each deployment records its release and commit, and why each release
  keeps its own viewer (§2).

## 4. Steps

1. A local coder API and the viewer page (`/viewer`, inside the app, no
   login), with placeholder units.
2. Units from the export file.
3. Release build: a versioned static viewer and the release zip, plus the
   "open in version" flow.
4. Answers from the export: per coder, read-only.
