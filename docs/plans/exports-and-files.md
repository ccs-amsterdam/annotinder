# Plan: file storage, multimedia and an export helper

The raw results export and its disk storage with signed links exist
(`../api/researcher.md` "exportResults", `../hosting.md` for
`ANNOTINDER_FILES_DIR`). Open:

## S3

The file store is a small interface (`put` a stream under a key, `read`,
`remove`, a download `url`), with a disk backend (`server/src/shared/files.ts`).

- **An S3 backend**: the same stream into an S3 upload, a presigned URL
  for the download.
- **For self-hosting**: Garage in `compose.yml` (lightweight, basic S3
  with presigned URLs), or any hosted S3.
- Tests use the disk backend; an extra test job can run against a real S3
  container.
- It is also what several app servers need: a download link made on one
  server works on another (`go-live.md`, P-15).

## Multimedia

Files uploaded with the units (images, audio, video), kept in the same
store, instead of only links to files elsewhere.

## An R and Python helper

R and Python read the export's JSON lines (`jsonlite::stream_in`,
`pandas.read_json(lines=True)`) and reshape them themselves. A small
helper package can do that for them: wide tables and labels, as the
browser's download has them.
