import { describe, expect, it } from "vitest";
import type { AnnotationRow, CoderProgress, TopLevelItem } from "@annotinder/contracts";
import { Labels, answerJson, answerText } from "./exportAnswers";
import {
  annotationsTable,
  coderListTable,
  codersTable,
  resetAnswersTable,
  timingsTable,
  toCsv,
  unitsTable,
  variablesTable,
} from "./exportData";
import type { ExportedCoder } from "./rawExport";

const at = new Date("2026-11-01T10:00:00Z");
const row = (
  unitId: number,
  sessionId: number,
  variable: string,
  value: AnnotationRow["value"],
  minutes = 0,
): AnnotationRow => ({
  id: unitId * 100 + sessionId,
  unitId,
  externalId: `u${unitId}`,
  sessionId,
  coder: sessionId === 1 ? "p1" : null,
  variable,
  value,
  designVersionId: 2,
  unitVersionId: null,
  deviceId: 7,
  assigned: false,
  timing: null,
  servedAt: null,
  unitKind: "none",
  created: new Date(at.getTime() + minutes * 60_000),
  updated: new Date(at.getTime() + minutes * 60_000),
});
const coder = (id: number, extra: Partial<CoderProgress> = {}): CoderProgress => ({
  id,
  coder: `c${id}`,
  display: [],
  linkId: 1,
  researcher: false,
  linkLabel: "Open link",
  started: at,
  lastActive: at,
  answers: 0,
  finished: [{ loop: "loop_1", title: "main", units: 1 }],
  testUnits: {},
  variables: {},
  conditionSources: {},
  joinedBy: "public",
  blocked: false,
  access: "open",
  ended: null,
  firstCompleted: null,
  deletionRequest: null,
  session: {},
  ...extra,
});

