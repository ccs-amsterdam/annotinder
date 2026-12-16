import {
  ANNOTATION_COLUMNS,
  CODER_COLUMNS,
  finishedColumn,
  testUnitsColumn,
  collectQuestions,
  optionLabel,
  specialLabel,
  unitLoops,
  type SetGroupResponse,
  type AnnotationRow,
  type CoderDeletion,
  type Device,
  type CoderProgress,
  type DisplayChange,
  type TopLevelItem,
  type UnitStop,
  type VariableValue,
} from "@annotinder/contracts";
import type { ExportedCoder, ExportedUnitVersion } from "./rawExport";
import type { CoderDetailChoices } from "./coderDetails";
import { answerColumns, answerJson, answerText, cellOf, header, type Column, type Labels } from "./exportAnswers";
import { optionsOf } from "../design/variableOptions";

// The researcher UI's data download (docs/client.md §7, "Results"): one zip
// with the researcher API's data as wide tables, the way people analyse
// them in R, SPSS or a spreadsheet:
//
// - annotations: a row per unit and coder, a column per question;
// - sessions: a row per coder session, with its coder-level answers;
// - coders: a row per coder of the study;
// - units: the unit versions answers were given on (what coders saw);
// - sets: the study's sets, long: a row per unit per set;
// - variables: per design version, question and option its label;
// - devices, timings, display changes, deleted coders, and optionally
//   reset answers.
//
// How answers become cells is in exportAnswers.ts; README.txt in
// exportReadme.ts. results/DownloadView.tsx puts them all in the zip.

/** A table for a CSV file. */
export interface Table {
  headers: string[];
  rows: string[][];
}

const time = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : "");

/**
 * A design version's number as people see it (v1, v2, ...: `design_version`
 * in the files, as in `designs/v<n>.json`), from its id.
 */
type VersionOf = (designVersionId: number) => number | null;
const versionCell = (versionOf: VersionOf, id: number | null) => (id === null ? "" : String(versionOf(id) ?? ""));

/**
 * Annotations as a table: a row per unit and coder (in the order the coder
 * first answered the unit), with the unit version they saw, when they first
 * and last answered it, the design version, whether the coder would get the
 * unit now (`unassigned`: the ones they wouldn't, by `session/unit`), and a
 * column per question.
 */
export function annotationsTable(
  annotations: AnnotationRow[],
  coders: CoderProgress[],
  order: string[] = [],
  labels?: Labels,
  nested: ReadonlySet<string> = new Set(),
  versionOf: VersionOf = (id) => id,
  numeric: ReadonlySet<string> = new Set(),
  unassigned: ReadonlySet<string> = new Set(),
): Table {
  const coderById = new Map(coders.map((c) => [c.id, c]));
  // Per answer also the design version it was given under: its labels are the ones its coder saw.
  // And the device of the latest answer: a unit is submitted from one device at a time.
  const byUnitCoder = new Map<
    string,
    {
      first: AnnotationRow;
      last: Date;
      deviceId: number | null;
      values: Map<string, VariableValue>;
      designVersions: Map<string, number | null>;
    }
  >();
  const unitTimes = unitTimings(annotations);
  // Answers outside unit loops (no unit) are in sessions.csv.
  for (const a of annotations) {
    if (a.unitId === null) continue;
    const key = `${a.unitId}/${a.sessionId}`;
    let row = byUnitCoder.get(key);
    if (!row)
      byUnitCoder.set(
        key,
        (row = {
          first: a,
          last: new Date(a.updated),
          deviceId: a.deviceId ?? null,
          values: new Map(),
          designVersions: new Map(),
        }),
      );
    row.values.set(a.variable, a.value);
    row.designVersions.set(a.variable, a.designVersionId);
    if (new Date(a.updated) > row.last) {
      row.last = new Date(a.updated);
      row.deviceId = a.deviceId ?? null;
    }
  }
  const columns = answerColumns(
    [...byUnitCoder.values()].flatMap((r) => [...r.values]),
    order,
    labels,
    nested,
  );
  return {
    headers: [...ANNOTATION_COLUMNS, ...columns.map(header)],
    rows: [...byUnitCoder.values()].map(({ first, last, deviceId, values, designVersions }) => {
      const times = unitTimes.get(`${first.unitId}/${first.sessionId}`);
      // The unit's spans, by id, so relations can name them by their text
      const spans = new Map([...values.values()].flatMap((v) => (v.spans ?? []).map((s) => [s.id, s] as const)));
      return [
        first.externalId ?? "",
        first.unitVersionId === null ? "" : String(first.unitVersionId),
        first.unitKind ?? "",
        String(first.sessionId),
        first.coder ?? "",
        coderById.get(first.sessionId)?.linkLabel ?? "",
        time(first.created),
        time(last),
        versionCell(versionOf, first.designVersionId),
        deviceId === null ? "" : String(deviceId),
        times?.client == null ? "" : String(times.client),
        times?.server == null ? "" : String(times.server),
        String(!unassigned.has(`${first.sessionId}/${first.unitId}`)),
        ...columns.map((c) =>
          cellOf(
            values.get(c.variable),
            c,
            labels,
            designVersions.get(c.variable) ?? first.designVersionId,
            numeric,
            spans,
          ),
        ),
      ];
    }),
  };
}

