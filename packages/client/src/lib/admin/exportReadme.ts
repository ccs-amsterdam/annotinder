import { EXPORT_FORMAT_VERSION } from "@annotinder/contracts";
import type { CoderDetailChoices } from "./coderDetails";

// The README.txt of the data download (results/DownloadView.tsx): what each file and
// column holds. Keep it in step with the tables in exportData.ts.

/**
 * Why a CSV file isn't for a spreadsheet program: said in the README and
 * next to the format choice (results/DownloadView.tsx).
 */
export const CSV_FORMULA_WARNING =
  "CSV cells are written as coders typed them. A spreadsheet program (Excel, LibreOffice, Google Sheets) runs a cell that starts with =, +, - or @ as a formula: don't open these files in one.";
export const CSV_FORMULA_ADVICE =
  "To look at the data in a spreadsheet, download it as Excel (.xlsx): its text is never run as a formula.";

/** What the files in the download are, for the README. */
export function readme(
  study: string,
  exported: Date,
  labels: boolean,
  format: "csv" | "xlsx" = "csv",
  details: CoderDetailChoices = {},
): string {
  return `Data of ${study}, downloaded ${exported.toISOString()} from AnnoTinder.
export_format: ${EXPORT_FORMAT_VERSION}
${format === "xlsx" ? XLSX_NOTE : CSV_NOTE}
annotations.csv  A row per unit and coder: the unit's id (unit_id), the unit
                 version the coder saw (unit_version_id), what the unit was
                 to the coder when they got it (unit_kind: practice, check,
                 overlap or none; where that wasn't recorded, as for answers
                 from before version 0.11, the unit's test set at download),
                 the coder, when they
                 first and last answered, the design version (design_version:
                 n of designs/v<n>.json),
                 the time the coder's browser measured on the unit's
                 questions (unit_ms_client; see timings.csv) and the time
                 from the server handing out the unit to its last answer
                 (unit_ms_server), unit_assigned (true: the coder would get
                 the unit now, the way the study gives out units: their
                 coder set, their groups, and whether the unit is still in
                 the study), and a column per question (a scale: a column
                 per item, question.item).${
                   labels
                     ? `
                 Each answer column is followed by a .label column
                 (question.label): the label in the design version the
                 answer was given under.`
                     : ""
                 }
sessions.csv     A row per coder session (session_id): the coder (their coder
                 id), email (where the coder signed in), joined_by (invited:
                 a team's coder, added by the researchers; signed_up: a
                 team's coder who joined on the study's link; participant_id:
                 by a link with a participant id; public: by a link
                 without one), coder_blocked (true: the
                 researchers blocked the coder), link,
                 researcher (true: a researcher of the study coded it on
                 the study's link anyway; leave it out of the results if it
                 doesn't belong there), started, last active, how their session ended (complete, screenout or
                 quit), first_completed (when the session was first
                 completed: a coder who reopened it gave later answers
                 after that), when they asked for their answers to be deleted
                 (deletion_requested; not done yet), their session values
                 (session.<name>: URL parameters and source),
                 units finished per loop (finished_<loop id>, e.g.
                 finished_loop_1), and their answers outside unit
                 loops. An experiment's condition is followed by
                 <experiment>.assigned: link (the link's URL parameter set
                 it) or drawn.
coders.csv       A row per coder of the study, also the ones who haven't
                 started: coder (their coder id), joined_by and
                 coder_blocked (as in sessions.csv), pseudo_id (what you
                 see on the Coders page: the participant id from the
                 link, or a readable id such as fast blue heron), their
                 details from the link (detail.<name>; those marked
                 personal data only where you chose so),${detailsText(details)}
                 and created. Join sessions on coder.
units.csv        The units as deployed, a row per version: a unit replaced
                 after it was coded has a row per version (deployed: when).
                 removed: true for a unit taken out of the study (removed
                 on the Units page): coders no longer get it, and its
                 answers stay in annotations.csv. A version holds the fields the deployed design used (what
                 coders saw, and right answers). Join annotations on
                 unit_version_id.
                 Then the deployed set columns (coder_set, part_set,
                 test_set, a group set): per unit its sets there, as
                 {"set": position} (null: an unordered set), e.g.
                 {"pre": 1} or {"overlap": null}; empty: in none. Upload
                 the file to a study and these columns set the same sets.
                 stopped: the reasons of the "Stop this unit" items that
                 hold for the unit (with their group, if they count per
                 group).
variables.csv    Per design version (design_version), question and option: the
                 unit loop it is in (loop: the loop's id, the same in every
                 design version; loop_label; empty outside loops), the question text,
                 the stored value, its label, and special (not_applicable,
                 dont_know: a special answer, outside the options or range;
                 its value is its code, empty if it has none).
designs/v<n>.json  Each design version answers were given under (and the
                 live one): the whole design (questions, layouts, how units
                 were handed out, session, unit fields), with the AnnoTinder
                 release and commit it ran on (client). Open it in the
                 design viewer of that release to see what coders saw.
display_changes.csv  How each coder's screen looked, a row per change: their
                 keys for answers (numbers, letters, filter), and where
                 coders choose it the theme; at: when it changed. Join
                 answers on session_id and time. sessions.csv's display
                 column lists each session's displays.
devices.csv      The devices coders used: device type (phone, tablet,
                 desktop), browser and operating system, and when each
                 joined its coder's session (a coder who continued on
                 another device has several). Join annotations on device_id
                 (the device of the unit's latest answer).
timings.csv      Response times, a row per answer: as the coder's browser
                 measured them, in milliseconds: until the first answer
                 (first_ms), on screen over all visits (total_ms), with the
                 page hidden (hidden_ms; another tab, not in total_ms), and
                 how often the answer changed (edits). practice_tries: on
                 a practice question, the answers given until right (1:
                 right the first time). A browser can be tampered with, so with the server's own bound (server_ms):
                 for answers in units, the unit's unit_ms_server; outside
                 units, the time since the coder's previous answer.
                 exceeds_server is true where the browser claims more time
                 than the server saw (a tampered client). unit_id is empty
                 for answers outside unit loops.
deleted_coders.csv  Coders whose data was deleted from AnnoTinder (for
                 instance a coder who withdrew), by session_id and coder:
                 delete them from earlier downloads too. A coder's
                 participant id as the deletion log kept it: the id
                 (participant_id, where this download includes them) or
                 its hash (participant_id_hash, see below).
${CODER_IDS}
reset_answers.csv  (if included) Answers a researcher reset, a row per
                 answer, with when it was given (answered) and reset
                 (reset_at). Units are coded again after a reset; the new
                 answers are in annotations.csv.

Answers are the stored values; several answers are joined with "; ", spans
are written as "value: text", relations as "value: from → to" (the spans'
texts), a confirm question as true, and questions a condition skipped are
empty. A special answer (not_applicable, dont_know) is its code, or empty
(missing) if it has none; a question answered so has a .special column
(question.special) that says which. A coder's comment on an answer is in
question.comment. Questions with spans, relations or several answers also
have a .json column (question.json) with the full answer: spans with their field and, per fragment, the
offset and length in that field of the unit version (units.csv), relations
with the ids of their spans.
Join annotations and sessions on session_id. Times are UTC (ISO 8601).
`;
}