describe("data download", () => {
  it("writes answers as text: values joined, scale items apart, spans with their text, skipped empty", () => {
    expect(answerText({ done: true, skip: false, values: [{ value: "a" }, { value: "b" }] })).toBe("a; b");
    const scale = {
      done: true,
      skip: false,
      values: [
        { item: "tech", value: 4 },
        { item: "art", value: 2 },
      ],
    };
    expect(answerText(scale, "art")).toBe("2");
    const span = {
      done: true,
      skip: false,
      spans: [{ id: "s1", field: "text", value: "actor", slices: [{ offset: 0, length: 4, text: "Lena" }] }],
    };
    expect(answerText(span)).toBe("actor: Lena");
    expect(answerText({ done: true, skip: true })).toBe("");
    // A confirm question: answered, no value
    expect(answerText({ done: true, skip: false })).toBe("true");
    // Relations name their spans by text; the JSON keeps positions and ids
    const relation = {
      done: true,
      skip: false,
      relations: [{ id: "r1", fromId: "s1", toId: "s9", value: "criticizes" }],
    };
    expect(answerText(relation, undefined, undefined, new Map([["s1", span.spans[0]]]))).toBe("criticizes: Lena → s9");
    expect(JSON.parse(answerJson(span))).toEqual([
      { id: "s1", value: "actor", field: "text", slices: [{ offset: 0, length: 4, text: "Lena" }] },
    ]);
    expect(answerJson({ done: true, skip: false, values: [{ value: "a" }, { value: "b" }] })).toBe('["a","b"]');
    expect(answerJson({ done: true, skip: true })).toBe("");
    // Numeric codes are numbers in the JSON
    expect(answerJson({ done: true, skip: false, values: [{ value: "1" }, { value: "99" }] }, true)).toBe("[1,99]");
  });

  it("makes a row per unit and coder, a column per question in design order", () => {
    const table = annotationsTable(
      [
        row(1, 1, "topic", { done: true, skip: false, values: [{ value: "politics" }] }),
        row(1, 1, "sentiment", { done: true, skip: false, values: [{ value: "pos" }] }, 2),
        row(1, 2, "sentiment", { done: true, skip: false, values: [{ value: "neg" }] }),
        row(2, 1, "interest", { done: true, skip: false, values: [{ item: "tech", value: 4 }] }),
      ],
      [coder(1), coder(2)],
      ["sentiment", "topic", "interest"],
    );
    expect(table.headers).toEqual([
      "unit_id",
      "unit_version_id",
      "unit_kind",
      "session_id",
      "coder",
      "link",
      "first_answer",
      "last_change",
      "design_version",
      "device_id",
      "unit_ms_client",
      "unit_ms_server",
      "unit_assigned",
      "sentiment",
      "topic",
      "interest.tech",
    ]);
    expect(table.rows).toEqual([
      [
        "u1",
        "",
        "none",
        "1",
        "p1",
        "Open link",
        "2026-11-01T10:00:00.000Z",
        "2026-11-01T10:02:00.000Z",
        "2",
        "7",
        "",
        "",
        "true",
        "pos",
        "politics",
        "",
      ],
      [
        "u1",
        "",
        "none",
        "2",
        "",
        "Open link",
        "2026-11-01T10:00:00.000Z",
        "2026-11-01T10:00:00.000Z",
        "2",
        "7",
        "",
        "",
        "true",
        "neg",
        "",
        "",
      ],
      [
        "u2",
        "",
        "none",
        "1",
        "p1",
        "Open link",
        "2026-11-01T10:00:00.000Z",
        "2026-11-01T10:00:00.000Z",
        "2",
        "7",
        "",
        "",
        "true",
        "",
        "",
        "4",
      ],
    ]);
  });

  it("makes a row per coder with their coder-level answers and how they ended", () => {
    const table = codersTable([
      coder(1, {
        coder: "p1",
        variables: { age: { done: true, skip: false, values: [{ value: 42 }] } },
        ended: { item: "done", outcome: "complete", at },
        display: [
          { keys: "numbers", at: "2026-01-01T10:00:00.000Z" },
          { keys: "letters", at: "2026-01-01T10:05:00.000Z" },
          { keys: "numbers", at: "2026-01-01T10:09:00.000Z" },
        ],
      }),
    ]);
    expect(table.headers).toEqual([
      "session_id",
      "coder",
      "joined_by",
      "coder_blocked",
      "link",
      "researcher",
      "started",
      "last_active",
      "ended",
      "ended_at",
      "first_completed",
      "deletion_requested",
      "display",
      "finished_loop_1",
      "age",
    ]);
    expect(table.rows[0]).toEqual([
      "1",
      "p1",
      "public",
      "false",
      "Open link",
      "false",
      at.toISOString(),
      at.toISOString(),
      "complete",
      at.toISOString(),
      "",
      "",
      "numbers; letters",
      "1",
      "42",
    ]);
  });

  it("says how the coder came in, whether they are blocked, and when the session was first completed", () => {
    const first = new Date("2026-01-02T09:00:00Z");
    const table = codersTable([
      coder(1, { joinedBy: "invited", blocked: true, firstCompleted: first }),
      coder(2, { joinedBy: "participant_id" }),
    ]);
    const cells = (name: string) => table.rows.map((row) => row[table.headers.indexOf(name)]);
    expect(cells("joined_by")).toEqual(["invited", "participant_id"]);
    expect(cells("coder_blocked")).toEqual(["true", "false"]);
    expect(cells("first_completed")).toEqual([first.toISOString(), ""]);
  });

  it("follows an experiment's condition with how it was assigned: from the link, or drawn", () => {
    const condition = (value: string) => ({ done: true, skip: false, values: [{ value }] });
    const table = codersTable(
      [
        coder(1, {
          variables: { age: condition("42"), frame: condition("gain") },
          conditionSources: { frame: "link" },
        }),
        coder(2, { variables: { frame: condition("loss") }, conditionSources: { frame: "drawn" } }),
        coder(3),
      ],
      ["age", "frame"],
    );
    expect(table.headers.slice(-3)).toEqual(["age", "frame", "frame.assigned"]);
    expect(table.rows.map((row) => row.slice(-2))).toEqual([
      ["gain", "link"],
      ["loss", "drawn"],
      ["", ""],
    ]);
  });

  it("marks the sessions a researcher coded on the link anyway", () => {
    const table = codersTable([coder(1), coder(2, { researcher: true })], []);
    expect(table.rows.map((row) => row[table.headers.indexOf("researcher")])).toEqual(["false", "true"]);
  });

  it("has the address a coder signed in with only when the researcher includes email addresses", () => {
    const signedIn = [coder(1, { coder: "p1", email: "anna@uni.nl" })];
    const left = codersTable(signedIn, [], undefined, undefined, undefined, {
      choices: { email: "leave" },
      hashes: new Map(),
    });
    expect(left.headers).not.toContain("email");
    expect(left.rows[0]).not.toContain("anna@uni.nl");
    const included = codersTable(signedIn, [], undefined, undefined, undefined, {
      choices: { email: "include" },
      hashes: new Map(),
    });
    expect(included.rows[0]![included.headers.indexOf("email")]).toBe("anna@uni.nl");
  });

  it("lists every change of a coder's display, to join answers by time", async () => {
    const { displayChangesTable } = await import("./exportData");
    const table = displayChangesTable([
      coder(3, { display: [{ keys: "letters", theme: "dark", at: "2026-01-01T10:00:00.000Z" }] }),
    ]);
    expect(table).toEqual({
      headers: ["session_id", "at", "keys", "theme"],
      rows: [["3", "2026-01-01T10:00:00.000Z", "letters", "dark"]],
    });
  });

  it("names the finished columns of unit loops by their id, in the design's order (labels can repeat)", () => {
    const finished = [
      { loop: "loop_4", title: "News items", units: 1 },
      { loop: "loop_1", title: "News items", units: 2 },
      { loop: "loop_3", title: "loop_3", units: 3 },
    ];
    const table = codersTable([coder(1, { finished })]);
    expect(table.headers.filter((h) => h.startsWith("finished_"))).toEqual([
      "finished_loop_4",
      "finished_loop_1",
      "finished_loop_3",
    ]);
    expect(table.rows[0].slice(-3)).toEqual(["1", "2", "3"]);
  });

  it("lists response times with the server's bound, and flags browsers that claim more time than the server saw", () => {
    const value = { done: true, skip: false, values: [{ value: 1 }] };
    const timing = (firstMs: number, totalMs: number) => ({ firstMs, totalMs, hiddenMs: 0, edits: 1 });
    const survey = { ...row(0, 1, "age", value, 1), unitId: null, externalId: null, timing: timing(30_000, 30_000) };
    const unit = {
      ...row(1, 1, "sentiment", value, 3),
      timing: timing(5000, 90_000),
      servedAt: new Date(at.getTime() + 2 * 60_000),
    };
    const coders = [coder(1)];
    expect(timingsTable([survey, unit], coders).rows).toEqual([
      ["", "1", "p1", "age", "30000", "30000", "0", "1", "", "60000", "false"],
      ["u1", "1", "p1", "sentiment", "5000", "90000", "0", "1", "", "60000", "true"],
    ]);
    const units = annotationsTable([survey, unit], coders, ["sentiment"]);
    expect(units.rows[0].slice(10, 12)).toEqual(["90000", "60000"]);
  });

  it("quotes CSV cells that need it, and writes the rest as it is", () => {
    expect(toCsv({ headers: ["a", "b"], rows: [['x, "y"', "z"]] })).toBe('a,b\r\n"x, ""y""",z\r\n');
    expect(toCsv({ headers: ["v"], rows: [["=HYPERLINK(1)"]] })).toBe("v\r\n=HYPERLINK(1)\r\n");
  });

  it("adds label columns, with the label in the design version each answer was given under", () => {
    const version = (label: string) =>
      [
        {
          type: "unit_loop",
          id: "loop_1",
          children: [
            { type: "layout", template: "" },
            {
              type: "question",
              name: "sentiment",
              variable: { type: "nominal", question: "?", options: [{ value: "pos", label }, { value: "neg" }] },
            },
          ],
        },
      ] as TopLevelItem[];
    const labels = new Labels(
      new Map([
        [1, version("Positive")],
        [2, version("Good")],
      ]),
      2,
    );
    const old = {
      ...row(1, 1, "sentiment", { done: true, skip: false, values: [{ value: "pos" }] }),
      designVersionId: 1,
    };
    const now = row(2, 1, "sentiment", { done: true, skip: false, values: [{ value: "pos" }, { value: "neg" }] });
    const table = annotationsTable([old, now], [coder(1)], [], labels);
    // Two answers to one question: also a .json column
    expect(table.headers.slice(-3)).toEqual(["sentiment", "sentiment.label", "sentiment.json"]);
    expect(table.rows.map((r) => r.slice(-3))).toEqual([
      ["pos", "Positive", '["pos"]'],
      ["pos; neg", "Good; neg", '["pos","neg"]'],
    ]);
    // One unit, answered partly under each version: each answer with its own version's labels
    const mixed = annotationsTable(
      [{ ...row(1, 1, "other", { done: true, skip: false, values: [{ value: "x" }] }, -1), designVersionId: 2 }, old],
      [coder(1)],
      [],
      labels,
    );
    expect(mixed.rows[0][mixed.headers.indexOf("sentiment.label")]).toBe("Positive");

    expect(variablesTable(new Map([[2, version("Good")]])).rows).toEqual([
      ["2", "loop_1", "", "sentiment", "nominal", "?", "pos", "Good", ""],
      ["2", "loop_1", "", "sentiment", "nominal", "?", "neg", "neg", ""],
    ]);
    // The loop by its id and its label
    const labelled = version("Good").map((item) => (item.type === "unit_loop" ? { ...item, label: "News" } : item));
    const variables = variablesTable(new Map([[2, labelled]]));
    expect(variables.headers.slice(0, 4)).toEqual(["design_version", "loop", "loop_label", "variable"]);
    expect(variables.rows[0].slice(0, 4)).toEqual(["2", "loop_1", "News", "sentiment"]);
  });

  it("writes a special answer as its code, missing without one, with a .special column and its label", () => {
    const age = {
      type: "question",
      name: "age",
      variable: {
        type: "numeric",
        question: "?",
        specials: [{ kind: "dont_know" }, { kind: "not_applicable", label: "Rather not say", value: -1 }],
      },
    };
    const items = [{ type: "coder_block", children: [age] }] as TopLevelItem[];
    const labels = new Labels(new Map([[2, items]]), 2);
    const table = annotationsTable(
      [row(1, 1, "age", { done: true, skip: false, values: [{ special: "dont_know" }] })],
      [coder(1)],
      [],
      labels,
    );
    expect(table.headers.slice(-3)).toEqual(["age", "age.label", "age.special"]);
    expect(table.rows[0].slice(-3)).toEqual(["", "Don't know", "dont_know"]);
    expect(answerText({ done: true, skip: false, values: [{ special: "dont_know" }] })).toBe("");
    expect(answerText({ done: true, skip: false, values: [{ special: "not_applicable", value: -1 }] })).toBe("-1");
    expect(
      answerText({ done: true, skip: false, values: [{ special: "dont_know" }] }, undefined, labels.writer("age", 2)),
    ).toBe("Don't know");
    expect(
      answerText(
        { done: true, skip: false, values: [{ special: "not_applicable", value: -1 }] },
        undefined,
        labels.writer("age", 2),
      ),
    ).toBe("Rather not say");
    expect(answerJson({ done: true, skip: false, values: [{ special: "dont_know" }] })).toBe("[null]");
    expect(variablesTable(new Map([[2, items]])).rows.map((r) => r.slice(-3))).toEqual([
      ["", "Don't know", "dont_know"],
      ["-1", "Rather not say", "not_applicable"],
    ]);
  });

  it("writes comments in a .comment column, and on spans and relations in the JSON", () => {
    const table = annotationsTable(
      [row(1, 1, "topic", { done: true, skip: false, values: [{ value: "eu" }], comment: "Hard to tell" })],
      [coder(1)],
      [],
    );
    expect(table.headers.slice(-2)).toEqual(["topic", "topic.comment"]);
    expect(table.rows[0].slice(-2)).toEqual(["eu", "Hard to tell"]);
    const span = {
      done: true,
      skip: false,
      spans: [
        { id: "s1", field: "text", value: "actor", slices: [{ offset: 0, length: 4, text: "Lena" }], comment: "?" },
      ],
    };
    expect(JSON.parse(answerJson(span))[0].comment).toBe("?");
  });

  it("lists reset answers apart, with when they were given and reset", () => {
    const live = row(1, 1, "sentiment", { done: true, skip: false, values: [{ value: "neg" }] });
    const reset = {
      ...row(1, 1, "sentiment", { done: true, skip: false, values: [{ value: "pos" }] }),
      retiredAt: new Date(at.getTime() + 60_000),
    };
    const table = resetAnswersTable([live, reset]);
    expect(table.headers).toEqual([
      "unit_id",
      "unit_version_id",
      "session_id",
      "coder",
      "variable",
      "value",
      "value_json",
      "design_version",
      "answered",
      "reset_at",
    ]);
    expect(table.rows).toEqual([
      [
        "u1",
        "",
        "1",
        "p1",
        "sentiment",
        "pos",
        '["pos"]',
        "2",
        at.toISOString(),
        new Date(at.getTime() + 60_000).toISOString(),
      ],
    ]);
  });

  it("gives units the deployed set columns as set cells, as an upload reads them", () => {
    const versions = [1, 2, 3].map((unitId) => ({
      id: unitId + 10,
      unitId,
      externalId: `u${unitId}`,
      hash: "h",
      created: at,
      removed: false,
    }));
    const groups = [
      { name: "coder_set", sets: [{ name: "k7m2q9xt", unitIds: [1, 2], ordered: false }] },
      { name: "part_set", sets: [{ name: "pre", unitIds: [3, 1, 99], ordered: true }] },
      // A column without sets is left out
      { name: "test_set", sets: [] },
    ];
    const answers = [1, 2, 3].map((unitId) => ({
      ...row(unitId, 1, "q", { done: true, skip: false }),
      unitVersionId: unitId + 10,
    }));
    const table = unitsTable(versions, answers, [], groups);
    expect(table.headers.slice(-2)).toEqual(["coder_set", "part_set"]);
    expect(table.rows.map((r) => r.slice(-2))).toEqual([
      ['{"k7m2q9xt":null}', '{"pre":2}'],
      ['{"k7m2q9xt":null}', ""],
      ["", '{"pre":1}'],
    ]);
  });

  it("says per unit and coder whether the coder would get the unit now", () => {
    const answers = [row(1, 1, "q", { done: true, skip: false }), row(2, 1, "q", { done: true, skip: false })];
    const table = annotationsTable(
      answers,
      [coder(1)],
      ["q"],
      undefined,
      new Set(),
      (id) => id,
      new Set(),
      new Set(["1/2"]),
    );
    const assigned = table.headers.indexOf("unit_assigned");
    expect(table.rows.map((r) => [r[0], r[assigned]])).toEqual([
      ["u1", "true"],
      ["u2", "false"],
    ]);
  });

  it("lists the unit versions answers were given on", () => {
    const versions = [
      { id: 7, unitId: 1, externalId: "u1", hash: "h1", data: { text: "old" }, created: at, removed: true },
      { id: 8, unitId: 1, externalId: "u1", hash: "h2", data: { text: "new" }, created: at, removed: true },
      { id: 9, unitId: 2, externalId: "u2", hash: "h3", data: { text: "never coded" }, created: at, removed: false },
    ];
    const answered = [
      { ...row(1, 1, "q", { done: true, skip: false }), unitVersionId: 7 },
      { ...row(1, 2, "q", { done: true, skip: false }), unitVersionId: 8 },
    ];
    expect(unitsTable(versions, answered)).toEqual({
      headers: ["unit_version_id", "unit_id", "hash", "deployed", "removed", "text"],
      rows: [
        ["7", "u1", "h1", at.toISOString(), "true", "old"],
        ["8", "u1", "h2", at.toISOString(), "true", "new"],
      ],
    });
    // An export without the units' data (no units:read): the id columns only
    const withoutData = versions.map(({ data, ...v }) => (void data, v));
    expect(unitsTable(withoutData, answered)).toEqual({
      headers: ["unit_version_id", "unit_id", "hash", "deployed", "removed"],
      rows: [
        ["7", "u1", "h1", at.toISOString(), "true"],
        ["8", "u1", "h2", at.toISOString(), "true"],
      ],
    });
    // Units a stop item holds for: its reasons
    const stops = [
      { unitId: 1, externalId: "u1", loop: "loop_1", reason: "done" },
      { unitId: 1, externalId: "u1", loop: "loop_1", reason: "irrelevant", group: "arm=a" },
    ];
    expect(unitsTable(withoutData, answered, stops).rows[0].at(-1)).toBe("done; irrelevant (arm=a)");
  });
});