/**
 * Answers a researcher reset (`retired=true` rows with `retiredAt`), long:
 * a row per answer, with when it was given and reset. The live answers that
 * replaced them, if any, are in annotations.csv.
 */
export function resetAnswersTable(
  annotations: AnnotationRow[],
  labels?: Labels,
  versionOf: VersionOf = (id) => id,
  numeric: ReadonlySet<string> = new Set(),
): Table {
  const reset = annotations.filter((a) => a.retiredAt);
  return {
    headers: [
      "unit_id",
      "unit_version_id",
      "session_id",
      "coder",
      "variable",
      "value",
      ...(labels ? ["value_label"] : []),
      "value_json",
      "design_version",
      "answered",
      "reset_at",
    ],
    rows: reset.map((a) => [
      a.externalId ?? "",
      a.unitVersionId === null ? "" : String(a.unitVersionId),
      String(a.sessionId),
      a.coder ?? "",
      a.variable,
      answerText(a.value),
      ...(labels ? [answerText(a.value, undefined, labels.writer(a.variable, a.designVersionId))] : []),
      answerJson(a.value, numeric.has(a.variable)),
      versionCell(versionOf, a.designVersionId),
      time(a.updated),
      time(a.retiredAt),
    ]),
  };
}

/** The columns with a column after each experiment's: how its condition was assigned (`<experiment>.assigned`). */
function withAssigned(columns: Column[], experiments: ReadonlySet<string>): Column[] {
  return columns.flatMap((column, i) => {
    const last = columns[i + 1]?.variable !== column.variable;
    return last && experiments.has(column.variable)
      ? [column, { variable: column.variable, assigned: true }]
      : [column];
  });
}

/**
 * Coders as a table: who they are (link, coder; the address they signed in
 * with only when the researcher chose to include email addresses), how they
 * joined, how they get units and whether they are blocked, when they
 * started and were last active, how their session ended and when it was
 * first completed, units finished per loop, and their coder-level answers
 * (survey questions, `auto` groups; labels from the live design version),
 * each experiment's condition with how it was assigned.
 */