/** What coders.csv says of the coders' details, as chosen. */
function detailsText(details: CoderDetailChoices): string {
  const parts = [
    details.name === "include" ? "name (of a coder who signs in)" : null,
    details.email === "include"
      ? "email (the address a coder signs in with), email_verified_at (when the coder first\n                 signed in with it where the study required sign-in; empty: not\n                 confirmed)"
      : null,
    details.participantId === "include" ? "participant_id (the coder's id from the panel's link)" : null,
    details.participantId === "hash" ? "participant_id_hash (the hash of the coder's participant id, below)" : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return "";
  return `\n                 ${parts.join(",\n                 ")},`;
}

/** About coder ids, pseudo-IDs and the participant ids' hash. */
const CODER_IDS = `
Coders are named by their coder id: random, the same in every download of
the study, and saying nothing about the person. Names, email addresses,
participant ids and details from the link marked personal data are personal
data: a download has them only where you chose so. A pseudo-ID can be the
participant id. participant_id_hash is the SHA-256 of the participant id exactly as
stored (the panel's spelling), as hexadecimal: hash the panel's ids the same
way to match them. In R:
  digest::digest(participant_id, algo = "sha256", serialize = FALSE)
In Python:
  hashlib.sha256(participant_id.encode("utf-8")).hexdigest()
It is pseudonymised, not anonymous: an id that can be guessed can be found.
`;

const XLSX_NOTE = `
results.xlsx has a sheet per table below, named as its file (without .csv).
Its text cells are plain text: never run as formulas.
`;

const CSV_NOTE = `
WARNING: ${CSV_FORMULA_WARNING}
Read them with R, Python or SPSS. ${CSV_FORMULA_ADVICE}
`;