describe("the annotations table, per unit and coder", () => {
  const span = (id: string, text: string) => ({
    id,
    field: "text",
    value: "actor",
    slices: [{ offset: 0, length: text.length, text }],
  });
  const people = (...spans: ReturnType<typeof span>[]) => ({ done: true, skip: false, spans });
  const links = (fromId: string, toId: string) => ({
    done: true,
    skip: false,
    relations: [{ id: "r1", fromId, toId, value: "criticizes" }],
  });
  const cell = (table: ReturnType<typeof annotationsTable>, rowIndex: number, column: string) =>
    table.rows[rowIndex][table.headers.indexOf(column)];

  it("a relation names its spans by their text: the spans of the same unit and coder, from any question", () => {
    const table = annotationsTable(
      [
        row(1, 1, "people", people(span("s1", "Lena"))),
        row(1, 1, "places", people(span("s2", "Paris"))),
        row(1, 1, "links", links("s1", "s2")),
      ],
      [coder(1)],
      ["people", "places", "links"],
    );
    expect(cell(table, 0, "links")).toBe("criticizes: Lena → Paris");
    expect(JSON.parse(cell(table, 0, "links.json"))).toEqual([
      { id: "r1", value: "criticizes", fromId: "s1", toId: "s2" },
    ]);
  });

  it("never by another coder's spans, or another unit's: a span that isn't there shows as its id", () => {
    const table = annotationsTable(
      [
        row(1, 1, "people", people(span("s1", "Lena"), span("s2", "Tom"))),
        row(1, 2, "links", links("s1", "s2")),
        row(2, 1, "links", links("s1", "s2")),
      ],
      [coder(1), coder(2)],
    );
    expect(table.rows.map((_, i) => cell(table, i, "links"))).toEqual([
      "",
      "criticizes: s1 → s2",
      "criticizes: s1 → s2",
    ]);
  });

  it("a span of several fragments is its fragments, joined with …", () => {
    const split = {
      id: "s1",
      field: "text",
      value: "actor",
      slices: [
        { offset: 0, length: 4, text: "Lena" },
        { offset: 20, length: 5, text: "Meyer" },
      ],
    };
    const table = annotationsTable([row(1, 1, "people", people(split)), row(1, 1, "links", links("s1", "s1"))], []);
    expect(cell(table, 0, "people")).toBe("actor: Lena … Meyer");
    expect(cell(table, 0, "links")).toBe("criticizes: Lena … Meyer → Lena … Meyer");
  });

  it("a unit one coder answered on two of its versions is one row: the version of the first answer, each question's latest answer", () => {
    const answer = (value: string) => ({ done: true, skip: false, values: [{ value }] });
    const table = annotationsTable(
      [
        { ...row(1, 1, "topic", answer("politics")), unitVersionId: 7 },
        { ...row(1, 1, "tone", answer("positive")), unitVersionId: 7 },
        { ...row(1, 1, "topic", answer("sports"), 5), unitVersionId: 8 },
      ],
      [coder(1)],
      ["topic", "tone"],
    );
    expect(table.rows).toHaveLength(1);
    expect(cell(table, 0, "unit_version_id")).toBe("7");
    expect(cell(table, 0, "topic")).toBe("sports");
    expect(cell(table, 0, "tone")).toBe("positive");
    expect(cell(table, 0, "last_change")).toBe(new Date(at.getTime() + 5 * 60_000).toISOString());
  });
});