export function codersTable(
  coders: CoderProgress[],
  order: string[] = [],
  labels?: Labels,
  nested: ReadonlySet<string> = new Set(),
  numeric: ReadonlySet<string> = new Set(),
  details: DetailsOut = NO_DETAILS,
): Table {
  const withEmail = details.choices.email === "include";
  // The live design's loops in their order (the server lists them so): columns by the loop's id, `finished_loop_1`,
  // since labels can repeat and hold spaces; the variables table has each loop's id and label
  const loops = [...new Set(coders.flatMap((c) => c.finished.map((f) => f.loop)))];
  // Units of the special sets each coder finished (overlap, check, practice)
  const specials = (["overlap", "check", "practice"] as const).filter((kind) =>
    coders.some((c) => c.testUnits?.[kind]),
  );
  // The session's values (URL parameters, source) by their $session name; its coder has its own column
  const sessionNames = [...new Set(coders.flatMap((c) => Object.keys(c.session ?? {})))]
    .filter((n) => n !== "coder")
    .sort();
  const experiments = new Set(coders.flatMap((c) => Object.keys(c.conditionSources ?? {})));
  const columns = withAssigned(
    answerColumns(
      coders.flatMap((c) => Object.entries(c.variables)),
      order,
      labels,
      nested,
    ),
    experiments,
  );
  return {
    headers: [
      ...CODER_COLUMNS.filter((column) => withEmail || column !== "email"),
      ...sessionNames.map((n) => `session.${n}`),
      ...loops.map(finishedColumn),
      ...specials.map(testUnitsColumn),
      ...columns.map(header),
    ],
    rows: coders.map((c) => [
      String(c.id),
      c.coder ?? "",
      ...(withEmail ? [c.email ?? ""] : []),
      c.joinedBy ?? "",
      String(c.blocked ?? false),
      c.linkLabel ?? "",
      String(c.researcher),
      time(c.started),
      time(c.lastActive),
      c.ended?.outcome ?? "",
      time(c.ended?.at),
      time(c.firstCompleted),
      time(c.deletionRequest?.at),
      displaySummary(c.display ?? []),
      ...sessionNames.map((n) => c.session?.[n] ?? ""),
      ...loops.map((loop) => String(c.finished.find((f) => f.loop === loop)?.units ?? 0)),
      ...specials.map((kind) => String(c.testUnits?.[kind]?.done ?? 0)),
      ...columns.map((col) =>
        col.assigned
          ? (c.conditionSources?.[col.variable] ?? "")
          : cellOf(c.variables[col.variable], col, labels, null, numeric),
      ),
    ]),
  };
}

/**
 * The unit versions answers were given on: a row per version (a unit
 * replaced after it was coded has several), with the fields as shown (none
 * in an export made without the units' data), and the reasons of the stop
 * items that hold for the unit (`stopped`, when any do). Join the annotations on
 * `unit_version_id`.
 */
export function unitsTable(
  versions: ExportedUnitVersion[],
  annotations: AnnotationRow[],
  stops: UnitStop[] = [],
): Table {
  const used = new Set(annotations.map((a) => a.unitVersionId));
  const coded = versions.filter((v) => used.has(v.id));
  const fields = [...new Set(coded.flatMap((v) => Object.keys(v.data ?? {})))];
  const stopped = stoppedReasons(stops);
  return {
    headers: ["unit_version_id", "unit_id", "hash", "deployed", ...fields, ...(stops.length > 0 ? ["stopped"] : [])],
    rows: coded.map((v) => [
      String(v.id),
      v.externalId,
      v.hash,
      time(v.created),
      // A list as JSON (as uploaded), so it reads back the same
      ...fields.map((f) => {
        const value = v.data?.[f];
        return value === null || value === undefined
          ? ""
          : typeof value === "object"
            ? JSON.stringify(value)
            : String(value);
      }),
      ...(stops.length > 0 ? [stopped.get(v.unitId) ?? ""] : []),
    ]),
  };
}

/**
 * The study's sets, long: a row per unit per set, with the set column it
 * is in (`coder_set`, `part_set`, `test_set`, a group set) and the unit's
 * position in an ordered set. Units by their id (`units`: the export's
 * unit versions); units the export doesn't have are left out.
 */
export function setsTable(groups: SetGroupResponse[], units: ExportedUnitVersion[]): Table {
  const externalIds = new Map(units.map((u) => [u.unitId, u.externalId]));
  return {
    headers: ["unit_id", "set_column", "set", "position"],
    rows: groups.flatMap((group) =>
      group.sets.flatMap((set) =>
        set.unitIds.flatMap((unitId, i) => {
          const externalId = externalIds.get(unitId);
          if (externalId === undefined) return [];
          return [[externalId, group.name, set.name, set.ordered ? String(i + 1) : ""]];
        }),
      ),
    ),
  };
}

/** Per unit, the reasons it stopped: "done", with a group "done (arm=a)"; several joined with "; ". */
function stoppedReasons(stops: UnitStop[]): Map<number, string> {
  const reasons = new Map<number, string[]>();
  for (const stop of stops) {
    const text = stop.group ? `${stop.reason} (${stop.group})` : stop.reason;
    reasons.set(stop.unitId, [...(reasons.get(stop.unitId) ?? []), text]);
  }
  return new Map([...reasons].map(([unitId, list]) => [unitId, [...new Set(list)].join("; ")]));
}

/**
 * The questions of each design version and their options: a row per
 * version, question (a scale: per item, `question.item`) and option, with
 * its label; questions without options have one row. The loop is the one
 * the question is in, by its id and its label (empty: asked once per coder).
 */
export function variablesTable(
  designVersions: ReadonlyMap<number, TopLevelItem[]>,
  versionOf: VersionOf = (id) => id,
): Table {
  const rows: string[][] = [];
  for (const [id, items] of [...designVersions].sort(([a], [b]) => a - b)) {
    const { questions, loopOf } = collectQuestions(items);
    const labels = new Map(unitLoops(items).map(({ key, loop }) => [key, loop.label?.trim() ?? ""]));
    for (const [name, variable] of questions) {
      // The loop's id (as in coders' `finished_<loop id>`) and its label; empty outside loops
      const loop = loopOf.get(name) ?? "";
      const loopLabel = labels.get(loop) ?? "";
      const text = "question" in variable && typeof variable.question === "string" ? variable.question : "";
      const names = variable.type === "scale" ? variable.items.map((i) => `${name}.${i.name}`) : [name];
      const options = optionsOf(variable) ?? [];
      const specials = "specials" in variable ? (variable.specials ?? []) : [];
      for (const n of names) {
        const row = (value: string, label: string, special: string) =>
          rows.push([versionCell(versionOf, id), loop, loopLabel, n, variable.type, text, value, label, special]);
        if (options.length === 0 && specials.length === 0) row("", "", "");
        for (const o of options) row(String(o.value), optionLabel(o), "");
        // Special answers: their code (empty: none, the value is missing)
        for (const s of specials) row(s.value === undefined ? "" : String(s.value), specialLabel(s), s.kind);
      }
    }
  }
  return {
    headers: ["design_version", "loop", "loop_label", "variable", "type", "question", "value", "label", "special"],
    rows,
  };
}

/** Leeway when comparing the browser's times with the server's (clocks, network). */
const TIMING_TOLERANCE_MS = 2000;

/**
 * Per unit and coder: the time the browser measured on its questions (on
 * screen, summed; null without timings), and the server's bound: from
 * handing the unit out to the last answer (null if not known).
 */
function unitTimings(
  annotations: AnnotationRow[],
): Map<string, { client: number | null; hidden: number; server: number | null }> {
  const out = new Map<string, { client: number | null; hidden: number; server: number | null }>();
  for (const a of annotations) {
    if (a.unitId === null) continue;
    const key = `${a.unitId}/${a.sessionId}`;
    let t = out.get(key);
    if (!t) out.set(key, (t = { client: null, hidden: 0, server: null }));
    if (a.timing) {
      t.client = (t.client ?? 0) + a.timing.totalMs;
      t.hidden += a.timing.hiddenMs;
    }
    if (a.servedAt) t.server = Math.max(t.server ?? 0, new Date(a.updated).getTime() - new Date(a.servedAt).getTime());
  }
  return out;
}