describe("the coders table's finished columns", () => {
  it("coders who did different loops: a column per loop any of them has, 0 where a coder has none", () => {
    const table = codersTable([
      coder(1, { finished: [{ loop: "loop_1", title: "Training", units: 4 }] }),
      coder(2, {
        finished: [
          { loop: "loop_1", title: "Training", units: 2 },
          { loop: "loop_2", title: "Main", units: 9 },
        ],
      }),
      coder(3, { finished: [] }),
    ]);
    const finished = table.headers.filter((h) => h.startsWith("finished_"));
    expect(finished).toEqual(["finished_loop_1", "finished_loop_2"]);
    const from = table.headers.indexOf("finished_loop_1");
    expect(table.rows.map((r) => r.slice(from, from + 2))).toEqual([
      ["4", "0"],
      ["2", "9"],
      ["0", "0"],
    ]);
  });
});

describe("the coders table of the download", () => {
  const coders: ExportedCoder[] = [
    {
      coder: "k7m2q9xt",
      joinedBy: "invited",
      blockedAt: null,
      pseudoId: "fast blue heron",
      name: "Anna",
      email: "anna@uni.nl",
      emailVerifiedAt: "2026-11-03T09:00:00.000Z",
      participantId: null,
      created: "2026-11-01T10:00:00.000Z",
    },
    {
      coder: "x3x3x3x3",
      joinedBy: "participant_id",
      blockedAt: "2026-11-04T10:00:00.000Z",
      pseudoId: "old red fox",
      name: null,
      email: null,
      participantId: "P77",
      created: "2026-11-02T10:00:00.000Z",
    },
  ];

  it("is a row per coder of the study: id, how they came in, blocked or not, and pseudo-ID, without details unless chosen", () => {
    const table = coderListTable(coders);
    expect(table.headers).toEqual(["coder", "joined_by", "coder_blocked", "pseudo_id", "created"]);
    expect(table.rows).toEqual([
      ["k7m2q9xt", "invited", "false", "fast blue heron", "2026-11-01T10:00:00.000Z"],
      ["x3x3x3x3", "participant_id", "true", "old red fox", "2026-11-02T10:00:00.000Z"],
    ]);
  });

  it("has the details chosen: a name, an address (with when it was confirmed), a participant id or its hash", () => {
    const hashes = new Map([["P77", "abc123"]]);
    const all = coderListTable(coders, {
      choices: { name: "include", email: "include", participantId: "include" },
      hashes,
    });
    expect(all.headers).toEqual([
      "coder",
      "joined_by",
      "coder_blocked",
      "pseudo_id",
      "name",
      "email",
      "email_verified_at",
      "participant_id",
      "created",
    ]);
    expect(all.rows[0]!.slice(4, 8)).toEqual(["Anna", "anna@uni.nl", "2026-11-03T09:00:00.000Z", ""]);
    expect(all.rows[1]!.slice(4, 8)).toEqual(["", "", "", "P77"]);
    const hashed = coderListTable(coders, {
      choices: { name: "leave", email: "leave", participantId: "hash" },
      hashes,
    });
    expect(hashed.headers).toEqual([
      "coder",
      "joined_by",
      "coder_blocked",
      "pseudo_id",
      "participant_id_hash",
      "created",
    ]);
    expect(hashed.rows.map((r) => r[4])).toEqual(["", "abc123"]);
  });

  it("has the details from the link: those that are personal data only when chosen", () => {
    const withLink = [
      { ...coders[1]!, urlDetails: { panel: "prolific" }, personalUrlDetails: { age: "34" } },
      coders[0]!,
    ];
    const open = coderListTable(withLink);
    expect(open.headers).toEqual(["coder", "joined_by", "coder_blocked", "pseudo_id", "detail.panel", "created"]);
    expect(open.rows.map((r) => r[4])).toEqual(["prolific", ""]);
    const all = coderListTable(withLink, { choices: { urlDetails: "include" }, hashes: new Map() });
    expect(all.headers.slice(4, 6)).toEqual(["detail.age", "detail.panel"]);
    expect(all.rows[0]!.slice(4, 6)).toEqual(["34", "prolific"]);
  });
});