/**
 * Response times, a row per answer the browser timed (docs/coder-identity.md
 * §10), with the server's bound: for an answer in a unit, the unit's (from
 * handing it out to its last answer); for one outside units, the time since
 * the coder's previous answer (or their start). `exceeds_server`: the
 * browser claims more time than the server saw (unit: all its questions,
 * hidden time included; outside units: until the first answer), a sign of
 * a tampered client.
 */
export function timingsTable(annotations: AnnotationRow[], coders: CoderProgress[]): Table {
  const started = new Map(coders.map((c) => [c.id, c.started ? new Date(c.started).getTime() : null]));
  const answeredAt = new Map<number, number[]>();
  for (const a of annotations) {
    const list = answeredAt.get(a.sessionId) ?? [];
    list.push(new Date(a.created).getTime());
    answeredAt.set(a.sessionId, list);
  }
  const units = unitTimings(annotations);
  const ms = (v: number | null) => (v === null ? "" : String(Math.round(v)));
  const rows = annotations.flatMap((a) => {
    const t = a.timing;
    if (!t) return [];
    let server: number | null;
    let exceeds: boolean | null;
    if (a.unitId !== null) {
      const unit = units.get(`${a.unitId}/${a.sessionId}`);
      server = unit?.server ?? null;
      exceeds =
        server === null || unit?.client == null ? null : unit.client + unit.hidden > server + TIMING_TOLERANCE_MS;
    } else {
      const created = new Date(a.created).getTime();
      const before = (answeredAt.get(a.sessionId) ?? []).filter((v) => v < created);
      const from = before.length > 0 ? Math.max(...before) : (started.get(a.sessionId) ?? null);
      server = from === null ? null : created - from;
      exceeds = server === null || t.firstMs === null ? null : t.firstMs > server + TIMING_TOLERANCE_MS;
    }
    return [
      [
        a.externalId ?? "",
        String(a.sessionId),
        a.coder ?? "",
        a.variable,
        ms(t.firstMs),
        ms(t.totalMs),
        ms(t.hiddenMs),
        String(t.edits),
        t.tries === undefined ? "" : String(t.tries),
        ms(server),
        exceeds === null ? "" : String(exceeds),
      ],
    ];
  });
  return {
    headers: [
      "unit_id",
      "session_id",
      "coder",
      "variable",
      "first_ms",
      "total_ms",
      "hidden_ms",
      "edits",
      "practice_tries",
      "server_ms",
      "exceeds_server",
    ],
    rows,
  };
}

/** A session's displays in a cell: each distinct one once, in order ("numbers; letters, dark"). */
function displaySummary(changes: readonly DisplayChange[]): string {
  const shown = changes.map((d) => [d.keys, d.theme].filter(Boolean).join(", "));
  return [...new Set(shown)].join("; ");
}

/** How coders' screens looked, a row per change: join answers on session_id and their time. */
export function displayChangesTable(coders: CoderProgress[]): Table {
  return {
    headers: ["session_id", "at", "keys", "theme"],
    rows: coders.flatMap((c) => (c.display ?? []).map((d) => [String(c.id), d.at, d.keys, d.theme ?? ""])),
  };
}

/** The devices coders used (`device_id` in annotations.csv): coarse details, when each joined its session. */
export function devicesTable(devices: Device[]): Table {
  return {
    headers: ["device_id", "session_id", "device_type", "browser", "os", "first_used"],
    rows: devices.map((d) => [
      String(d.id),
      String(d.sessionId),
      d.type ?? "",
      d.browser ?? "",
      d.os ?? "",
      time(d.created),
    ]),
  };
}

/** How coders' details go into the download: the researcher's choices, and the participant ids' hashes. */
export interface DetailsOut {
  choices: CoderDetailChoices;
  hashes: ReadonlyMap<string, string>;
}

const NO_DETAILS: DetailsOut = { choices: {}, hashes: new Map() };

/** The details' columns, as chosen: name, email (with when it was confirmed), and participant_id or its hash. */
function detailColumns({ choices }: DetailsOut): string[] {
  return [
    ...(choices.name === "include" ? ["name"] : []),
    ...(choices.email === "include" ? ["email", "email_verified_at"] : []),
    ...(choices.participantId === "include" ? ["participant_id"] : []),
    ...(choices.participantId === "hash" ? ["participant_id_hash"] : []),
  ];
}

/** A coder's cells in the details' columns. */
function detailCells(
  c: Pick<ExportedCoder, "name" | "email" | "emailVerifiedAt" | "participantId">,
  out: DetailsOut,
): string[] {
  const { choices, hashes } = out;
  return [
    ...(choices.name === "include" ? [c.name ?? ""] : []),
    ...(choices.email === "include" ? [c.email ?? "", time(c.emailVerifiedAt)] : []),
    ...(choices.participantId === "include" ? [c.participantId ?? ""] : []),
    ...(choices.participantId === "hash" ? [c.participantId ? (hashes.get(c.participantId) ?? "") : ""] : []),
  ];
}

/**
 * The study's coders, also ones who haven't started: their id, how they
 * came in, whether they are blocked, their pseudo-ID, their details from
 * the link (`detail.<name>`; those that are personal data as chosen), and
 * the other details the researcher chose (`DetailsOut`).
 */
export function coderListTable(coders: ExportedCoder[], details: DetailsOut = NO_DETAILS): Table {
  const fromLink = (c: ExportedCoder) => ({
    ...c.urlDetails,
    ...(details.choices.urlDetails === "include" ? c.personalUrlDetails : {}),
  });
  const names = [...new Set(coders.flatMap((c) => Object.keys(fromLink(c))))].sort();
  return {
    headers: [
      "coder",
      "joined_by",
      "coder_blocked",
      "pseudo_id",
      ...names.map((n) => `detail.${n}`),
      ...detailColumns(details),
      "created",
    ],
    rows: coders.map((c) => [
      c.coder,
      c.joinedBy ?? "",
      String(!!c.blockedAt),
      c.pseudoId,
      ...names.map((n) => fromLink(c)[n] ?? ""),
      ...detailCells(c, details),
      time(c.created),
    ]),
  };
}

/**
 * The deletion log: coders whose data was deleted, so they can be deleted
 * from earlier downloads too (by coder), and their participant ids as the
 * log kept them: the id as the download's choice says, else only its hash.
 */
export function deletedCodersTable(deletions: Omit<CoderDeletion, "id">[], details: DetailsOut = NO_DETAILS): Table {
  const { choices, hashes } = details;
  const kept = (d: Omit<CoderDeletion, "id">) => (choices.participantId === "include" ? (d.participantId ?? "") : "");
  const hashOf = (d: Omit<CoderDeletion, "id">) =>
    d.participantIdHash ??
    (d.participantId && choices.participantId === "hash" ? (hashes.get(d.participantId) ?? "") : "");
  return {
    headers: [
      "session_id",
      "coder",
      "participant_id",
      "participant_id_hash",
      "requested_at",
      "deleted_at",
      "deleted_by",
      "answers",
    ],
    rows: deletions.map((d) => [
      String(d.sessionId),
      d.coder ?? "",
      kept(d),
      hashOf(d),
      time(d.requestedAt),
      time(d.deletedAt),
      d.deletedBy ?? "",
      String(d.answers),
    ]),
  };
}

/**
 * A table as CSV (RFC 4180 quoting), UTF-8, written as it is: for R, Python
 * and the like. For spreadsheet programs the download offers .xlsx instead
 * (xlsx.ts), whose cells are never run as formulas.
 */
export function toCsv(table: Table): string {
  const quote = (v: string) => (/[",\n\r]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [table.headers, ...table.rows].map((row) => row.map(quote).join(","));
  return `${lines.join("\r\n")}\r\n`;
}
